import type { Work } from "./api"
import { assetUrl, fetchCloudFavorites, fixWorkHosts, isLoggedIn, onHostChange, onWorksLoaded, pushCloudFavorite } from "./api"
import { readDataFile, writeDataFile, joinDocPath } from "./filestore"

export interface HistoryItem {
  work: Work
  trackTitle: string
  /** 上次播到的曲目，用于点击时直接续播 */
  trackKey?: string
  index?: number
  duration?: number
  at: number
}

export interface ListenRecord {
  key: string
  workId: number
  workTitle: string
  circle: string
  tags: string[]
  vas: string[]
  trackTitle: string
  cover: string
  seconds: number
  plays: number
  lastAt: number
}

export type LikeKind = "tag" | "cv" | "circle"

/** 收藏的标签 / CV / 社团。作品收藏单独在 favorites 里。 */
export interface LikedItem {
  kind: LikeKind
  value: string
  at: number
}

interface LibraryData {
  favorites: Work[]
  liked: LikedItem[]
  history: HistoryItem[]
  tracks: ListenRecord[]
  hours: number[]
  totalSeconds: number
  progress: Record<string, number>
  /** —— 同步辅助 —— 每一项的发生时间（毫秒），以及删除墓碑。没有它们多端合并就分不清谁新。 */
  favAt: Record<string, number>
  favDel: Record<string, number>
  /** 待同步到 asmr.one 云端收藏夹的取消收藏队列（云端确认删除后立刻清除，不会永久压制网页端重新收藏）。 */
  cloudFavDel: Record<string, number>
  likedDel: Record<string, number>
  historyDel: Record<string, number>
  progressAt: Record<string, number>
  progressDel: Record<string, number>
}

function emptyData(): LibraryData {
  return {
    favorites: [],
    liked: [],
    history: [],
    tracks: [],
    hours: new Array(24).fill(0),
    totalSeconds: 0,
    progress: {},
    favAt: {},
    favDel: {},
    cloudFavDel: {},
    likedDel: {},
    historyDel: {},
    progressAt: {},
    progressDel: {},
  }
}

/** 只留正数的时间戳表。 */
function stampMap(v: any): Record<string, number> {
  const out: Record<string, number> = {}
  if (v != null && typeof v === "object") {
    for (const k of Object.keys(v)) {
      const n = Number(v[k])
      if (Number.isFinite(n) && n > 0) out[k] = n
    }
  }
  return out
}

/** 墓碑只留 90 天，不然越积越胖。 */
function pruneDel(del: Record<string, number>, now: number): Record<string, number> {
  const out: Record<string, number> = {}
  const cut = now - 90 * 86400000
  for (const k of Object.keys(del)) {
    if ((del[k] ?? 0) >= cut) out[k] = del[k]
  }
  return out
}

/** 两张墓碑表合起来：同 key 取晚的。 */
function mergeDel(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...a }
  for (const k of Object.keys(b)) out[k] = Math.max(out[k] ?? 0, b[k])
  return out
}

/** 一份可以同步的库快照（纯 JSON）。 */
export interface LibrarySync {
  favorites: { w: Work; at: number }[]
  favDel: Record<string, number>
  liked: LikedItem[]
  likedDel: Record<string, number>
  history: HistoryItem[]
  historyDel: Record<string, number>
  tracks: ListenRecord[]
  hours: number[]
  totalSeconds: number
  progress: Record<string, number>
  progressAt: Record<string, number>
  progressDel: Record<string, number>
}

const FILE = joinDocPath("asmr-library.json")
/** 文件写不进去（Mac 脚本没开文件权限）时的兜底键。 */
const FALLBACK_KEY = "asmr.library.fallback"
/** 浏览作品缓存单独落盘，避免播放中每 5 秒保存进度时跟着序列化几百 KB。 */
const WORKS_FILE = joinDocPath("asmr-works-cache.json")
const WORKS_FALLBACK_KEY = "asmr.works.fallback"
const MAX_CACHED_WORKS = 500
const MAX_PROGRESS_KEYS = 500
const MAX_TRACK_RECORDS = 1000
const DAY_MS = 86400000

