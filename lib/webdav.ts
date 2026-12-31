import { fetch } from "scripting"
import { withTimeout } from "./api"
import { isMac } from "./platform"
import { library } from "./store"
import { importTheme } from "./theme"
import { player } from "./player"
import { setSettingStamp, settingStamp } from "./syncstamp"

/* ======================= 配置 ======================= */

export interface DavConfig {
  /** WebDAV 根地址，比如 https://dav.jianguoyun.com/dav/ */
  url: string
  user: string
  pass: string
  /** 远端目录，默认 asmr-one */
  dir: string
}

export interface DavSyncInfo {
  at: number
  ok: boolean
  message: string
}

export interface DavSyncResult {
  at: number
  message: string
  favorites: number
  liked: number
  history: number
  tracks: number
  settingsChanged: number
}

const CFG_KEY = "asmr.webdav.config"
const LAST_KEY = "asmr.webdav.last"
const AUTO_KEY = "asmr.webdav.auto"
const FILE_NAME = "sync.json"
const DIR_DEFAULT = "asmr-one"

/** 会跟着同步的设置项。时间戳记在 syncstamp 里，合并时谁新听谁的。 */
export const SYNC_SETTING_KEYS = [
  "asmr.theme.mode",
  "asmr.theme.accent",
  "asmr.play.rate",
  "asmr.play.repeat",
  "asmr.play.quality",
  "asmr.mac.sidebar.collapsed",
  "home.recentThemes",
]

export function loadDavConfig(): DavConfig | null {
  try {
    const raw = Storage.get<DavConfig>(CFG_KEY)
    if (raw == null || typeof raw.url !== "string" || raw.url.trim().length === 0) return null
    return {
      url: raw.url.trim(),
      user: typeof raw.user === "string" ? raw.user : "",
      pass: typeof raw.pass === "string" ? raw.pass : "",
      dir: normDir(typeof raw.dir === "string" ? raw.dir : ""),
    }
  } catch {
    return null
  }
}

export function saveDavConfig(cfg: DavConfig | null) {
  try {
    if (cfg == null) Storage.remove(CFG_KEY)
    else
      Storage.set(CFG_KEY, {
        url: cfg.url.trim(),
        user: cfg.user,
        pass: cfg.pass,
        dir: normDir(cfg.dir),
      })
  } catch {}
  notify()
}

export function davAutoEnabled(): boolean {
  try {
    return Storage.get<boolean>(AUTO_KEY) !== false
  } catch {
    return true
  }
}

export function setDavAuto(on: boolean) {
  try {
    Storage.set(AUTO_KEY, on)
  } catch {}
  notify()
}

export function davLastSync(): DavSyncInfo | null {
  try {
    const v = Storage.get<DavSyncInfo>(LAST_KEY)
    if (v == null || typeof v.at !== "number") return null
    return v
  } catch {
    return null
  }
}

function saveLast(info: DavSyncInfo) {
  try {
    Storage.set(LAST_KEY, info)
  } catch {}
  notify()
}

/* 配置/状态变了让页面刷新用（不依赖 React，简单订阅）。 */
const watchers = new Set<() => void>()
const sidebarWatchers = new Set<(collapsed: boolean) => void>()

export function onDavChange(fn: () => void) {
  watchers.add(fn)
  return () => {
    watchers.delete(fn)
  }
}

export function onSidebarSync(fn: (collapsed: boolean) => void) {
  sidebarWatchers.add(fn)
  return () => {
    sidebarWatchers.delete(fn)
  }
}

function notify() {
  for (const fn of watchers) {
    try {
      fn()
    } catch {}
  }
}

/* ======================= WebDAV 请求 ======================= */

function normDir(dir: string): string {
  const d = dir.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/")
  return d.length === 0 ? DIR_DEFAULT : d
}

function base64(s: string): string {
  try {
    const d = Data.fromString(s)
    return d != null ? d.toBase64String() : ""
  } catch {
    return ""
  }
}

function joinUrl(base: string, path: string): string {
  const b = base.endsWith("/") ? base : base + "/"
  const clean = path.replace(/^\/+/, "")
  if (clean.length === 0) return b
  const trailing = clean.endsWith("/") ? "/" : ""
  const encoded = clean
    .split("/")
    .filter((p) => p.length > 0)
    .map((p) => encodeURIComponent(p))
    .join("/")
  return b + encoded + trailing
}

const DAV_TIMEOUT = 25000

