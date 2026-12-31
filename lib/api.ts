import { AbortController, fetch } from "scripting"

/** asmr.one 主站 + 三条镜像网关，接口完全同构，音频同一个 CDN。 */
export const API_HOSTS = [
  "https://api.asmr.one",
  "https://api.asmr-300.com",
  "https://api.asmr-200.com",
  "https://api.asmr-100.com",
]

const HOST_KEY = "asmr_client_api_host"

let hostIdx = 0
try {
  const saved = Storage.get<number>(HOST_KEY)
  if (typeof saved === "number" && saved >= 0 && saved < API_HOSTS.length) hostIdx = saved
} catch {}

export function apiHost(): string {
  return API_HOSTS[hostIdx]
}

export function apiHostIndex(): number {
  return hostIdx
}

export function apiHostLabel(i = hostIdx): string {
  return (API_HOSTS[i] ?? API_HOSTS[hostIdx]).replace(/^https?:\/\/(?:api\.)?/i, "")
}

const HOST_COOLDOWN_MS = 2 * 60 * 1000
const hostCooldownUntil: number[] = API_HOSTS.map(() => 0)
let failoverPromise: Promise<number> | null = null

function markHostFailed(i: number) {
  if (i >= 0 && i < hostCooldownUntil.length) {
    hostCooldownUntil[i] = Date.now() + HOST_COOLDOWN_MS
  }
}

function markHostHealthy(i: number) {
  if (i >= 0 && i < hostCooldownUntil.length) {
    hostCooldownUntil[i] = 0
  }
}

export interface HostProbeResult {
  index: number
  host: string
  label: string
  ok: boolean
  ms: number
}

let hostListeners: (() => void)[] = []

export function setApiHostIndex(i: number) {
  if (i < 0 || i >= API_HOSTS.length) return
  const changed = i !== hostIdx
  hostIdx = i
  try {
    Storage.set(HOST_KEY, i)
  } catch {}
  if (!changed) return
  for (const fn of hostListeners) {
    try {
      fn()
    } catch {}
  }
}

/** 网关换线时回调，已落盘的绝对地址要跟着重写。 */
export function onHostChange(cb: () => void): () => void {
  hostListeners.push(cb)
  return () => {
    hostListeners = hostListeners.filter((f) => f !== cb)
  }
}

/**
 * 落盘的数据（收藏/历史/离线索引）里存的是取回来那一刻的绝对地址。
 * 网关换线后那些地址就指向一个连不上的 host，封面全部变灰，
 * 所以用到的时候统一按当前 host 重写一遍。
 */
const ASSET_HOST_RE = /^https?:\/\/api(?:\.asmr\.one|\.asmr-\d+\.com)/

export function assetUrl(u: string | null | undefined): string {
  if (u == null || u.length === 0) return ""
  const m = ASSET_HOST_RE.exec(u)
  if (m == null) return u
  return apiHost() + u.slice(m[0].length)
}

/** 同上，顺手把 Work 的三个封面地址都过一遍。 */
export function fixWorkHosts(w: Work): Work {
  if (w == null) return w
  return {
    ...w,
    cover: assetUrl(w.cover),
    thumb: assetUrl(w.thumb),
    samCover: assetUrl(w.samCover),
  }
}

/** ——— 账号 ——— */
const TOKEN_KEY = "asmr_client_token"
const NAME_KEY = "asmr_client_user"

let token: string | null = null
let userName: string | null = null
try {
  token = Storage.get<string>(TOKEN_KEY) ?? null
  userName = Storage.get<string>(NAME_KEY) ?? null
} catch {}

let authListeners: (() => void)[] = []

export function authUser(): string | null {
  return userName
}

export function isLoggedIn(): boolean {
  return token != null
}

export function onAuthChange(cb: () => void): () => void {
  authListeners.push(cb)
  return () => {
    authListeners = authListeners.filter((f) => f !== cb)
  }
}

function emitAuth() {
  for (const f of authListeners) {
    try {
      f()
    } catch {}
  }
}

