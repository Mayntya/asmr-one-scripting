import type { TrackNode, Work } from "./api"
import { assetUrl, fixWorkHosts } from "./api"

/**
 * 离线缓存。文件放 App Group（不进 iCloud 同步，也不出现在「文件」App 里），
 * 索引只记相对路径，删掉目录就是彻底删除。
 *
 * 队列：一轨一个任务，最多同时跑 MAX_CONCURRENT 个，其余自动排队。
 */
const ROOT = FileManager.appGroupDocumentsDirectory + "/asmr-offline"
const INDEX_KEY = "asmr_offline_index"
/** 未下完的队列也落盘：进程被杀（或者用户手动清）后，下次启动接着下。 */
const QUEUE_KEY = "asmr_offline_queue"
const MAX_CONCURRENT = 3

export interface OfflineTrack {
  key: string
  title: string
  duration: number
  /** 相对 ROOT 的路径 */
  file: string
  bytes: number
}

export interface OfflineWork {
  id: number
  title: string
  circle: string
  cover: string
  duration: number
  bytes: number
  at: number
  tracks: OfflineTrack[]
}

export interface WorkProgress {
  workId: number
  title: string
  total: number
  done: number
  running: number
  queued: number
  /** 真实进度 0..1：已下完的整轨 + 正在下的轨的百分比，一起算。 */
  ratio: number
}

interface Task {
  id: string
  workId: number
  key: string
  title: string
  duration: number
  url: string
  dest: string
  rel: string
  state: "queued" | "running"
  ratio: number
  work: Work
  cancel: () => void
}

function readIndex(): OfflineWork[] {
  try {
    const v = Storage.get<OfflineWork[]>(INDEX_KEY)
    if (!Array.isArray(v)) return []
    return v.map((w) => (w != null ? { ...w, cover: assetUrl(w.cover) } : w))
  } catch {
    return []
  }
}

let index: OfflineWork[] = readIndex()
let tasks: Task[] = []
let batches = new Map<number, { title: string; total: number; done: number }>()
let lastError: { workId: number; message: string } | null = null
const listeners = new Set<() => void>()

function persist() {
  try {
    Storage.set(INDEX_KEY, index)
  } catch {}
}

interface SavedTask {
  workId: number
  key: string
  title: string
  duration: number
  url: string
  rel: string
  work: Work
}

function persistQueue() {
  try {
    const rows: SavedTask[] = tasks.map((t) => ({
      workId: t.workId,
      key: t.key,
      title: t.title,
      duration: t.duration,
      url: t.url,
      rel: t.rel,
      work: t.work,
    }))
    Storage.set(QUEUE_KEY, rows)
  } catch {}
}

function emit() {
  for (const f of listeners) {
    try {
      f()
    } catch {}
  }
}

export function subscribeOffline(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function offlineList(): OfflineWork[] {
  return index.slice().sort((a, b) => b.at - a.at)
}

export function offlineOf(workId: number): OfflineWork | null {
  return index.find((w) => w.id === workId) ?? null
}

export function offlineBytes(): number {
  return index.reduce((n, w) => n + w.bytes, 0)
}

/** 播放用：命中本地文件就返回绝对路径，否则 null。 */
export function offlinePath(workId: number, trackKey: string): string | null {
  const w = offlineOf(workId)
  if (w == null) return null
  const t = w.tracks.find((x) => x.key === trackKey)
  if (t == null) return null
  const abs = ROOT + "/" + t.file
  try {
    return FileManager.existsSync(abs) ? abs : null
  } catch {
    return null
  }
}

export function isTrackOffline(workId: number, trackKey: string): boolean {
  return offlinePath(workId, trackKey) != null
}

/** 断网时用：从缓存索引凭空造一份曲目表，播放器会直接读本地文件。 */
export function offlineNodes(workId: number): TrackNode[] {
  const w = offlineOf(workId)
  if (w == null) return []
  return w.tracks.map((t) => ({
    key: t.key,
    title: t.title,
    type: "audio" as const,
    duration: t.duration,
    url: "offline://" + t.key,
    children: [],
  }))
}

function fileSize(path: string): number {
  try {
    return FileManager.statSync(path).size
  } catch {
    return 0
  }
}

const AUDIO_EXT = /\.(mp3|wav|flac|m4a|ogg|opus|aac|ape)$/i

/** 音频取真实扩展名；mp4 这类视频也照实返回，别冒充 mp3。 */
export function audioExt(title: string): string {
  const m = title.match(/\.([a-z0-9]{1,5})$/i)
  return m != null ? m[1].toLowerCase() : "mp3"
}

export const AUDIO_EXTS = ["mp3", "wav", "flac", "m4a", "ogg", "opus", "aac", "ape"]

function isAudioExt(ext: string): boolean {
  return AUDIO_EXTS.includes(ext)
}

function fileNameFor(track: TrackNode): string {
  const base = track.key.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64)
  return `${base}.${audioExt(track.title)}`
}