async function davFetch(
  cfg: DavConfig,
  method: string,
  path: string,
  opts?: { headers?: Record<string, string>; body?: string }
): Promise<Awaited<ReturnType<typeof fetch>>> {
  const url = joinUrl(cfg.url, path)
  const headers: Record<string, string> = {}
  if (cfg.user.length > 0 || cfg.pass.length > 0) {
    headers.Authorization = "Basic " + base64(cfg.user + ":" + cfg.pass)
  }
  if (opts?.headers != null) Object.assign(headers, opts.headers)
  const insecure = /^http:\/\//i.test(url)
  const init: any = { method, headers, timeout: 25, allowInsecureRequest: insecure }
  if (opts?.body != null) init.body = opts.body
  return await withTimeout(fetch(url, init), DAV_TIMEOUT)
}

async function ensureDir(cfg: DavConfig, dir: string): Promise<void> {
  const parts = dir.split("/").filter((p) => p.length > 0)
  let cur = ""
  for (const p of parts) {
    cur = cur.length === 0 ? p : cur + "/" + p
    try {
      const res = await davFetch(cfg, "MKCOL", cur + "/")
      if (res.status === 401 || res.status === 403) {
        throw new Error("认证失败：检查一下用户名和密码")
      }
      // 201 新建；405/301/200 说明已经有这个目录；409（父目录不在）逐级建时也不会发生
    } catch (e: any) {
      if (String(e?.message ?? "").startsWith("认证失败")) throw e
      // 网络层失败就让后面的 GET/PUT 报出来
      return
    }
  }
}

/** 测试能不能连上；成功返回一句话，失败抛错。 */
export async function testDavConnection(cfg: DavConfig): Promise<string> {
  const res = await davFetch(cfg, "PROPFIND", "", { headers: { Depth: "0" } })
  if (res.status === 401 || res.status === 403) throw new Error("认证失败：用户名或密码不对")
  if (res.status === 404) throw new Error("地址不对：服务器回了 404")
  if (res.status === 405 || res.status === 501) {
    const r2 = await davFetch(cfg, "OPTIONS", "")
    if (r2.status === 401 || r2.status === 403) throw new Error("认证失败：用户名或密码不对")
    if (r2.status >= 400) throw new Error("这台服务器好像没开 WebDAV（PROPFIND / OPTIONS 都被拒）")
    return "连接正常（OPTIONS " + r2.status + "）"
  }
  if (res.status >= 500) throw new Error("服务器出错：HTTP " + res.status)
  if (res.status >= 400) throw new Error("连接失败：HTTP " + res.status)
  return "连接正常（HTTP " + res.status + "）"
}

/* ======================= 设置项合并 ======================= */

interface SettingEntry {
  v: any
  at: number
}

function validSettingValue(key: string, v: any): boolean {
  switch (key) {
    case "asmr.theme.mode":
      return v === "system" || v === "light" || v === "dark"
    case "asmr.theme.accent":
      return typeof v === "string" && v.length > 0
    case "asmr.play.rate":
      return typeof v === "number" && v >= 0.5 && v <= 2
    case "asmr.play.repeat":
      return v === "all" || v === "one" || v === "none" || v === "shuffle"
    case "asmr.play.quality":
      return v === "auto" || v === "low"
    case "asmr.mac.sidebar.collapsed":
      return typeof v === "boolean"
    case "home.recentThemes":
      return Array.isArray(v) && v.every((x: any) => typeof x === "string")
    default:
      return false
  }
}

/** 远端有更新的设置就落到本机。返回合并后的设置表 + 哪些项来自远端。 */
function mergeSettings(remote: any): { out: Record<string, SettingEntry>; changed: string[] } {
  const out: Record<string, SettingEntry> = {}
  const changed: string[] = []
  for (const key of SYNC_SETTING_KEYS) {
    let localV: any = null
    try {
      localV = Storage.get<any>(key)
    } catch {}
    const localAt = settingStamp(key)
    const r = remote != null && typeof remote === "object" ? (remote as any)[key] : null
    const rv = r != null && typeof r === "object" ? r.v : undefined
    const ra = r != null && typeof r === "object" ? Number(r.at) || 0 : 0
    if (rv !== undefined && validSettingValue(key, rv) && ra > localAt) {
      try {
        Storage.set(key, rv)
      } catch {}
      setSettingStamp(key, ra)
      out[key] = { v: rv, at: ra }
      changed.push(key)
    } else if (localV !== null && localV !== undefined && validSettingValue(key, localV)) {
      out[key] = { v: localV, at: localAt }
    }
  }
  return { out, changed }
}