/** 登录挂在 POST /api/auth/me 上（Kikoeru 那套的怪设计），body 是 name + password。 */
export async function loginAccount(name: string, password: string): Promise<string> {
  let lastErr: any = null
  for (let attempt = 0; attempt < API_HOSTS.length; attempt++) {
    const i = (hostIdx + attempt) % API_HOSTS.length
    try {
      const res = await withTimeout(
        fetch(API_HOSTS[i] + "/api/auth/me", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "" },
          body: JSON.stringify({ name, password }),
        }),
        REQ_TIMEOUT
      )
      const text = await withTimeout(res.text() as Promise<string>, REQ_TIMEOUT)
      let json: any = null
      try {
        json = JSON.parse(text)
      } catch {}
      if (!res.ok) {
        const err: any = new Error(String(json?.error ?? json?.message ?? "登录失败 " + res.status))
        err.status = res.status
        if (res.status >= 400 && res.status < 500) err.permanent = true
        throw err
      }
      const tk = json?.token
      if (typeof tk !== "string" || tk.length < 10) {
        const err: any = new Error("服务端没给 token")
        err.permanent = true
        throw err
      }
      if (i !== hostIdx) setApiHostIndex(i)
      token = tk
      userName = String(json?.user?.name ?? name)
      markPlaylistId = null
      try {
        Storage.set(TOKEN_KEY, token)
        Storage.set(NAME_KEY, userName)
      } catch {}
      emitAuth()
      return userName
    } catch (e: any) {
      lastErr = e
      if (e?.permanent === true) break
    }
  }
  throw lastErr ?? new Error("连不上服务器，检查一下网络")
}

export function logoutAccount() {
  token = null
  userName = null
  markPlaylistId = null
  clearApiCache()
  try {
    Storage.remove(TOKEN_KEY)
    Storage.remove(NAME_KEY)
  } catch {}
  emitAuth()
}

/** 开机验一下 token 还算不算数。 */
export async function refreshAccount(): Promise<string | null> {
  if (token == null) return null
  try {
    const json = await apiFetch("/api/auth/me")
    if (json?.user?.loggedIn === true) {
      userName = String(json.user.name ?? userName ?? "")
      try {
        Storage.set(NAME_KEY, userName)
      } catch {}
      emitAuth()
      return userName
    }
    logoutAccount()
    return null
  } catch (e: any) {
    // token 过期就清掉，别一直拿个废票去请求
    if (e?.status === 401 || e?.status === 403) {
      logoutAccount()
      return null
    }
    return userName
  }
}

/** 单次请求超时（ms）：配合 AbortController 真正中止慢连接，及时切换镜像。 */
const REQ_TIMEOUT = 8500
const PROBE_TIMEOUT = 5000
const PROBE_PATH = "/api/works?order=create_date&sort=desc&page=1&pageSize=1"

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error("请求超时"))
    }, ms)
    p.then((v) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(v)
    }).catch((e) => {
      if (done) return
      done = true
      clearTimeout(timer)
      reject(e)
    })
  })
}

async function fetchWithTimeout(
  url: string,
  init: Record<string, any> = {},
  ms = REQ_TIMEOUT
): Promise<Awaited<ReturnType<typeof fetch>>> {
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    try {
      ctrl.abort()
    } catch {}
  }, ms)
  try {
    return await fetch(url, {
      ...init,
      timeout: Math.max(1, Math.ceil(ms / 1000)),
      signal: ctrl.signal,
    })
  } catch (e: any) {
    if (timedOut) throw new Error("请求超时")
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function probeHost(index: number, signal?: any): Promise<HostProbeResult> {
  const host = API_HOSTS[index]
  const label = apiHostLabel(index)
  const t0 = Date.now()
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    try {
      ctrl.abort()
    } catch {}
  }, PROBE_TIMEOUT)
  const onParentAbort = () => {
    try {
      ctrl.abort()
    } catch {}
  }
  if (signal != null && typeof signal.addEventListener === "function") {
    try {
      if (signal.aborted) ctrl.abort()
      else signal.addEventListener("abort", onParentAbort, { once: true })
    } catch {}
  }
  try {
    const res = await fetch(host + PROBE_PATH, {
      headers: { Accept: "application/json" },
      timeout: Math.ceil(PROBE_TIMEOUT / 1000),
      signal: ctrl.signal,
    })
    const ms = Math.max(1, Date.now() - t0)
    if (res.ok) {
      markHostHealthy(index)
      return { index, host, label, ok: true, ms }
    }
    return { index, host, label, ok: false, ms }
  } catch {
    return { index, host, label, ok: false, ms: timedOut ? PROBE_TIMEOUT : Math.max(1, Date.now() - t0) }
  } finally {
    clearTimeout(timer)
    if (signal != null && typeof signal.removeEventListener === "function") {
      try {
        signal.removeEventListener("abort", onParentAbort)
      } catch {}
    }
  }
}