class Library {
  data: LibraryData = emptyData()
  private worksCache: Work[] = []
  private listeners = new Set<() => void>()
  private pending = 0
  private worksTimer: any = null
  private worksDirty = false
  private cloudSyncInflight: Promise<boolean> | null = null

  constructor() {
    this.load()
  }

  private load() {
    const asWork = (w: any): Work => fixWorkHosts(w as Work)
    try {
      const rawWorks = readDataFile(WORKS_FILE, WORKS_FALLBACK_KEY)
      if (rawWorks != null) {
        const parsedWorks = JSON.parse(rawWorks)
        if (Array.isArray(parsedWorks)) {
          this.worksCache = parsedWorks.slice(-MAX_CACHED_WORKS).map(asWork)
        }
      }
    } catch {
      this.worksCache = []
    }
    try {
      const raw = readDataFile(FILE, FALLBACK_KEY)
      if (raw == null) return
      const parsed = JSON.parse(raw)
      const now = Date.now()
      const base = emptyData()
      const favDel = pruneDel(stampMap(parsed.favDel), now)
      // 兼容老版本：如果还没迁出 cloudFavDel，仅保留 24 小时内的取消收藏待同步到云端
      const cloudFavDel: Record<string, number> =
        parsed.cloudFavDel != null && typeof parsed.cloudFavDel === "object"
          ? stampMap(parsed.cloudFavDel)
          : (() => {
              const out: Record<string, number> = {}
              for (const k of Object.keys(favDel)) {
                if (now - favDel[k] < DAY_MS) out[k] = favDel[k]
              }
              return out
            })()
      this.data = {
        favorites: Array.isArray(parsed.favorites)
          ? parsed.favorites.filter((w: any) => w != null && typeof w.id === "number").map(asWork)
          : base.favorites,
        liked: Array.isArray(parsed.liked)
          ? parsed.liked.filter(
              (it: any) =>
                it != null &&
                typeof it.value === "string" &&
                (it.kind === "tag" || it.kind === "cv" || it.kind === "circle")
            )
          : base.liked,
        history: Array.isArray(parsed.history)
          ? parsed.history
              .filter((h: any) => h != null && h.work != null && typeof h.work.id === "number")
              .map((h: any) => ({ ...h, work: asWork(h.work) }))
          : base.history,
        tracks: Array.isArray(parsed.tracks)
          ? parsed.tracks
              .filter((r: any) => r != null && typeof r.key === "string")
              .map((r: any) => (typeof r.cover === "string" ? { ...r, cover: assetUrl(r.cover) } : r))
          : base.tracks,
        hours:
          Array.isArray(parsed.hours) && parsed.hours.length === 24 ? parsed.hours.map((n: any) => Number(n) || 0) : base.hours,
        totalSeconds: Number(parsed.totalSeconds ?? 0) || 0,
        progress: parsed.progress != null && typeof parsed.progress === "object" ? parsed.progress : {},
        favAt: stampMap(parsed.favAt),
        favDel,
        cloudFavDel,
        likedDel: pruneDel(stampMap(parsed.likedDel), now),
        historyDel: pruneDel(stampMap(parsed.historyDel), now),
        progressAt: stampMap(parsed.progressAt),
        progressDel: pruneDel(stampMap(parsed.progressDel), now),
      }
      this.pruneProgress()
      this.pruneTracks()
      // 兼容老版本：把原来混在 asmr-library.json 里的 works 迁移到独立缓存文件
      if (this.worksCache.length === 0 && Array.isArray(parsed.works) && parsed.works.length > 0) {
        this.worksCache = parsed.works.slice(-MAX_CACHED_WORKS).map(asWork)
        this.writeWorksNow()
      }
    } catch {
      this.data = emptyData()
    }
  }

