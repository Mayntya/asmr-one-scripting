import { Widget } from "scripting"
import { assetUrl } from "./api"
import { player } from "./player"
import { isMac } from "./platform"
import { palette } from "./theme"

/** 桌面小组件与主程序共享的状态 / 命令键（跨进程必须带 { shared: true }）。 */
export const WIDGET_STATE_KEY = "asmr.widget.state"
export const WIDGET_CMD_KEY = "asmr.widget.cmd"

export const WIDGET_COVER_PATH = FileManager.appGroupDocumentsDirectory + "/asmr-widget-cover.jpg"

export interface WidgetState {
  workId: number
  title: string
  workTitle: string
  circle: string
  coverUrl: string
  coverPath: string
  playing: boolean
  time: number
  duration: number
  index: number
  count: number
  prevTitle?: string
  nextTitle?: string
  accent: string
  ts: number
}

export interface WidgetCmd {
  id: string
  cmd: "toggle" | "next" | "prev"
  ts: number
}

export function readWidgetState(): WidgetState | null {
  try {
    const raw = Storage.get<string>(WIDGET_STATE_KEY, { shared: true })
    if (typeof raw !== "string" || raw.length === 0) return null
    const parsed = JSON.parse(raw)
    if (parsed == null || typeof parsed.workId !== "number") return null
    return parsed as WidgetState
  } catch {
    return null
  }
}

export function writeWidgetState(s: WidgetState) {
  try {
    Storage.set(WIDGET_STATE_KEY, JSON.stringify(s), { shared: true })
  } catch {}
}

let cachedCoverUrl = ""
let fetchingCoverUrl = ""
let lastStamp = ""
let lastCmdId: string | null = null
let lastReloadAt = 0
let lastSyncWriteAt = 0

function hasLocalCover(): boolean {
  try {
    return FileManager.existsSync(WIDGET_COVER_PATH)
  } catch {
    return false
  }
}

/** 异步把封面落盘到 App Group，WidgetKit 进程读本地文件 100% 稳定秒出。 */
async function cacheCoverForWidget(url: string) {
  if (url.length === 0) return
  if (url === cachedCoverUrl && hasLocalCover()) return
  if (url === fetchingCoverUrl) return
  fetchingCoverUrl = url
  try {
    const img = await UIImage.fromURL(url)
    if (img == null) return
    const data = img.toJPEGData(0.85)
    if (data == null) return
    FileManager.writeAsDataSync(WIDGET_COVER_PATH, data)
    cachedCoverUrl = url
    // 封面落盘后推一次状态并刷新小组件
    syncWidgetState(true)
  } catch {
  } finally {
    if (fetchingCoverUrl === url) fetchingCoverUrl = ""
  }
}

function reloadWidgetThrottled(force = false) {
  if (isMac) return
  const now = Date.now()
  if (!force && now - lastReloadAt < 1200) return
  lastReloadAt = now
  try {
    Widget.reloadAll()
  } catch {}
}

/** 把当前播放器状态写入共享域；仅在关键状态变化或 force 时刷新小组件，保护 WidgetKit 刷新预算。 */
export function syncWidgetState(forceReload = false) {
  if (isMac) return
  const s = player.state
  const w = s.work
  if (w == null) return
  const tr = s.tracks[s.index]
  const n = s.tracks.length
  const prevTitle = n > 0 ? s.tracks[(s.index - 1 + n) % n]?.title || "" : ""
  const nextTitle = n > 0 ? s.tracks[(s.index + 1) % n]?.title || "" : ""
  const coverUrl = assetUrl(w.cover || w.thumb || w.samCover)
  if (coverUrl.length > 0 && (coverUrl !== cachedCoverUrl || !hasLocalCover())) {
    cacheCoverForWidget(coverUrl)
  }
  // 只有当前作品封面已落盘时才传本地路径，避免切作品瞬间显示上一部作品的旧封面
  const coverPath = coverUrl.length > 0 && coverUrl === cachedCoverUrl && hasLocalCover() ? WIDGET_COVER_PATH : ""
  const accent = String(palette("dark").accent)
  const next: WidgetState = {
    workId: w.id,
    title: tr?.title || w.title || "",
    workTitle: w.title || "",
    circle: w.circle || "",
    coverUrl,
    coverPath,
    playing: s.playing,
    time: Math.floor(s.time || 0),
    duration: Math.floor(s.duration || tr?.duration || 0),
    index: s.index,
    count: n,
    prevTitle,
    nextTitle,
    accent,
    ts: Date.now(),
  }
  lastSyncWriteAt = next.ts
  writeWidgetState(next)

  const stamp = `${next.workId}|${next.index}|${next.playing ? 1 : 0}|${next.coverPath ? 1 : 0}|${next.accent}`
  if (forceReload || stamp !== lastStamp) {
    lastStamp = stamp
    reloadWidgetThrottled(forceReload)
  }
}

/** 消费桌面小组件按钮发过来的控制命令。 */
function pollWidgetCmd(): boolean {
  try {
    const raw = Storage.get<string>(WIDGET_CMD_KEY, { shared: true })
    if (typeof raw !== "string" || raw.length === 0) return false
    const c = JSON.parse(raw) as Partial<WidgetCmd> | null
    const id = typeof c?.id === "string" ? c.id : ""
    if (id.length === 0) return false
    if (lastCmdId == null) {
      // 启动第一次读到历史命令只记不执行（除非是 5 秒内刚点的）
      lastCmdId = id
      if (typeof c?.ts !== "number" || Date.now() - c.ts > 5000) return false
    } else if (id === lastCmdId) {
      return false
    } else {
      lastCmdId = id
    }
    if (c?.cmd === "toggle") player.toggle()
    else if (c?.cmd === "next") player.next()
    else if (c?.cmd === "prev") player.prev()
    else return false
    return true
  } catch {
    return false
  }
}

let subscribed = false

/** 启动小组件桥接：订阅播放器关键变化，供 index.tsx 启动时调用。 */
export function initWidgetBridge() {
  if (isMac) return
  if (subscribed) return
  subscribed = true
  // 先记一下启动前已有的命令 id，免得误执行旧命令
  try {
    const raw = Storage.get<string>(WIDGET_CMD_KEY, { shared: true })
    if (typeof raw === "string" && raw.length > 0) {
      const c = JSON.parse(raw) as Partial<WidgetCmd> | null
      if (typeof c?.id === "string" && (typeof c?.ts !== "number" || Date.now() - c.ts > 5000)) {
        lastCmdId = c.id
      }
    }
  } catch {}
  player.subscribe(() => {
    try {
      syncWidgetState(false)
    } catch {}
  })
}

/** 心跳里每秒轮询一次小组件发来的控制命令；播放中每 30 秒低频刷新一次进度快照。 */
export function widgetTick() {
  if (isMac) return
  if (pollWidgetCmd()) {
    syncWidgetState(true)
    return
  }
  if (player.state.playing && Date.now() - lastSyncWriteAt >= 30000) {
    syncWidgetState(false)
  }
}