/** 并发测速全部镜像网关。 */
export async function probeAllHosts(): Promise<HostProbeResult[]> {
  return await Promise.all(API_HOSTS.map((_, i) => probeHost(i)))
}

/** 并发测速并自动切换到最快的可用镜像。 */
export async function pickFastestHost(): Promise<HostProbeResult | null> {
  const results = await probeAllHosts()
  const ok = results.filter((r) => r.ok).sort((a, b) => a.ms - b.ms)
  if (ok.length === 0) return null
  setApiHostIndex(ok[0].index)
  return ok[0]
}

/** 单飞并发竞速故障转移：多个并发请求失败时共享同一次探测，首个成功的镜像胜出并立即取消其余探测。 */
function failoverFrom(failedIdx: number): Promise<number> {
  if (failoverPromise != null) return failoverPromise
  const now = Date.now()
  let candidates = API_HOSTS.map((_, i) => i).filter((i) => i !== failedIdx && hostCooldownUntil[i] <= now)
  if (candidates.length === 0) {
    candidates = API_HOSTS.map((_, i) => i).filter((i) => i !== failedIdx)
  }
  if (candidates.length === 0) return Promise.resolve(-1)

  const groupCtrl = new AbortController()
  const p = new Promise<number>((resolve) => {
    let settled = false
    let left = candidates.length
    for (const i of candidates) {
      probeHost(i, groupCtrl.signal)
        .then((res) => {
          if (settled) return
          if (res.ok) {
            settled = true
            try {
              groupCtrl.abort()
            } catch {}
            setApiHostIndex(i)
            resolve(i)
            return
          }
          left -= 1
          if (left <= 0) resolve(-1)
        })
        .catch(() => {
          if (settled) return
          left -= 1
          if (left <= 0) resolve(-1)
        })
    }
  })

  failoverPromise = p
  p.finally(() => {
    if (failoverPromise === p) failoverPromise = null
  })
  return p
}

/** 先走当前网关；非 4xx 失败则标记冷却并发起单飞竞速切线，必要时再兜底遍历剩余网关。 */
async function apiFetch(path: string): Promise<any> {
  const headers: Record<string, string> = { Accept: "application/json" }
  if (token != null) headers.Authorization = "Bearer " + token

  const tryHost = async (i: number) => {
    const res = await fetchWithTimeout(API_HOSTS[i] + path, { headers }, REQ_TIMEOUT)
    if (!res.ok) {
      const err: any = new Error("HTTP " + res.status)
      err.status = res.status
      // 4xx 是确定性的，换一路也是同一个答案，白白多等
      if (res.status >= 400 && res.status < 500) err.permanent = true
      throw err
    }
    const json = await withTimeout(res.json() as Promise<any>, REQ_TIMEOUT)
    markHostHealthy(i)
    return json
  }

  const first = hostIdx
  const tried = new Set<number>([first])
  let lastErr: any = null

  try {
    return await tryHost(first)
  } catch (e: any) {
    if (e?.permanent === true) throw e
    lastErr = e
    markHostFailed(first)
  }

  const raced = await failoverFrom(first)
  if (raced >= 0 && !tried.has(raced)) {
    tried.add(raced)
    try {
      return await tryHost(raced)
    } catch (e: any) {
      if (e?.permanent === true) throw e
      lastErr = e
      markHostFailed(raced)
    }
  }

  for (let offset = 1; offset < API_HOSTS.length; offset++) {
    const i = (first + offset) % API_HOSTS.length
    if (tried.has(i)) continue
    tried.add(i)
    try {
      const json = await tryHost(i)
      if (i !== hostIdx) setApiHostIndex(i)
      return json
    } catch (e: any) {
      lastErr = e
      if (e?.permanent === true) break
      markHostFailed(i)
    }
  }

  throw lastErr ?? new Error("连不上服务器，检查一下网络")
}