/** ——— 版本分组：目录 × 格式，用来让用户挑着下 ——— */

export interface DlGroup {
  id: string
  /** 目录路径，根目录为空串 */
  dir: string
  ext: string
  tracks: TrackNode[]
  bytes: number
  duration: number
  /** 是不是真音频（mp4 之类算 false，默认不选） */
  audio: boolean
}

export function groupTracks(nodes: TrackNode[]): DlGroup[] {
  const map = new Map<string, DlGroup>()
  const walk = (ns: TrackNode[], path: string[]) => {
    for (const n of ns) {
      if (n.type === "folder") {
        walk(n.children, [...path, n.title])
      } else if (n.type === "audio" && (n.url != null || n.lowUrl != null)) {
        const ext = audioExt(n.title)
        const dir = normDir(path).join(" / ")
        const id = dir + "|" + ext
        let g = map.get(id)
        if (g == null) {
          g = { id, dir, ext, tracks: [], bytes: 0, duration: 0, audio: isAudioExt(ext) }
          map.set(id, g)
        }
        g.tracks.push(n)
        g.bytes += n.size ?? 0
        g.duration += n.duration ?? 0
      }
    }
  }
  walk(nodes, [])
  return [...map.values()]
}

/** 目录层里任何一段只要是在说格式（/mp3、/1_wav、/2_mp3、/音声（WAV））就剔掉，
 *  否则同一内容的 mp3 / wav 两套会被当成两个不同版本。 */
const FMT_WORD = /(mp3|wav|flac|m4a|ogg|aac|opus|ape)/i

function normDir(path: string[]): string[] {
  return path.filter((p) => !(p.length <= 14 && FMT_WORD.test(p)))
}

/** ——— 队列 ——— */

function downloadOne(
  url: string,
  dest: string,
  onProgress: (got: number, expect: number) => void,
  onCancelable: (cancel: () => void) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    let task: URLSessionDownloadTask
    try {
      task = BackgroundURLSession.startDownload({ url, destination: dest, headers: {} })
    } catch (e: any) {
      reject(e)
      return
    }
    onCancelable(() => {
      try {
        task.cancel()
      } catch {}
    })
    let lastPush = 0
    task.onProgress = (d) => {
      const now = Date.now()
      if (now - lastPush < 200) return
      lastPush = now
      onProgress(d.totalBytesWritten, d.totalBytesExpectedToWrite)
    }
    task.onFinishDownload = (err, details) => {
      if (err != null) reject(err)
      else if (details.destination == null) reject(new Error("下载未落盘"))
      else resolve()
    }
    task.resume()
  })
}

function upsertTrack(work: Work, t: { key: string; title: string; duration: number; rel: string }, bytes: number) {
  let e = index.find((w) => w.id === work.id)
  if (e == null) {
    e = {
      id: work.id,
      title: work.title,
      circle: work.circle,
      cover: work.cover,
      duration: work.duration,
      bytes: 0,
      at: Date.now(),
      tracks: [],
    }
    index = [e, ...index]
  }
  e.tracks = [
    ...e.tracks.filter((x) => x.key !== t.key),
    { key: t.key, title: t.title, duration: t.duration, file: t.rel, bytes },
  ]
  e.bytes = e.tracks.reduce((n, x) => n + x.bytes, 0)
  e.at = Date.now()
  persist()
}

function runningCount(): number {
  return tasks.reduce((n, t) => (t.state === "running" ? n + 1 : n), 0)
}

function pump() {
  for (const t of tasks) {
    if (runningCount() >= MAX_CONCURRENT) break
    if (t.state === "queued") start(t)
  }
}

