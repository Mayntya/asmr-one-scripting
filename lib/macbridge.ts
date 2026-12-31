import { assetUrl } from "./api"
import { player } from "./player"
import { isMac } from "./platform"

/** 共享域里跟菜单栏小脚本（mac_menu_bar_status.tsx）交换的三个键。 */
export const MAC_NOW_KEY = "asmr.mac.now"
export const MAC_QUEUE_KEY = "asmr.mac.queue"
export const MAC_CMD_KEY = "asmr.mac.cmd"

/** 当前播放态，每秒刷新（体积小，菜单栏状态条和面板都读它）。 */
export type MacNow = {
  /** 当前音轨名；没在播放时是空串。 */
  title: string
  /** 社团名。 */
  sub: string
  /** 作品名（专辑名），和 title 不同时才显示。 */
  work: string
  /** 封面绝对地址。 */
  cover: string
  playing: boolean
  loading: boolean
  time: number
  duration: number
  index: number
  count: number
  ts: number
}

/** 整张专辑的播放清单，只在换作品 / 换轨列表时写一次（避免每秒重复落盘）。 */
export type MacQueue = {
  workId: number
  work: string
  circle: string
  cover: string
  /** t = 音轨名（截断到 90 字），d = 秒数。 */
  tracks: { t: string; d: number }[]
}

/** 菜单栏发过来的命令：toggle / next / prev / jump(索引) / seek(秒)。 */
type MacCmd = { id: string; cmd: string; value?: number }

/** 上次看到的命令原文；启动时先读一次，免得把历史命令当成新命令执行。 */
let lastCmd: string | null = null
/** 上次写进共享域的状态签名与时间，空闲/暂停时避免每秒无意义写盘。 */
let lastNowSig = ""
let lastNowAt = 0
let lastQueue = ""
let lastQueueWorkId = -1
let lastQueueTracks: any = null
let lastQueueCover = ""

/** 太长的工作会塞爆共享域，截一截——菜单栏也不是拿来读 300 轨的。 */
const MAX_TRACKS = 100
const MAX_TITLE = 90
const HEARTBEAT_MS = 5000

/** 初始化菜单栏桥接：先把启动前已有的历史命令记下来，避免首次新装时吞掉用户的第一次点击。 */
export function initMacBridge() {
  if (!isMac) return
  if (lastCmd != null) return
  try {
    const raw = Storage.get<string>(MAC_CMD_KEY, { shared: true })
    lastCmd = typeof raw === "string" ? raw : ""
  } catch {
    lastCmd = ""
  }
}

function writeNow(force = false) {
  const s = player.state
  const w = s.work
  const nowMs = Date.now()
  const cover = w != null ? assetUrl(w.cover || w.thumb || w.samCover) : ""
  const tr = s.tracks[s.index]
  const title = w == null ? "" : tr?.title || w.title || ""
  const sig = `${w?.id ?? 0}|${s.index}|${s.playing ? 1 : 0}|${s.loading ? 1 : 0}|${Math.floor(s.time)}|${Math.floor(s.duration)}|${cover}|${title}`
  if (!force) {
    if (w == null) {
      if (lastNowSig === sig) return
    } else if (sig === lastNowSig && nowMs - lastNowAt < HEARTBEAT_MS) {
      return
    }
  }
  lastNowSig = sig
  lastNowAt = nowMs

  const now: MacNow = {
    title,
    sub: w?.circle ?? "",
    work: w?.title ?? "",
    cover,
    playing: s.playing,
    loading: s.loading,
    time: s.time,
    duration: s.duration,
    index: s.index,
    count: s.tracks.length,
    ts: nowMs,
  }
  Storage.set(MAC_NOW_KEY, JSON.stringify(now), { shared: true })

  const workId = w?.id ?? 0
  if (workId !== lastQueueWorkId || s.tracks !== lastQueueTracks || cover !== lastQueueCover) {
    lastQueueWorkId = workId
    lastQueueTracks = s.tracks
    lastQueueCover = cover
    const q: MacQueue = {
      workId,
      work: w?.title ?? "",
      circle: w?.circle ?? "",
      cover,
      tracks: s.tracks.slice(0, MAX_TRACKS).map((t) => ({
        t: (t.title || "").slice(0, MAX_TITLE),
        d: Math.round(t.duration || 0),
      })),
    }
    const qs = JSON.stringify(q)
    if (qs !== lastQueue) {
      lastQueue = qs
      Storage.set(MAC_QUEUE_KEY, qs, { shared: true })
    }
  }
}

function applyCmd(raw: string) {
  if (lastCmd == null) {
    initMacBridge()
  }
  if (raw === lastCmd) return
  lastCmd = raw
  const c = JSON.parse(raw) as Partial<MacCmd> | null
  const cmd = typeof c?.cmd === "string" ? c.cmd : ""
  const value = typeof c?.value === "number" && Number.isFinite(c.value) ? c.value : 0
  if (cmd === "toggle") player.toggle()
  else if (cmd === "next") player.next()
  else if (cmd === "prev") player.prev()
  else if (cmd === "jump") player.jumpTo(Math.round(value))
  else if (cmd === "seek") player.seek(Math.max(0, value))
}

/** 主程序心跳（index.tsx 每秒调一次）：把播放态写进共享域，并读菜单栏发来的命令。 */
export function macTick() {
  if (!isMac) return
  initMacBridge()
  let ran = false
  try {
    writeNow()
  } catch {}
  try {
    // 注意：共享域读写都必须带 { shared: true }，漏了就是各写各的私有域，菜单栏永远读到 null
    const raw = Storage.get<string>(MAC_CMD_KEY, { shared: true })
    if (typeof raw === "string" && raw.length > 0) {
      const before = lastCmd
      applyCmd(raw)
      ran = lastCmd !== before
    }
  } catch {}
  // 执行完命令马上补写一次，不然菜单栏还要多等一整秒才看到结果
  if (ran) {
    try {
      writeNow(true)
    } catch {}
  }
}