export { apiFetch }

export interface Work {
  id: number
  title: string
  circle: string
  vas: string[]
  tags: string[]
  duration: number
  nsfw: boolean
  rate: number
  rateCount: number
  dlCount: number
  release: string
  cover: string
  thumb: string
  samCover: string
}

export interface TrackNode {
  key: string
  title: string
  type: "folder" | "audio" | "image" | "other"
  duration: number
  url?: string
  lowUrl?: string
  size?: number
  children: TrackNode[]
}

function mapWork(w: any): Work {
  return {
    id: Number(w.id),
    title: String(w.title ?? ""),
    circle: String(w.circle?.name ?? ""),
    vas: (w.vas ?? []).map((v: any) => String(v.name)),
    tags: (w.tags ?? []).map((t: any) => String(t.i18n?.["zh-cn"]?.name ?? t.name)),
    duration: Number(w.duration ?? 0),
    nsfw: w.nsfw === true,
    rate: Number(w.rate_average_2dp ?? 0),
    rateCount: Number(w.rate_count ?? 0),
    dlCount: Number(w.dl_count ?? 0),
    release: String(w.release ?? ""),
    cover: `${apiHost()}/api/cover/${w.id}.jpg?type=main`,
    thumb: `${apiHost()}/api/cover/${w.id}.jpg?type=240x240`,
    samCover: `${apiHost()}/api/cover/${w.id}.jpg?type=sam`,
  }
}

export interface SearchResult {
  works: Work[]
  total: number
  page: number
}

/** `new` = 站点自己的「最新」（收录日 create_date）：新作往往先上架、后发售，两者能差好几周；
 *  之前首页池子用 release，结果新上架的条目一直进不来。 */
export type SortKey = "new" | "release" | "dl_count" | "rating"

/** 服务端排序字段。`rating` 前端叫这个名字，线上只认 `rate_average_2dp`（传 rating 返回 0 条）。 */
const ORDER_WIRE: Record<SortKey, string> = {
  new: "create_date",
  release: "release",
  dl_count: "dl_count",
  rating: "rate_average_2dp",
}

/** 每次拿到作品列表时通知外部（本地标签/CV 索引靠这个积累）。 */
let worksSink: ((list: Work[]) => void) | null = null

export function onWorksLoaded(cb: (list: Work[]) => void) {
  worksSink = cb
}

function emitWorks(list: Work[]) {
  if (worksSink == null || list.length === 0) return
  try {
    worksSink(list)
  } catch {}
}

const SEARCH_TTL_MS = 3 * 60 * 1000
const SEARCH_CACHE_MAX = 64
const TRACKS_TTL_MS = 10 * 60 * 1000
const TRACKS_CACHE_MAX = 80

const searchCache = new Map<string, { at: number; value: SearchResult }>()
const searchInflight = new Map<string, Promise<SearchResult>>()
const tracksCache = new Map<number, { at: number; value: TrackNode[] }>()
const tracksInflight = new Map<number, Promise<TrackNode[]>>()

function rewriteTrackHosts(nodes: TrackNode[]): TrackNode[] {
  return nodes.map((n) => ({
    ...n,
    url: n.url != null ? assetUrl(n.url) : undefined,
    lowUrl: n.lowUrl != null ? assetUrl(n.lowUrl) : undefined,
    children: n.children.length > 0 ? rewriteTrackHosts(n.children) : [],
  }))
}