function finishTask(task: Task) {
  tasks = tasks.filter((t) => t.id !== task.id)
  const b = batches.get(task.workId)
  if (b != null) {
    b.done += 1
    if (b.done >= b.total) batches.delete(task.workId)
  }
  persistQueue()
  emit()
  pump()
}

function start(task: Task) {
  task.state = "running"
  task.ratio = 0
  emit()
  downloadOne(
    task.url,
    task.dest,
    (got, expect) => {
      task.ratio = expect > 0 ? Math.min(1, got / expect) : 0
      emit()
    },
    (cancel) => {
      task.cancel = cancel
    }
  )

  // 后台会话偶尔会把 onFinish 弄丢，进度长时间不动就当成失败，别占着并发槽
  const watch = async () => {
    let lastRatio = -1
    let stalls = 0
    while (tasks.some((t) => t.id === task.id) && task.state === "running") {
      await new Promise<void>((r) => setTimeout(r, 15000))
      if (!tasks.some((t) => t.id === task.id)) return
      if (task.ratio !== lastRatio) {
        lastRatio = task.ratio
        stalls = 0
        continue
      }
      stalls += 1
      if (stalls < 8) continue
      lastError = { workId: task.workId, message: "下载卡住了，已跳过" }
      try {
        task.cancel()
      } catch {}
      tasks = tasks.filter((t) => t.id !== task.id)
      finishTask(task)
      return
    }
  }
  watch()
    .then(() => {
      const sz = fileSize(task.dest)
      upsertTrack(task.work, task, sz)
      finishTask(task)
    })
    .catch((e: any) => {
      // 已经在 tasks 里被移除的，就是用户主动取消，不报错
      if (!tasks.some((t) => t.id === task.id)) {
        pump()
        return
      }
      lastError = { workId: task.workId, message: String(e?.message ?? e) }
      finishTask(task)
    })
}

function makeDir(workId: number) {
  try {
    if (!FileManager.existsSync(ROOT)) FileManager.createDirectorySync(ROOT, true)
    const dir = ROOT + "/" + workId
    if (!FileManager.existsSync(dir)) FileManager.createDirectorySync(dir, true)
  } catch {}
}

/** 入队一批曲目，返回真正加进去的数量。 */
export function enqueueTracks(work: Work, tracks: TrackNode[]): number {
  lastError = null
  const pending: TrackNode[] = []
  for (const t of tracks) {
    if ((t.url ?? t.lowUrl) == null) continue
    if (isTrackOffline(work.id, t.key)) continue
    if (tasks.some((x) => x.workId === work.id && x.key === t.key)) continue
    pending.push(t)
  }
  if (pending.length === 0) return 0
  makeDir(work.id)

  const b = batches.get(work.id) ?? { title: work.title, total: 0, done: 0 }
  b.total += pending.length
  batches.set(work.id, b)

  for (const t of pending) {
    const name = fileNameFor(t)
    const rel = String(work.id) + "/" + name
    tasks.push({
      id: `${work.id}:${t.key}`,
      workId: work.id,
      key: t.key,
      title: t.title,
      duration: t.duration ?? 0,
      url: (t.url ?? t.lowUrl) as string,
      dest: ROOT + "/" + rel,
      rel,
      state: "queued",
      ratio: 0,
      work,
      cancel: () => {},
    })
  }
  persistQueue()
  emit()
  pump()
  return pending.length
}

export function enqueueTrack(work: Work, track: TrackNode): number {
  return enqueueTracks(work, [track])
}

export function cancelTrack(workId: number, key: string) {
  const t = tasks.find((x) => x.workId === workId && x.key === key)
  if (t == null) return
  t.cancel()
  tasks = tasks.filter((x) => x !== t)
  const b = batches.get(workId)
  if (b != null) {
    // 取消的是“不再做”，不是“做完了”：总数减一，done 不动
    b.total = Math.max(b.done, b.total - 1)
    if (b.done >= b.total) batches.delete(workId)
  }
  persistQueue()
  emit()
  pump()
}

export function cancelWork(workId: number) {
  const hit = tasks.filter((x) => x.workId === workId)
  if (hit.length === 0) return
  for (const t of hit) t.cancel()
  tasks = tasks.filter((x) => x.workId !== workId)
  batches.delete(workId)
  persistQueue()
  emit()
  pump()
}

export function taskOf(workId: number, key: string): { state: "queued" | "running"; ratio: number } | null {
  const t = tasks.find((x) => x.workId === workId && x.key === key)
  return t == null ? null : { state: t.state, ratio: t.ratio }
}