  private saveTimer: any = null
  private dirty = false

  private writeNow() {
    try {
      writeDataFile(FILE, FALLBACK_KEY, JSON.stringify(this.data))
    } catch {}
    this.dirty = false
  }

  private writeWorksNow() {
    try {
      writeDataFile(WORKS_FILE, WORKS_FALLBACK_KEY, JSON.stringify(this.worksCache))
    } catch {}
    this.worksDirty = false
  }

  private saveWorks() {
    this.worksDirty = true
    if (this.worksTimer != null) return
    this.worksTimer = setTimeout(() => {
      this.worksTimer = null
      if (!this.worksDirty) return
      this.writeWorksNow()
    }, 3000)
  }

  /** notify=true 立即落盘并通知；后台计数（播放中每几秒一次）合并成最多 2 秒写一次。 */
  private save(notify = true) {
    if (notify) {
      this.writeNow()
      for (const fn of this.listeners) fn()
      return
    }
    this.dirty = true
    if (this.saveTimer != null) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      if (!this.dirty) return
      this.writeNow()
    }, 2000)
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  get favorites(): Work[] {
    return this.data.favorites
  }

  get history(): HistoryItem[] {
    return this.data.history
  }

  /* ---- 标签 / CV 收藏 ---- */

  get liked(): LikedItem[] {
    return this.data.liked
  }

  likedOf(kind: LikeKind): LikedItem[] {
    return this.data.liked.filter((it) => it.kind === kind)
  }

  isLiked(kind: LikeKind, value: string): boolean {
    return this.data.liked.some((it) => it.kind === kind && it.value === value)
  }

  /** 返回切换后的状态：true 表示现在已收藏。 */
  toggleLike(kind: LikeKind, value: string): boolean {
    const key = kind + "\u0001" + value
    const has = this.isLiked(kind, value)
    if (has) {
      this.data.liked = this.data.liked.filter((it) => !(it.kind === kind && it.value === value))
      this.data.likedDel[key] = Date.now()
      this.save()
      return false
    }
    this.data.liked = [{ kind, value, at: Date.now() }, ...this.data.liked]
    delete this.data.likedDel[key]
    this.save()
    return true
  }

  clearLiked(kind?: LikeKind) {
    const now = Date.now()
    for (const it of this.data.liked) {
      if (kind == null || it.kind === kind) this.data.likedDel[it.kind + "\u0001" + it.value] = now
    }
    this.data.liked = kind == null ? [] : this.data.liked.filter((it) => it.kind !== kind)
    this.save()
  }

  get tracks(): ListenRecord[] {
    return this.data.tracks
  }

  get hours(): number[] {
    return this.data.hours
  }

  get totalSeconds(): number {
    return this.data.totalSeconds
  }

  /** 浏览过的作品缓存（独立落盘，供统计页反查）。 */
  get cachedWorks(): Work[] {
    return this.worksCache
  }

  cacheWorks(list: Work[]) {
    if (list.length === 0) return
    const map = new Map<number, Work>()
    for (const w of this.worksCache) map.set(w.id, w)
    let added = 0
    for (const w of list) {
      const old = map.get(w.id)
      if (old != null) {
        // 再看一眼就挪到队尾，淘汰时轮不到它
        map.delete(w.id)
        map.set(w.id, old)
        continue
      }
      map.set(w.id, w)
      added += 1
    }
    if (added === 0) return
    this.worksCache = Array.from(map.values()).slice(-MAX_CACHED_WORKS)
    this.saveWorks()
  }

  /** 上次听到哪里（秒）。 */
  trackProgress(key: string): number {
    const t = this.data.progress[key]
    return typeof t === "number" && isFinite(t) ? t : 0
  }

  private pruneProgress() {
    const keys = Object.keys(this.data.progress)
    if (keys.length <= MAX_PROGRESS_KEYS + 100) return
    keys.sort((a, b) => (this.data.progressAt[b] ?? 0) - (this.data.progressAt[a] ?? 0))
    for (const k of keys.slice(MAX_PROGRESS_KEYS)) {
      delete this.data.progress[k]
      delete this.data.progressAt[k]
    }
  }

  private pruneTracks() {
    if (this.data.tracks.length <= MAX_TRACK_RECORDS + 200) return
    this.data.tracks.sort(
      (a, b) => (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0) || (Number(b.plays) || 0) - (Number(a.plays) || 0)
    )
    this.data.tracks = this.data.tracks.slice(0, MAX_TRACK_RECORDS)
  }

  setTrackProgress(key: string, seconds: number) {
    const old = this.data.progress[key] ?? -1
    if (Math.abs(old - seconds) < 2) return
    this.data.progress[key] = Math.max(0, seconds)
    this.data.progressAt[key] = Date.now()
    delete this.data.progressDel[key]
    this.pruneProgress()
    this.save(false)
  }

  clearTrackProgress(key: string) {
    if (this.data.progress[key] == null) return
    delete this.data.progress[key]
    delete this.data.progressAt[key]
    this.data.progressDel[key] = Date.now()
    this.save(false)
  }

  get rawSize(): number {
    const sizeOf = (file: string, fallbackKey: string): number => {
      try {
        if (FileManager.existsSync(file)) return FileManager.statSync(file).size
      } catch {}
      try {
        const s = readDataFile(file, fallbackKey)
        if (s == null) return 0
        try {
          const enc = (globalThis as any).TextEncoder
          if (typeof enc === "function") return new enc().encode(s).length
        } catch {}
        return s.length * 2
      } catch {
        return 0
      }
    }
    return sizeOf(FILE, FALLBACK_KEY) + sizeOf(WORKS_FILE, WORKS_FALLBACK_KEY)
  }

  isFavorite(id: number): boolean {
    return this.data.favorites.some((w) => w.id === id)
  }

  toggleFavorite(work: Work): boolean {
    const idKey = String(work.id)
    if (this.isFavorite(work.id)) {
      this.data.favorites = this.data.favorites.filter((w) => w.id !== work.id)
      delete this.data.favAt[idKey]
      const now = Date.now()
      this.data.favDel[idKey] = now
      this.data.cloudFavDel[idKey] = now
      this.save()
      pushCloudFavorite([work.id], false).then((ok) => {
        if (!ok) return
        if (this.data.cloudFavDel[idKey] != null) {
          delete this.data.cloudFavDel[idKey]
          this.save(false)
        }
      })
      return false
    }
    this.data.favorites = [work, ...this.data.favorites]
    this.data.favAt[idKey] = Date.now()
    delete this.data.favDel[idKey]
    delete this.data.cloudFavDel[idKey]
    this.save()
    pushCloudFavorite([work.id], true)
    return true
  }

  /** 和服务端收藏夹双向对齐：云端有的收进来（尊重待同步的本地取消收藏），本地有云端没的推上去。 */
  async syncCloud(): Promise<boolean> {
    if (!isLoggedIn()) return false
    if (this.cloudSyncInflight != null) return this.cloudSyncInflight
    const job = (async () => {
      try {
        const remote = await fetchCloudFavorites()
        const remoteIds = new Set(remote.map((w) => w.id))
        const local = this.data.favorites
        const localIds = new Set(local.map((w) => w.id))
        const now = Date.now()

        const merged = [...local]
        const toRemoveRemote: number[] = []
        for (const w of remote) {
          if (localIds.has(w.id)) continue
          const idKey = String(w.id)
          if ((this.data.cloudFavDel[idKey] ?? 0) > 0) {
            // 本地有尚未确认同步到云端的取消收藏，先补删云端
            toRemoveRemote.push(w.id)
            continue
          }
          merged.push(w)
          if (this.data.favAt[idKey] == null) this.data.favAt[idKey] = now
        }
        this.data.favorites = merged
        this.save()

        const toPush = local.filter((w) => !remoteIds.has(w.id)).map((w) => w.id)
        if (toPush.length > 0) await pushCloudFavorite(toPush, true)
        if (toRemoveRemote.length > 0) {
          const ok = await pushCloudFavorite(toRemoveRemote, false)
          if (ok) {
            for (const id of toRemoveRemote) delete this.data.cloudFavDel[String(id)]
            this.save(false)
          }
        } else {
          // 云端本来就没有这些已删项，清掉对应的待删除标记，防止以后网页端重新收藏被误删
          let cleaned = false
          for (const k of Object.keys(this.data.cloudFavDel)) {
            if (!remoteIds.has(Number(k))) {
              delete this.data.cloudFavDel[k]
              cleaned = true
            }
          }
          if (cleaned) this.save(false)
        }
        return true
      } catch {
        return false
      }
    })()
    this.cloudSyncInflight = job
    try {
      return await job
    } finally {
      this.cloudSyncInflight = null
    }
  }

  pushHistory(work: Work, track: { title: string; key: string; duration?: number }, index: number) {
    this.data.history = [
      {
        work,
        trackTitle: track.title,
        trackKey: track.key,
        index,
        duration: track.duration ?? 0,
        at: Date.now(),
      },
      ...this.data.history.filter((h) => h.work.id !== work.id),
    ].slice(0, 80)
    delete this.data.historyDel[String(work.id)]
    this.save()
  }

  removeHistory(workId: number) {
    this.data.history = this.data.history.filter((h) => h.work.id !== workId)
    this.data.historyDel[String(workId)] = Date.now()
    this.save()
  }

  clearHistory() {
    const now = Date.now()
    for (const h of this.data.history) this.data.historyDel[String(h.work.id)] = now
    this.data.history = []
    this.save()
  }

  clearFavorites() {
    const now = Date.now()
    for (const w of this.data.favorites) {
      const k = String(w.id)
      this.data.favDel[k] = now
      this.data.cloudFavDel[k] = now
    }
    this.data.favorites = []
    this.data.favAt = {}
    this.save()
  }

  clearStats() {
    this.data.tracks = []
    this.data.hours = new Array(24).fill(0)
    this.data.totalSeconds = 0
    this.save()
  }

  /** 累加实际收听秒数。player 每秒调用，靠 pending 减少写盘次数。 */
  addListen(work: Work, trackTitle: string, trackKey: string, seconds: number) {
    if (seconds <= 0) return
    const hour = new Date().getHours()

    this.data.totalSeconds += seconds
    this.data.hours[hour] = (this.data.hours[hour] ?? 0) + seconds

    const found = this.data.tracks.find((t) => t.key === trackKey)
    if (found != null) {
      found.seconds += seconds
      found.lastAt = Date.now()
    } else {
      this.data.tracks = [
        {
          key: trackKey,
          workId: work.id,
          workTitle: work.title,
          circle: work.circle,
          tags: work.tags.slice(0, 12),
          vas: work.vas,
          trackTitle,
          cover: work.thumb,
          seconds,
          plays: 1,
          lastAt: Date.now(),
        },
        ...this.data.tracks,
      ]
      this.pruneTracks()
    }

    this.pending += 1
    if (this.pending >= 12) {
      this.pending = 0
      this.save(false)
    }
  }

  /** 一首曲目开始播放时记一次播放次数。 */
  countPlay(trackKey: string) {
    const found = this.data.tracks.find((t) => t.key === trackKey)
    if (found != null) {
      found.plays += 1
      found.lastAt = Date.now()
      this.save(false)
    }
  }

  flush() {
    this.pending = 0
    if (this.saveTimer != null) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    this.writeNow()
    if (this.worksTimer != null) {
      clearTimeout(this.worksTimer)
      this.worksTimer = null
    }
    if (this.worksDirty) this.writeWorksNow()
  }

  /** 网关换线了：把内存里所有封面地址改指当前 host，界面才会好。 */
  rehost() {
    const d = this.data
    d.favorites = d.favorites.filter((w) => w != null && typeof w.id === "number").map(fixWorkHosts)
    this.worksCache = this.worksCache.filter((w) => w != null && typeof w.id === "number").map(fixWorkHosts)
    d.history = d.history
      .filter((h) => h != null && h.work != null && typeof h.work.id === "number")
      .map((h) => ({ ...h, work: fixWorkHosts(h.work) }))
    d.tracks = d.tracks
      .filter((r) => r != null && typeof r.key === "string")
      .map((r) => ({ ...r, cover: assetUrl(r.cover) }))
    this.saveWorks()
    this.save(true)
  }

  /** 导出当前库数据给同步用。 */
  exportSync(): LibrarySync {
    const d = this.data
    return {
      favorites: d.favorites.map((w) => ({ w, at: d.favAt[String(w.id)] ?? 0 })),
      favDel: { ...d.favDel },
      liked: d.liked.map((it) => ({ ...it })),
      likedDel: { ...d.likedDel },
      history: d.history.map((h) => ({ ...h })),
      historyDel: { ...d.historyDel },
      tracks: d.tracks.map((t) => ({ ...t })),
      hours: d.hours.slice(),
      totalSeconds: d.totalSeconds,
      progress: { ...d.progress },
      progressAt: { ...d.progressAt },
      progressDel: { ...d.progressDel },
    }
  }

  /**
   * 把远端快照并进本地。规则：同一项谁的时间新听谁的；删过的记墓碑（90 天内一直压着）。
   * 收听统计没法真的相加（同一段会被两端重复算），所以取「不倒退」的较大值。
   */
  mergeSync(raw: any): void {
    if (raw == null || typeof raw !== "object") return
    const o = raw as Partial<LibrarySync>
    const now = Date.now()
    const d = this.data

    /* —— 收藏作品 —— */
    const favDel = mergeDel(d.favDel, stampMap(o.favDel))
    const favMap = new Map<string, { w: Work; at: number }>()
    for (const w of d.favorites) favMap.set(String(w.id), { w, at: d.favAt[String(w.id)] ?? 0 })
    for (const it of Array.isArray(o.favorites) ? o.favorites : []) {
      if (it == null || (it as any).w == null) continue
      const w = fixWorkHosts((it as any).w as Work)
      const id = String(w.id)
      const at = Number((it as any).at) || 0
      const cur = favMap.get(id)
      if (cur == null || at > cur.at) favMap.set(id, { w, at })
    }
    const favOut: Work[] = []
    const favAt: Record<string, number> = {}
    for (const [id, it] of favMap) {
      if ((favDel[id] ?? 0) > it.at) continue
      favOut.push(it.w)
      favAt[id] = it.at
    }
    favOut.sort((a, b) => (favAt[String(b.id)] ?? 0) - (favAt[String(a.id)] ?? 0))
    d.favorites = favOut
    d.favAt = favAt
    d.favDel = pruneDel(favDel, now)

    /* —— 标签 / CV / 社团收藏 —— */
    const likedDel = mergeDel(d.likedDel, stampMap(o.likedDel))
    const likedMap = new Map<string, LikedItem>()
    for (const it of d.liked) likedMap.set(it.kind + "\u0001" + it.value, it)
    for (const it of Array.isArray(o.liked) ? o.liked : []) {
      if (it == null || typeof it.value !== "string") continue
      if (it.kind !== "tag" && it.kind !== "cv" && it.kind !== "circle") continue
      const key = it.kind + "\u0001" + it.value
      const cur = likedMap.get(key)
      const at = Number(it.at) || 0
      if (cur == null || at > (Number(cur.at) || 0)) likedMap.set(key, { kind: it.kind, value: it.value, at })
    }
    const likedOut: LikedItem[] = []
    for (const [key, it] of likedMap) {
      if ((likedDel[key] ?? 0) > (Number(it.at) || 0)) continue
      likedOut.push(it)
    }
    likedOut.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
    d.liked = likedOut
    d.likedDel = pruneDel(likedDel, now)

    /* —— 最近播放 —— */
    const historyDel = mergeDel(d.historyDel, stampMap(o.historyDel))
    const hisMap = new Map<string, HistoryItem>()
    for (const h of d.history) hisMap.set(String(h.work.id), h)
    for (const h of Array.isArray(o.history) ? o.history : []) {
      if (h == null || (h as any).work == null) continue
      const item: HistoryItem = { ...(h as HistoryItem), work: fixWorkHosts((h as any).work as Work) }
      const id = String(item.work.id)
      const cur = hisMap.get(id)
      if (cur == null || (Number(item.at) || 0) > (Number(cur.at) || 0)) hisMap.set(id, item)
    }
    const hisOut: HistoryItem[] = []
    for (const [id, h] of hisMap) {
      if ((historyDel[id] ?? 0) > (Number(h.at) || 0)) continue
      hisOut.push(h)
    }
    hisOut.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
    d.history = hisOut.slice(0, 80)
    d.historyDel = pruneDel(historyDel, now)

    /* —— 收听记录 —— */
    const trMap = new Map<string, ListenRecord>()
    for (const t of d.tracks) trMap.set(t.key, { ...t })
    for (const r of Array.isArray(o.tracks) ? o.tracks : []) {
      if (r == null || typeof r.key !== "string") continue
      const cur = trMap.get(r.key)
      if (cur == null) {
        trMap.set(r.key, { ...(r as ListenRecord), cover: assetUrl(r.cover) })
        continue
      }
      const newer = (Number(r.lastAt) || 0) > (Number(cur.lastAt) || 0) ? r : cur
      trMap.set(r.key, {
        ...cur,
        workTitle: newer.workTitle ?? cur.workTitle,
        trackTitle: newer.trackTitle ?? cur.trackTitle,
        circle: newer.circle ?? cur.circle,
        tags: newer.tags ?? cur.tags,
        vas: newer.vas ?? cur.vas,
        cover: assetUrl(newer.cover ?? cur.cover),
        seconds: Math.max(Number(cur.seconds) || 0, Number(r.seconds) || 0),
        plays: Math.max(Number(cur.plays) || 0, Number(r.plays) || 0),
        lastAt: Math.max(Number(cur.lastAt) || 0, Number(r.lastAt) || 0),
      })
    }
    d.tracks = Array.from(trMap.values()).sort((a, b) => (Number(b.lastAt) || 0) - (Number(a.lastAt) || 0))

    const rh = Array.isArray(o.hours) ? o.hours : []
    for (let i = 0; i < 24; i++) {
      const n = Number(rh[i]) || 0
      if (n > (d.hours[i] ?? 0)) d.hours[i] = n
    }
    d.totalSeconds = Math.max(Number(d.totalSeconds) || 0, Number(o.totalSeconds) || 0)

    /* —— 播放进度 —— */
    const pDel = mergeDel(d.progressDel, stampMap(o.progressDel))
    const rProg = o.progress != null && typeof o.progress === "object" ? (o.progress as Record<string, number>) : {}
    const rAt = stampMap(o.progressAt)
    for (const k of Object.keys(rProg)) {
      const rv = Number(rProg[k])
      if (!Number.isFinite(rv) || rv < 0) continue
      const ra = rAt[k] ?? 0
      const la = d.progressAt[k] ?? 0
      if (d.progress[k] == null || ra > la) {
        d.progress[k] = rv
        d.progressAt[k] = ra
      }
    }
    for (const k of Object.keys(d.progress)) {
      if ((pDel[k] ?? 0) > (d.progressAt[k] ?? 0)) {
        delete d.progress[k]
        delete d.progressAt[k]
      }
    }
    d.progressDel = pruneDel(pDel, now)

    this.save(true)
  }
}

export const library = new Library()

onWorksLoaded((list) => library.cacheWorks(list))

onHostChange(() => library.rehost())