export function clearApiCache() {
  searchCache.clear()
  tracksCache.clear()
}

export async function searchWorks(
  keyword: string,
  page: number,
  order: SortKey = "new",
  pageSize = 20,
  opts?: { fresh?: boolean }
): Promise<SearchResult> {
  const kw = keyword.trim()
  const key = `${kw}|${page}|${order}|${pageSize}`
  const now = Date.now()
  if (!opts?.fresh) {
    const hit = searchCache.get(key)
    if (hit != null && now - hit.at <= SEARCH_TTL_MS) {
      searchCache.delete(key)
      searchCache.set(key, hit)
      return { ...hit.value, works: hit.value.works.map(fixWorkHosts) }
    }
    const ongoing = searchInflight.get(key)
    if (ongoing != null) return ongoing
  }
  const tail = `order=${ORDER_WIRE[order] ?? order}&sort=desc&page=${page}&pageSize=${pageSize}`
  const path =
    kw.length === 0
      ? `/api/works?${tail}`
      : `/api/search/${encodeURIComponent(kw)}?${tail}&includeTranslationWorks=true`
  const job = (async () => {
    const json: any = await apiFetch(path)
    const works: Work[] = (json.works ?? []).map(mapWork)
    emitWorks(works)
    const value: SearchResult = {
      works,
      total: Number(json.pagination?.totalCount ?? 0),
      page,
    }
    searchCache.set(key, { at: Date.now(), value })
    while (searchCache.size > SEARCH_CACHE_MAX) {
      const oldest = searchCache.keys().next().value
      if (oldest == null) break
      searchCache.delete(oldest)
    }
    return value
  })()
  if (!opts?.fresh) searchInflight.set(key, job)
  try {
    return await job
  } finally {
    if (searchInflight.get(key) === job) searchInflight.delete(key)
  }
}

export async function getTracks(workId: number, opts?: { fresh?: boolean }): Promise<TrackNode[]> {
  const now = Date.now()
  if (!opts?.fresh) {
    const hit = tracksCache.get(workId)
    if (hit != null && now - hit.at <= TRACKS_TTL_MS) {
      tracksCache.delete(workId)
      tracksCache.set(workId, hit)
      return rewriteTrackHosts(hit.value)
    }
    const ongoing = tracksInflight.get(workId)
    if (ongoing != null) return ongoing
  }
  const job = (async () => {
    const json: any = await apiFetch(`/api/tracks/${workId}`)

    let seq = 0
    const map = (n: any): TrackNode => {
      seq += 1
      const type =
        n.type === "folder" ? "folder" : n.type === "audio" ? "audio" : n.type === "image" ? "image" : "other"
      return {
        key: String(n.hash ?? `n${seq}`),
        title: String(n.title ?? ""),
        type,
        duration: Number(n.duration ?? 0),
        url: n.mediaStreamUrl ? String(n.mediaStreamUrl) : n.mediaDownloadUrl ? String(n.mediaDownloadUrl) : undefined,
        lowUrl: n.streamLowQualityUrl ? String(n.streamLowQualityUrl) : undefined,
        size: Number(n.size ?? 0),
        children: (n.children ?? []).map(map),
      }
    }

    const value = (json ?? []).map(map)
    tracksCache.set(workId, { at: Date.now(), value })
    while (tracksCache.size > TRACKS_CACHE_MAX) {
      const oldest = tracksCache.keys().next().value
      if (oldest == null) break
      tracksCache.delete(oldest)
    }
    return value
  })()
  if (!opts?.fresh) tracksInflight.set(workId, job)
  try {
    return await job
  } finally {
    if (tracksInflight.get(workId) === job) tracksInflight.delete(workId)
  }
}

export function flattenAudio(nodes: TrackNode[]): TrackNode[] {
  const out: TrackNode[] = []
  for (const n of nodes) {
    if (n.type === "folder") out.push(...flattenAudio(n.children))
    else if (n.type === "audio" && (n.url != null || n.lowUrl != null)) out.push(n)
  }
  return out
}