export function workProgress(workId: number): WorkProgress | null {
  const b = batches.get(workId)
  if (b == null) return null
  return progressOf(workId, b)
}

/** 批次的进度快照。单轨下载时 done 永远是 0，所以要把正在下的那一轨的 ratio 也算进去，
 *  否则存储页会一路停在 0%，直到整轨下完才跳一下。 */
function progressOf(workId: number, b: { title: string; total: number; done: number }): WorkProgress {
  const mine = tasks.filter((t) => t.workId === workId)
  const running = mine.reduce((n, t) => (t.state === "running" ? n + 1 : n), 0)
  const queued = mine.reduce((n, t) => (t.state === "queued" ? n + 1 : n), 0)
  const live = mine.reduce((n, t) => n + (t.state === "running" ? t.ratio : 0), 0)
  const total = Math.max(b.total, b.done + mine.length)
  return {
    workId,
    title: b.title,
    total,
    done: b.done,
    running,
    queued,
    ratio: total > 0 ? Math.min(1, (b.done + live) / total) : 0,
  }
}

export function activeJobs(): WorkProgress[] {
  const out: WorkProgress[] = []
  for (const [workId, b] of batches) out.push(progressOf(workId, b))
  return out
}

export function lastDownloadError(): { workId: number; message: string } | null {
  return lastError
}

export function removeTrack(workId: number, key: string) {
  const w = index.find((x) => x.id === workId)
  if (w == null) return
  const t = w.tracks.find((x) => x.key === key)
  if (t == null) return
  try {
    FileManager.removeSync(ROOT + "/" + t.file)
  } catch {}
  w.tracks = w.tracks.filter((x) => x.key !== key)
  w.bytes = w.tracks.reduce((n, x) => n + x.bytes, 0)
  if (w.tracks.length === 0) index = index.filter((x) => x.id !== workId)
  persist()
  emit()
}

export function removeOffline(workId: number) {
  cancelWork(workId)
  index = index.filter((w) => w.id !== workId)
  persist()
  try {
    FileManager.removeSync(ROOT + "/" + workId)
  } catch {}
  emit()
}

export function removeAllOffline() {
  for (const t of tasks) t.cancel()
  tasks = []
  batches = new Map()
  index = []
  persist()
  persistQueue()
  try {
    FileManager.removeSync(ROOT)
  } catch {}
  emit()
}

/* —— 启动时把上次没下完的队列接回来 —— */

/**
 * 队列以前只活在内存里，进程一被杀就没了。现在写进 Storage，启动时全部当成 queued 重入队，
 * 已落盘的那几轨直接进索引（防止「下完了但索引还没写」那个窗口期重复下载）。
 */
function restoreQueue() {
  let rows: SavedTask[] = []
  try {
    const v = Storage.get<SavedTask[]>(QUEUE_KEY)
    if (Array.isArray(v)) rows = v
  } catch {}
  if (rows.length === 0) return
  let added = 0
  for (const r of rows) {
    if (r == null || typeof r.workId !== "number" || typeof r.key !== "string") continue
    if (r.work == null || typeof r.url !== "string" || r.url.length === 0) continue
    if (typeof r.rel !== "string" || r.rel.length === 0) continue
    const id = `${r.workId}:${r.key}`
    if (tasks.some((t) => t.id === id)) continue
    if (isTrackOffline(r.workId, r.key)) continue
    const work = fixWorkHosts(r.work)
    const dest = ROOT + "/" + r.rel
    const done = fileSize(dest)
    if (done > 0) {
      upsertTrack(work, { key: r.key, title: r.title, duration: r.duration ?? 0, rel: r.rel }, done)
      continue
    }
    tasks.push({
      id,
      workId: r.workId,
      key: r.key,
      title: r.title ?? "",
      duration: r.duration ?? 0,
      url: r.url,
      dest,
      rel: r.rel,
      state: "queued",
      ratio: 0,
      work,
      cancel: () => {},
    })
    const b = batches.get(r.workId) ?? { title: work.title, total: 0, done: 0 }
    b.total += 1
    batches.set(r.workId, b)
    added += 1
  }
  persistQueue()
  if (added > 0) {
    emit()
    // 别和首页那几个请求抢带宽
    setTimeout(() => pump(), 1500)
  }
}

restoreQueue()
