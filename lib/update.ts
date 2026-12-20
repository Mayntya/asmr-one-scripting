import { Script, fetch } from "scripting"

/**
 * 启动检查更新。
 *
 * 只有一条数据源：仓库 release 里附带的 version.json（对外一律用 latest 别名，
 * 不写死 tag，否则旧版本的检查逻辑会永远看到同一个「新版本」）。
 * raw 分支上的那份是兜底——GitHub 的 latest 重定向偶尔会被墙。
 *
 * 拿到的版本不自动装：脚本没法静默替换自己，只能把用户带到 Scripting 自己的导入流程
 * （scripting://import_scripts?urls=[...]），剩下的交给系统弹窗。
 */
const REPO = "Mayntya/asmr-one-scripting"
const PAGE_URL = `https://github.com/${REPO}/releases/latest`
const PKG_URL = `https://github.com/${REPO}/releases/latest/download/ASMR-One.scripting`
const VERSION_URLS = [
  `https://github.com/${REPO}/releases/latest/download/version.json`,
  `https://raw.githubusercontent.com/${REPO}/main/version.json`,
]

const CACHE_KEY = "asmr.update.stamp"
const SKIP_KEY = "asmr.update.skip"
/** 6 小时内不重复请求；点「检查更新」是强制刷新。 */
const THROTTLE = 6 * 60 * 60 * 1000
const TIMEOUT = 8000

export interface Release {
  version: string
  notes: string
  download: string
  date: string
}

export interface UpdateState {
  current: string
  /** 服务端最新版本，没查过就是 null */
  latest: Release | null
  /** latest 比当前版本新 */
  fresh: boolean
  /** 这个版本被用户「忽略」过 */
  skipped: boolean
  checking: boolean
  /** 检查失败的说明，成功后清空 */
  error: string | null
}

const EMPTY_RELEASE: Release = { version: "", notes: "", download: PKG_URL, date: "" }

export function currentVersion(): string {
  try {
    const v = Script.metadata?.version
    return typeof v === "string" && v.length > 0 ? v : "0.0.0"
  } catch {
    return "0.0.0"
  }
}

/** 只比较数字段：2.2 == 2.2.0，2.10 > 2.9（别按字符串比）。 */
export function compareVersion(a: string, b: string): number {
  const pa = String(a).split(".").map((x) => parseInt(x, 10) || 0)
  const pb = String(b).split(".").map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

function readStamp(): { at: number; release: Release } | null {
  try {
    const v = Storage.get<{ at: number; release: Release }>(CACHE_KEY)
    if (v == null || typeof v.at !== "number" || v.release == null) return null
    return v
  } catch {
    return null
  }
}

function writeStamp(release: Release) {
  try {
    Storage.set(CACHE_KEY, { at: Date.now(), release })
  } catch {}
}

function skippedVersion(): string {
  try {
    return Storage.get<string>(SKIP_KEY) ?? ""
  } catch {
    return ""
  }
}

function parseRelease(raw: any): Release | null {
  if (raw == null) return null
  const version = String(raw.version ?? "").trim()
  if (!/^\d+(\.\d+)*$/.test(version)) return null
  const notes = Array.isArray(raw.notes) ? raw.notes.join("；") : String(raw.notes ?? "")
  const dl = String(raw.download ?? "").trim()
  return {
    version,
    notes,
    download: dl.length > 0 ? dl : PKG_URL,
    date: String(raw.date ?? ""),
  }
}

function getText(url: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error("检查超时"))
    }, TIMEOUT)
    fetch(url, { headers: { Accept: "application/json" } })
      .then((res: any) => {
        if (!res.ok) throw new Error("HTTP " + res.status)
        return res.text() as Promise<string>
      })
      .then((t: string) => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(t)
      })
      .catch((e: any) => {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(e)
      })
  })
}

let latest: Release | null = null
let checking = false
let error: string | null = null
let started = false
const listeners = new Set<() => void>()

function emit() {
  for (const f of listeners) {
    try {
      f()
    } catch {}
  }
}

export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function updateState(): UpdateState {
  const current = currentVersion()
  return {
    current,
    latest,
    fresh: latest != null && compareVersion(latest.version, current) > 0,
    skipped: latest != null && skippedVersion() === latest.version,
    checking,
    error,
  }
}

function adopt(rel: Release) {
  // 已经跟上/比它还新的版本，留着 banner 只会烦人
  latest = compareVersion(rel.version, currentVersion()) > 0 ? rel : null
}

/** 读缓存立刻出一版状态，网络请求随后跟上。 */
function hydrate() {
  const stamp = readStamp()
  if (stamp != null) adopt(stamp.release)
}

hydrate()

/**
 * 检查一遍。`force` = 用户手点，忽略节流。永远不会 throw。
 * @returns 找到的最新版本（没有更新就是 null）
 */
export async function checkUpdate(force = false): Promise<Release | null> {
  if (checking) return latest
  const stamp = readStamp()
  if (!force && stamp != null && Date.now() - stamp.at < THROTTLE) {
    adopt(stamp.release)
    emit()
    return latest
  }
  checking = true
  error = null
  emit()
  for (const url of VERSION_URLS) {
    try {
      const rel = parseRelease(JSON.parse(await getText(url)))
      if (rel == null) throw new Error("版本文件格式不对")
      writeStamp(rel)
      adopt(rel)
      error = null
      break
    } catch (e: any) {
      error = String(e?.message ?? e)
    }
  }
  checking = false
  emit()
  return latest
}

/** 只拉一次（App 启动用）。 */
export function ensureUpdateCheck() {
  if (started) return
  started = true
  checkUpdate().catch(() => {})
}

/** 忽略这个版本，banner 不再出现。 */
export function skipVersion() {
  const v = latest?.version ?? ""
  if (v.length === 0) return
  try {
    Storage.set(SKIP_KEY, v)
  } catch {}
  emit()
}

/**
 * 去更新：优先把 Scripting 自己的导入流程拉起来（zip 直链，一按就装）。
 * 系统拒绝这个 scheme 时退到 release 页面，用户手动下载。
 */
export async function openUpdate(): Promise<boolean> {
  const target = latest?.download ?? PKG_URL
  // Mac 上用浏览器打开发布页（scripting:// 方案不一定有处理器）
  let mac = false
  try {
    mac = (Device as any)?.isMac === true
  } catch {}
  if (!mac) {
    try {
      const scheme = Script.createImportScriptsURLScheme([target])
      const ok = await Safari.openURL(scheme)
      if (ok) return true
    } catch {}
  }
  try {
    return await Safari.openURL(PAGE_URL)
  } catch {
    return false
  }
}

export async function openReleasePage(): Promise<boolean> {
  try {
    return await Safari.openURL(PAGE_URL)
  } catch {
    return false
  }
}

export const UPDATE_PAGE_URL = PAGE_URL