/** 字幕文件扩展名。 */
const SUB_EXT = /\.(lrc|srt|vtt|ass)$/i

function stripExt(title: string): string {
  return title.replace(/\.[^.]+$/, "").trim().toLowerCase()
}

/** 多语言目录里挑一份：简体 > 裸目录 > 繁体 > 英日。 */
function langScore(path: string): number {
  const p = path.toLowerCase()
  if (/简体|簡体|简中|chs|zh-cn|zh-hans/.test(p)) return 3
  if (/繁體|繁体|cht|zh-tw|zh-hant/.test(p)) return 1
  if (/english|英文|japanese|日本語|\.ja\.|\.en\./.test(p)) return 0
  return 2
}

interface NodeHit {
  node: TrackNode
  dir: string
}

function collect(nodes: TrackNode[], dir: string, kind: "audio" | "sub", out: NodeHit[]) {
  for (const n of nodes) {
    if (n.type === "folder") {
      collect(n.children, dir + n.title + "/", kind, out)
    } else if (kind === "audio") {
      if (n.type === "audio" && n.url != null) out.push({ node: n, dir })
    } else if (SUB_EXT.test(n.title) && n.url != null) {
      out.push({ node: n, dir })
    }
  }
}

/**
 * 给某一轨找它自己的字幕。asmr.one 上是**每轨一份**，常见命名：
 * `1.序章.mp3` ↔ `1.序章.mp3.vtt`，或与音频同名的 `1.序章.lrc`
 * （字幕常放在 LRC/ 、字幕（机翻）/ 之类另一层目录里）。
 */
export function pickSubtitle(nodes: TrackNode[], track: TrackNode): TrackNode | null {
  const subs: NodeHit[] = []
  collect(nodes, "", "sub", subs)
  if (subs.length === 0) return null
  const audios: NodeHit[] = []
  collect(nodes, "", "audio", audios)

  const self = audios.find((a) => a.node.key === track.key) ?? audios.find((a) => a.node.title === track.title)
  const dir = self != null ? self.dir : ""
  const tTitle = track.title.toLowerCase()
  const tBase = stripExt(track.title)

  let best: NodeHit | null = null
  let bestScore = -1e9
  for (const s of subs) {
    const name = s.node.title.toLowerCase()
    let score = 0
    if (name === tTitle || name.startsWith(tTitle + ".")) score += 20
    else if (tBase !== "" && stripExt(s.node.title) === tBase) score += 16
    if (dir !== "" && s.dir === dir) score += 5
    score += langScore(s.dir + s.node.title) * 0.1
    if (score > bestScore) {
      bestScore = score
      best = s
    }
  }

  if (best != null && bestScore >= 16) return best.node

  // 名字完全对不上（逐轨命名各异时）：按同目录顺序对齐
  const inDir = audios.filter((a) => a.dir === dir)
  const i = self != null ? inDir.findIndex((a) => a.node.key === (self as NodeHit).node.key) : -1
  if (i >= 0) {
    const sameDirSubs = subs.filter((s) => s.dir === dir)
    if (i < sameDirSubs.length) return sameDirSubs[i].node
    if (i < subs.length) return subs[i].node
  }
  return best != null && bestScore > 0 ? best.node : subs[0].node
}