/** 把刚落盘的设置立刻用到界面上（外观/播放器需要刷新内存里的状态）。 */
function applyLive(changed: string[]) {
  if (changed.length === 0) return
  if (changed.indexOf("asmr.theme.mode") >= 0 || changed.indexOf("asmr.theme.accent") >= 0) {
    let m: any = null
    let a: any = null
    try {
      m = Storage.get<string>("asmr.theme.mode")
      a = Storage.get<string>("asmr.theme.accent")
    } catch {}
    importTheme(typeof m === "string" ? m : null, typeof a === "string" ? a : null)
  }
  if (changed.indexOf("asmr.play.rate") >= 0) {
    const r = Number(Storage.get<number>("asmr.play.rate") ?? 1)
    if (Number.isFinite(r)) player.setRate(r, false)
  }
  if (changed.indexOf("asmr.play.repeat") >= 0) {
    const m = Storage.get<string>("asmr.play.repeat")
    if (m === "all" || m === "one" || m === "none" || m === "shuffle") player.setRepeat(m, false)
  }
  if (changed.indexOf("asmr.play.quality") >= 0) {
    const q = Storage.get<string>("asmr.play.quality") === "low" ? "low" : "auto"
    player.setQuality(q, false)
  }
  if (changed.indexOf("asmr.mac.sidebar.collapsed") >= 0) {
    const collapsed = Storage.get<boolean>("asmr.mac.sidebar.collapsed") === true
    for (const fn of sidebarWatchers) {
      try {
        fn(collapsed)
      } catch {}
    }
  }
}

/* ======================= 同步 ======================= */

let running = false

export function davSyncing(): boolean {
  return running
}

export async function syncWebdav(): Promise<DavSyncResult> {
  const cfg = loadDavConfig()
  if (cfg == null) throw new Error("还没配置 WebDAV")
  if (running) throw new Error("正在同步，稍等一下")
  running = true
  notify()
  try {
    const dir = normDir(cfg.dir)
    const path = (dir.length > 0 ? dir + "/" : "") + FILE_NAME
    await ensureDir(cfg, dir)

    const res = await davFetch(cfg, "GET", path, {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    })
    let remote: any = null
    if (res.status === 200) {
      const text = await withTimeout(res.text() as Promise<string>, DAV_TIMEOUT)
      if (text.trim().length > 0) {
        try {
          remote = JSON.parse(text)
        } catch {
          throw new Error("远端同步文件损坏或返回了非 JSON 响应，已取消同步以防覆盖")
        }
      }
    } else if (res.status === 401 || res.status === 403) {
      throw new Error("认证失败：检查一下用户名和密码")
    } else if (res.status !== 404) {
      throw new Error("读取远端失败：HTTP " + res.status)
    }

    // 1) 库数据合并（收藏 / 最近播放 / 收听记录 / 播放进度）
    library.mergeSync(remote != null ? remote.library : null)
    // 2) 设置合并
    const ms = mergeSettings(remote != null ? remote.settings : null)
    applyLive(ms.changed)

    // 3) 合并后的结果写回去
    const payload = {
      app: "asmr-one",
      schema: 1,
      at: Date.now(),
      device: isMac ? "mac" : "ios",
      library: library.exportSync(),
      settings: ms.out,
    }
    const body = JSON.stringify(payload)
    const putInit = { headers: { "Content-Type": "application/json; charset=utf-8" }, body }
    let put = await davFetch(cfg, "PUT", path, putInit)
    if (put.status === 404 || put.status === 409) {
      // 有些服务器 MKCOL 之后要重试一次
      await ensureDir(cfg, dir)
      put = await davFetch(cfg, "PUT", path, putInit)
    }
    if (put.status === 401 || put.status === 403) throw new Error("写入远端被拒：HTTP " + put.status)
    if (!put.ok) throw new Error("写入远端失败：HTTP " + put.status)

    const now = Date.now()
    const message =
      (remote == null ? "已创建远端同步文件" : "已与远端合并") +
      ` · 收藏 ${library.favorites.length} · 最近播放 ${library.history.length}` +
      (ms.changed.length > 0 ? ` · ${ms.changed.length} 项设置来自远端` : "")
    const result: DavSyncResult = {
      at: now,
      message,
      favorites: library.favorites.length,
      liked: library.liked.length,
      history: library.history.length,
      tracks: library.tracks.length,
      settingsChanged: ms.changed.length,
    }
    saveLast({ at: now, ok: true, message })
    return result
  } catch (e: any) {
    const message = String(e?.message ?? e)
    saveLast({ at: Date.now(), ok: false, message })
    throw e instanceof Error ? e : new Error(message)
  } finally {
    running = false
    notify()
  }
}

/** 打开 app 或回到前台时顺手同步一次（成功 1 分钟内跳过，失败退避 5 分钟）。 */
export function autoSyncIfDue() {
  try {
    if (!davAutoEnabled()) return
    if (loadDavConfig() == null) return
    if (running) return
    const last = davLastSync()
    if (last != null) {
      const age = Date.now() - last.at
      if (last.ok && age < 60000) return
      if (!last.ok && age < 5 * 60000) return
    }
    syncWebdav().catch(() => {
      // 失败已经记在 last 状态里，页面能看到
    })
  } catch {}
}