/** 拉文本资源（字幕/台本用）。若命中镜像网关，失败时自动单飞竞速切线重试。 */
export async function fetchText(url: string): Promise<string> {
  const headers: Record<string, string> = {}
  if (token != null) headers["Authorization"] = "Bearer " + token
  const fixed = assetUrl(url)
  const m = ASSET_HOST_RE.exec(fixed)
  if (m == null) {
    const res = await fetchWithTimeout(fixed, { headers }, REQ_TIMEOUT)
    if (!res.ok) throw new Error("HTTP " + res.status)
    return await withTimeout(res.text() as Promise<string>, REQ_TIMEOUT)
  }
  const path = fixed.slice(m[0].length)
  const tryHost = async (i: number) => {
    const res = await fetchWithTimeout(API_HOSTS[i] + path, { headers }, REQ_TIMEOUT)
    if (!res.ok) {
      const err: any = new Error("HTTP " + res.status)
      err.status = res.status
      if (res.status >= 400 && res.status < 500) err.permanent = true
      throw err
    }
    const text = await withTimeout(res.text() as Promise<string>, REQ_TIMEOUT)
    markHostHealthy(i)
    return text
  }
  const first = hostIdx
  const tried = new Set<number>([first])
  let lastErr: any = null
  try {
    return await tryHost(first)
  } catch (e: any) {
    if (e?.permanent === true) throw e
    lastErr = e
    markHostFailed(first)
  }
  const raced = await failoverFrom(first)
  if (raced >= 0 && !tried.has(raced)) {
    tried.add(raced)
    try {
      return await tryHost(raced)
    } catch (e: any) {
      if (e?.permanent === true) throw e
      lastErr = e
      markHostFailed(raced)
    }
  }
  for (let offset = 1; offset < API_HOSTS.length; offset++) {
    const i = (first + offset) % API_HOSTS.length
    if (tried.has(i)) continue
    tried.add(i)
    try {
      const text = await tryHost(i)
      if (i !== hostIdx) setApiHostIndex(i)
      return text
    } catch (e: any) {
      lastErr = e
      if (e?.permanent === true) break
      markHostFailed(i)
    }
  }
  throw lastErr ?? new Error("连不上服务器，检查一下网络")
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const pad = (n: number) => (n < 10 ? "0" + n : String(n))
  return h > 0 ? `${h}:${pad(m)}:${pad(ss)}` : `${m}:${pad(ss)}`
}

/** ——— 云端收藏（asmr.one 的 __SYS_PLAYLIST_MARKED） ——— */

let markPlaylistId: string | null = null

async function defaultMarkPlaylistId(): Promise<string> {
  if (markPlaylistId != null) return markPlaylistId
  const json: any = await apiFetch("/api/playlist/get-default-mark-target-playlist")
  const id = String(json?.id ?? "")
  if (id.length < 10) throw new Error("拿不到收藏夹 id")
  markPlaylistId = id
  return id
}

/** 拉服务端全部收藏。未登录返回空数组。 */
export async function fetchCloudFavorites(): Promise<Work[]> {
  if (token == null) return []
  const pid = await defaultMarkPlaylistId()
  const out: Work[] = []
  for (let page = 1; page <= 20; page++) {
    const json: any = await apiFetch(`/api/playlist/get-playlist-works?id=${pid}&page=${page}&pageSize=100`)
    const works: any[] = Array.isArray(json?.works) ? json.works : []
    for (const w of works) out.push(mapWork(w))
    const total = Number(json?.pagination?.totalCount ?? 0)
    if (works.length === 0 || out.length >= total) break
  }
  emitWorks(out)
  return out
}

/** 把收藏变更推回服务端。失败不抛，只是返回 false。 */
export async function pushCloudFavorite(ids: number[], add: boolean): Promise<boolean> {
  if (token == null || ids.length === 0) return false
  try {
    const pid = await defaultMarkPlaylistId()
    const path = add ? "/api/playlist/add-works-to-playlist" : "/api/playlist/remove-works-from-playlist"
    const body = JSON.stringify({ id: pid, works: ids })
    for (let attempt = 0; attempt < API_HOSTS.length; attempt++) {
      const i = (hostIdx + attempt) % API_HOSTS.length
      try {
        const res = await withTimeout(
          fetch(API_HOSTS[i] + path, {
            method: "POST",
            headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: "Bearer " + token },
            body,
          }),
          REQ_TIMEOUT
        )
        if (res.ok) {
          if (i !== hostIdx) setApiHostIndex(i)
          return true
        }
        if (res.status >= 400 && res.status < 500) return false
      } catch {}
    }
    return false
  } catch {
    return false
  }
}
