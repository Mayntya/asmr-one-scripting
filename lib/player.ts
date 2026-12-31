import type { TrackNode, Work } from "./api"
import { assetUrl, fetchText, fixWorkHosts, getTracks, onHostChange, pickSubtitle } from "./api"
import type { LrcCue } from "./lrc"
import { parseSubtitle } from "./lrc"
import { library } from "./store"
import { loadSession, saveSession } from "./session"
import { offlinePath } from "./downloads"
import { markSetting } from "./syncstamp"


export type RepeatMode = "all" | "one" | "none" | "shuffle"
export type Quality = "auto" | "low"

export interface PlayerState {
  work: Work | null
  tracks: TrackNode[]
  index: number
  playing: boolean
  loading: boolean
  error: string | null
  time: number
  duration: number
  subtitleOn: boolean
  subtitleLoading: boolean
  lrc: LrcCue[]
  /** 播放速度，1 = 原速。 */
  rate: number
  repeat: RepeatMode
  quality: Quality
  /** 睡眠定时到点的绝对时间（毫秒）。 */
  sleepEndsAt: number | null
  /** 选择的睡眠分钟数（用于弹窗勾选回显）。 */
  sleepMinutes: number | null
  /** 播完当前这一轨就停。 */
  sleepEndOfTrack: boolean
}

const RATE_KEY = "asmr.play.rate"
const REPEAT_KEY = "asmr.play.repeat"
const QUALITY_KEY = "asmr.play.quality"

function savedValue<T>(key: string): T | null {
  try {
    return Storage.get<T>(key) ?? null
  } catch {
    return null
  }
}

const SAVED_RATE = (() => {
  const v = savedValue<number>(RATE_KEY)
  return typeof v === "number" && v >= 0.5 && v <= 2 ? v : 1
})()
const SAVED_REPEAT: RepeatMode = (() => {
  const v = savedValue<RepeatMode>(REPEAT_KEY)
  return v === "all" || v === "one" || v === "none" || v === "shuffle" ? v : "all"
})()
const SAVED_QUALITY: Quality = savedValue<Quality>(QUALITY_KEY) === "low" ? "low" : "auto"

class PlayerController {
  private ap = new AVPlayer()
  private listeners = new Set<() => void>()
  private timeListeners = new Set<() => void>()
  private sessionReady = false
  private remoteReady = false
  private lastTickAt = 0
  private pendingSeek: number | null = null
  private lastSavedAt = 0
  private lastSleepMin = -1
  private lastNowPlaying = ""
  private artwork: UIImage | null = null
  private artworkKey = ""
  private loaded = false
  private treeCache = new Map<number, TrackNode[]>()
  private lrcCache = new Map<string, LrcCue[]>()
  private shuffleHistory: number[] = []
  /** load() 的序号：await 回来之后旧的那次直接作废。 */
  private loadSeq = 0
  private fading = false
  /** 上一次真正开始播的轨，用来识别“同一轨重头再来”。 */
  private lastStartedKey = ""
  private lastStartedAt = 0

  state: PlayerState = {
    work: null,
    tracks: [],
    index: 0,
    playing: false,
    loading: false,
    error: null,
    time: 0,
    duration: 0,
    subtitleOn: false,
    subtitleLoading: false,
    lrc: [],
    rate: SAVED_RATE,
    repeat: SAVED_REPEAT,
    quality: SAVED_QUALITY,
    sleepEndsAt: null,
    sleepMinutes: null,
    sleepEndOfTrack: false,
  }

  constructor() {
    this.ap.volume = 1
    try {
      this.ap.defaultRate = this.state.rate
    } catch {}
    this.ap.onReadyToPlay = () => {
      this.state.loading = false
      this.state.duration = this.ap.duration || this.state.duration
      const track = this.current
      // 循环把同一轨又放一遍不算新的一次播放，否则“播放次数榜”会被刷成假的
      const replay =
        track != null &&
        track.key === this.lastStartedKey &&
        Date.now() - this.lastStartedAt < ((this.state.duration || 0) + 20) * 1000
      if (track != null && this.state.work != null && !replay) {
        library.pushHistory(this.state.work, track, this.state.index)
        library.countPlay(track.key)
      }
      if (track != null) {
        this.lastStartedKey = track.key
        this.lastStartedAt = Date.now()
      }
      if (this.pendingSeek != null) {
        const at = this.pendingSeek
        this.pendingSeek = null
        this.ap.currentTime = at
        this.state.time = at
      }
      this.lastTickAt = Date.now()
      this.syncBackground()
      this.syncNowPlaying(true)
      this.persist()
      this.emit()
    }
    this.ap.onTimeControlStatusChanged = () => {
      this.state.playing = this.ap.timeControlStatus === 2
      this.syncBackground()
      this.syncNowPlaying(true)
      this.persist()
      this.emit()
    }
    this.ap.onEnded = () => {
      if (this.state.work != null && this.current != null) library.clearTrackProgress(this.current.key)
      if (this.state.sleepEndOfTrack) {
        this.state.sleepEndOfTrack = false
        this.state.playing = false
        this.syncBackground()
        this.syncNowPlaying(true)
        this.persist()
        this.emit()
        return
      }
      this.advance(true)
    }
    this.ap.onError = (message: string) => {
      this.state.loading = false
      this.state.playing = false
      this.state.error = message
      this.emit()
    }
    onHostChange(() => {
      if (this.state.work != null) {
        this.state.work = fixWorkHosts(this.state.work)
        this.loadArtwork(this.state.work)
      }
      if (this.state.tracks.length > 0) {
        this.state.tracks = this.state.tracks.map((t) => ({
          ...t,
          url: t.url != null ? assetUrl(t.url) : undefined,
          lowUrl: t.lowUrl != null ? assetUrl(t.lowUrl) : undefined,
        }))
      }
      this.treeCache.clear()
      this.emit()
    })
  }

  get current(): TrackNode | null {
    const t = this.state.tracks[this.state.index]
    return t ?? null
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  /** 仅订阅时间/时长/睡眠倒计时等高频变化（包含所有结构变化）。 */
  subscribeTime(fn: () => void) {
    this.timeListeners.add(fn)
    return () => {
      this.timeListeners.delete(fn)
    }
  }

  private emit() {
    for (const fn of this.listeners) fn()
    for (const fn of this.timeListeners) fn()
  }

  private emitTime() {
    for (const fn of this.timeListeners) fn()
  }

  /** 把当前会话写到盘上，下次启动接着来。 */
  private persist() {
    const work = this.state.work
    if (work == null || this.state.tracks.length === 0) return
    saveSession({
      work,
      tracks: this.state.tracks,
      index: this.state.index,
      time: this.state.time,
      subtitleOn: this.state.subtitleOn,
    })
  }

  /** 启动时恢复上一次的曲目与时间点（不自动播）。 */
  restore(): boolean {
    const s = loadSession()
    if (s == null) return false
    this.state.work = s.work
    this.state.tracks = s.tracks
    this.state.index = s.index
    this.state.time = s.time
    this.state.duration = s.tracks[s.index]?.duration ?? 0
    this.state.subtitleOn = s.subtitleOn
    this.state.playing = false
    this.state.loading = false
    this.state.error = null
    this.loaded = false
    const track = s.tracks[s.index]
    if (track != null && s.time > 3) library.setTrackProgress(track.key, s.time)
    this.applySubtitle(s.index)
    this.loadArtwork(s.work)
    this.emit()
    return true
  }

  /** 暂停就释放保活；keepAlive 只在进后台时申请。 */
  private syncBackground() {
    try {
      if (!this.state.playing) BackgroundKeeper.stopKeepAlive()
    } catch {}
  }

  /** 进后台时调用。 */
  async keepAlive() {
    if (!this.state.playing) return false
    try {
      return await BackgroundKeeper.keepAlive()
    } catch {
      return false
    }
  }

  releaseKeepAlive() {
    try {
      BackgroundKeeper.stopKeepAlive()
    } catch {}
  }

  /** 诊断日志：只在出错时落盘，不挡播放。 */
  private note(msg: string) {
    try {
      const f = FileManager.appGroupDocumentsDirectory + "/asmr-player.log"
      const prev = FileManager.existsSync(f) ? FileManager.readAsStringSync(f) : ""
      FileManager.writeAsStringSync(f, (prev + new Date().toISOString() + " " + msg + "\n").slice(-4000))
    } catch {}
  }

  private async prepareSession() {
    if (this.sessionReady) {
      this.setupRemote()
      return
    }
    // 实测（_probe_audio）：这个 SDK 的 setCategory 只要 options 非空就报 OSStatus -50，
    // 给 defaultToSpeaker 也一样。空数组能过，playback 类目本来就外放，不缺那个选项。
    let ok = true
    try {
      await SharedAudioSession.setCategory("playback", [])
    } catch (e: any) {
      ok = false
      this.note("setCategory failed: " + String(e?.message ?? e))
    }
    try {
      await SharedAudioSession.setActive(true)
    } catch (e: any) {
      ok = false
      this.note("setActive failed: " + String(e?.message ?? e))
    }
    this.sessionReady = ok
    this.setupRemote()
  }

  private setupRemote() {
    if (this.remoteReady) return
    try {
      MediaPlayer.setAvailableCommands([
        "play",
        "pause",
        "togglePausePlay",
        "nextTrack",
        "previousTrack",
        "skipForward",
        "skipBackward",
      ])
      MediaPlayer.commandHandler = (command: any, event: any) => {
        if (command === "play") {
          if (!this.state.playing) this.toggle()
        } else if (command === "pause") {
          if (this.state.playing) this.toggle()
        } else if (command === "togglePausePlay") {
          this.toggle()
        } else if (command === "nextTrack") {
          this.next()
        } else if (command === "previousTrack") {
          this.prev()
        } else if (command === "skipForward" || command === "skipBackward") {
          const step = Number(event?.interval ?? 15) || 15
          const dir = command === "skipForward" ? 1 : -1
          const target = Math.max(0, Math.min(this.state.duration || 1e9, this.state.time + dir * step))
          this.seek(target)
        }
      }
      this.remoteReady = true
    } catch (e: any) {
      this.remoteReady = false
      this.note("remote setup failed: " + String(e?.message ?? e))
    }
  }

  /** 锁屏封面，拉一次存着。 */
  private async loadArtwork(work: Work) {
    const url = assetUrl(work.cover) || assetUrl(work.thumb)
    if (url === this.artworkKey) return
    this.artworkKey = url
    this.artwork = null
    if (url.length === 0) return
    try {
      this.artwork = await UIImage.fromURL(url)
    } catch {
      this.artwork = null
    }
    this.lastNowPlaying = ""
    this.syncNowPlaying(true)
  }

  /** 锁屏 / 控制中心的播放信息。 */
  private syncNowPlaying(force = false) {
    const work = this.state.work
    const track = this.current
    try {
      if (work == null || track == null) {
        MediaPlayer.nowPlayingInfo = null
        return
      }
      const stamp = `${work.id}|${this.state.index}|${this.state.playing ? 1 : 0}|${this.state.rate}|${Math.floor(this.state.time)}|${Math.floor(
        this.state.duration
      )}`
      if (!force && stamp === this.lastNowPlaying) return
      this.lastNowPlaying = stamp
      MediaPlayer.nowPlayingInfo = {
        title: track.title || work.title,
        artist: work.circle,
        albumTitle: work.title,
        playbackRate: this.state.playing ? this.state.rate : 0,
        elapsedPlaybackTime: Math.max(0, Math.floor(this.state.time)),
        playbackDuration: Math.max(0, Math.floor(this.state.duration)),
        artwork: this.artwork ?? undefined,
      }
      MediaPlayer.playbackState = this.state.playing
        ? MediaPlayerPlaybackState.playing
        : MediaPlayerPlaybackState.paused
    } catch (e: any) {
      // 锁屏信息设置失败不影响播放
      this.note("now playing failed: " + String(e?.message ?? e))
    }
  }

  /** 界面重新出现时强制推一次，iOS 偶尔会丢掉第一次注册。 */
  refreshNowPlaying() {
    this.lastNowPlaying = ""
    this.syncNowPlaying(true)
  }

  playList(work: Work, tracks: TrackNode[], index: number, nodes?: TrackNode[]) {
    const sameWork = this.state.work != null && this.state.work.id === work.id
    this.state.work = work
    this.state.tracks = tracks
    this.state.error = null
    if (!sameWork) this.shuffleHistory = []
    if (nodes != null) this.treeCache.set(work.id, nodes)
    if (!sameWork) this.loadArtwork(work)
    this.load(index, true)
  }

  private async tree(work: Work): Promise<TrackNode[]> {
    const hit = this.treeCache.get(work.id)
    if (hit != null) return hit
    const t = await getTracks(work.id)
    this.treeCache.set(work.id, t)
    while (this.treeCache.size > 24) {
      const first = this.treeCache.keys().next().value
      if (first == null) break
      this.treeCache.delete(first)
    }
    return t
  }

  /** 字幕是每轨一份，切轨就得重取，不能拿第一轨的应付全程。 */
  private async applySubtitle(index: number) {
    const work = this.state.work
    const track = this.state.tracks[index]
    if (work == null || track == null) {
      this.state.lrc = []
      this.state.subtitleLoading = false
      this.emit()
      return
    }
    const ck = work.id + "|" + track.key
    const cached = this.lrcCache.get(ck)
    if (cached != null) {
      this.state.lrc = cached
      this.state.subtitleLoading = false
      this.emit()
      return
    }
    this.state.lrc = []
    this.state.subtitleLoading = true
    this.emit()
    let cues: LrcCue[] = []
    try {
      const nodes = await this.tree(work)
      const sub = pickSubtitle(nodes, track)
      if (sub != null && sub.url != null) cues = parseSubtitle(await fetchText(sub.url), sub.title)
    } catch {
      cues = []
    }
    if (cues.length > 0) {
      this.lrcCache.set(ck, cues)
      while (this.lrcCache.size > 80) {
        const first = this.lrcCache.keys().next().value
        if (first == null) break
        this.lrcCache.delete(first)
      }
    }
    // 等网络这阵子用户可能又切了，旧轨的结果丢掉
    if (this.state.tracks[this.state.index] !== track) return
    this.state.lrc = cues
    this.state.subtitleLoading = false
    this.emit()
    this.prefetchNextSubtitle(index)
  }

  /** 开启字幕时静默预取下一轨字幕，切轨即可瞬时显示。 */
  private async prefetchNextSubtitle(index: number) {
    if (!this.state.subtitleOn) return
    const work = this.state.work
    const nextIdx = index + 1
    const nextTrack = this.state.tracks[nextIdx]
    if (work == null || nextTrack == null) return
    const ck = work.id + "|" + nextTrack.key
    if (this.lrcCache.has(ck)) return
    try {
      const nodes = await this.tree(work)
      const sub = pickSubtitle(nodes, nextTrack)
      if (sub == null || sub.url == null) return
      const cues = parseSubtitle(await fetchText(sub.url), sub.title)
      if (cues.length > 0) {
        this.lrcCache.set(ck, cues)
        while (this.lrcCache.size > 80) {
          const first = this.lrcCache.keys().next().value
          if (first == null) break
          this.lrcCache.delete(first)
        }
      }
    } catch {}
  }

  toggleSubtitle() {
    this.state.subtitleOn = !this.state.subtitleOn
    this.emit()
  }

  /** 按当前音质设置挑一个地址，并按当前网关重写域名。 */
  private pickUrl(track: TrackNode): string | null {
    const low = track.lowUrl != null && track.lowUrl.length > 0 ? assetUrl(track.lowUrl) : null
    const full = track.url != null && track.url.length > 0 ? assetUrl(track.url) : null
    if (this.state.quality === "low") return low ?? full
    return full ?? low
  }

  private async load(index: number, autoplay: boolean, seekTo?: number, skipSaveCurrent = false) {
    const track = this.state.tracks[index]
    if (track == null) return

    // 每次切轨领一个号，await 回来的旧请求直接作废
    const seq = ++this.loadSeq

    if (!skipSaveCurrent && this.current != null && this.state.time > 5) {
      library.setTrackProgress(this.current.key, this.state.time)
    }

    this.state.index = index
    this.state.loading = true
    this.state.time = 0
    this.state.duration = track.duration || 0
    this.state.error = null
    this.lastNowPlaying = ""
    this.applySubtitle(index)

    // 断点：3 秒以内算没听，最后 5 秒算听完
    const resume = library.trackProgress(track.key)
    const total = track.duration || 0
    const fresh = resume > 3 && (total <= 0 || resume < total - 5) ? resume : null
    this.pendingSeek = seekTo ?? fresh
    if (this.pendingSeek != null) this.state.time = this.pendingSeek

    this.emit()

    await this.prepareSession()
    // 等权限 / 会话这半秒里用户可能又切走了，旧的这次整体丢掉
    if (seq !== this.loadSeq) return

    const url = this.pickUrl(track)
    const local = this.state.work != null ? offlinePath(this.state.work.id, track.key) : null
    if (url == null && local == null) {
      this.state.loading = false
      this.state.error = "该曲目没有可播放的地址"
      this.emit()
      return
    }

    const ok = this.ap.setSource(local ?? (url as string))
    if (!ok) {
      this.state.loading = false
      this.state.error = "无法加载音频"
      this.emit()
      return
    }
    this.loaded = true

    try {
      this.ap.defaultRate = this.state.rate
    } catch {}

    if (autoplay) {
      this.ap.play(this.state.rate)
      this.state.playing = true
    }
    this.syncBackground()
    this.persist()
    this.emit()
  }

  async toggle() {
    if (this.state.tracks.length === 0) return
    // 从上一会话恢复过来时还没有音源，先真正加载一次
    if (!this.loaded) {
      this.load(this.state.index, true)
      return
    }
    if (this.state.playing) {
      this.ap.pause()
      this.state.playing = false
      this.syncBackground()
      this.syncNowPlaying(true)
      this.persist()
      this.emit()
      return
    }
    if (!this.sessionReady) {
      const seq = ++this.loadSeq
      await this.prepareSession()
      if (seq !== this.loadSeq) return
    }
    this.ap.play(this.state.rate)
    this.state.playing = true
    this.syncBackground()
    this.syncNowPlaying(true)
    this.persist()
    this.emit()
  }

  /** 一轨结束后的去向。auto = 自动播完；随机模式下手动点“下一首”同样随机并记录历史。 */
  private advance(auto: boolean) {
    const n = this.state.tracks.length
    if (n === 0) return
    const mode = this.state.repeat

    if (auto && mode === "none") {
      if (n === 1 || this.state.index >= n - 1) {
        this.stopAtEnd()
        return
      }
      this.load(this.state.index + 1, true, undefined, true)
      return
    }
    if (mode === "shuffle" && n > 1) {
      let r = this.state.index
      while (r === this.state.index) r = Math.floor(Math.random() * n)
      this.shuffleHistory.push(this.state.index)
      if (this.shuffleHistory.length > 50) this.shuffleHistory.shift()
      this.load(r, true, undefined, auto)
      return
    }
    if (auto && mode === "one") {
      this.load(this.state.index, true, undefined, true)
      return
    }
    this.load((this.state.index + 1) % n, true, undefined, auto)
  }

  /** 播完最后一轨后停住，不绕回头。 */
  private stopAtEnd() {
    this.ap.pause()
    this.state.playing = false
    // 停在轨尾的话再点播放会立刻又结束，回零
    try {
      this.ap.currentTime = 0
    } catch {}
    this.state.time = 0
    if (this.current != null) library.clearTrackProgress(this.current.key)
    this.syncBackground()
    this.syncNowPlaying(true)
    this.persist()
    this.emit()
  }

  next() {
    if (this.state.tracks.length === 0) return
    this.advance(false)
  }

  prev() {
    if (this.state.tracks.length === 0) return
    // 听了 5 秒以上按“重来”，和系统音乐一致
    if (this.state.time > 5) {
      this.seek(0)
      return
    }
    if (this.state.repeat === "shuffle" && this.shuffleHistory.length > 0) {
      const prev = this.shuffleHistory.pop() as number
      if (prev >= 0 && prev < this.state.tracks.length) {
        this.load(prev, true)
        return
      }
    }
    const prev = (this.state.index - 1 + this.state.tracks.length) % this.state.tracks.length
    this.load(prev, true)
  }

  setRate(rate: number, mark = true) {
    const r = Math.max(0.5, Math.min(2, Math.round(rate * 100) / 100))
    this.state.rate = r
    try {
      this.ap.defaultRate = r
      if (this.state.playing) this.ap.play(r)
    } catch {}
    try {
      Storage.set(RATE_KEY, r)
    } catch {}
    if (mark) markSetting(RATE_KEY)
    this.syncNowPlaying(true)
    this.emit()
  }

  setRepeat(mode: RepeatMode, mark = true) {
    this.state.repeat = mode
    try {
      Storage.set(REPEAT_KEY, mode)
    } catch {}
    if (mark) markSetting(REPEAT_KEY)
    this.emit()
  }

  /** 换音质要重载当前音源，尽量留在原来的时间点。 */
  setQuality(q: Quality, mark = true) {
    if (q === this.state.quality) return
    this.state.quality = q
    try {
      Storage.set(QUALITY_KEY, q)
    } catch {}
    if (mark) markSetting(QUALITY_KEY)
    this.emit()
    if (this.loaded) this.load(this.state.index, this.state.playing, this.state.time)
  }

  /** 睡眠定时：minutes 后渐弱并暂停。 */
  sleepIn(minutes: number) {
    this.state.sleepEndOfTrack = false
    this.state.sleepMinutes = minutes
    this.state.sleepEndsAt = Date.now() + minutes * 60000
    this.lastSleepMin = minutes
    this.emit()
  }

  sleepAtEndOfTrack() {
    this.state.sleepEndsAt = null
    this.state.sleepMinutes = null
    this.state.sleepEndOfTrack = true
    this.lastSleepMin = -1
    this.ap.volume = 1
    this.fading = false
    this.emit()
  }

  cancelSleep() {
    this.state.sleepEndsAt = null
    this.state.sleepMinutes = null
    this.state.sleepEndOfTrack = false
    this.lastSleepMin = -1
    try {
      this.ap.volume = 1
    } catch {}
    this.fading = false
    this.emit()
  }

  jumpTo(index: number) {
    if (index < 0 || index >= this.state.tracks.length) return
    this.load(index, true)
  }

  seek(seconds: number) {
    this.ap.currentTime = seconds
    this.state.time = seconds
    const track = this.current
    if (track != null) library.setTrackProgress(track.key, seconds)
    this.syncNowPlaying(true)
    this.persist()
    this.emitTime()
  }

  tick() {
    if (this.state.tracks.length === 0) return
    const now = Date.now()
    const dt = this.lastTickAt > 0 ? (now - this.lastTickAt) / 1000 : 0
    this.lastTickAt = now

    if (this.state.playing && this.state.work != null && this.current != null) {
      if (dt > 0 && dt < 5) library.addListen(this.state.work, this.current.title, this.current.key, dt)
    }

    const t = this.ap.currentTime
    const d = this.ap.duration
    let timeChanged = false
    let stateChanged = false
    if (Math.abs(t - this.state.time) > 0.4) {
      this.state.time = t
      timeChanged = true
    }
    if (d > 0 && Math.abs(d - this.state.duration) > 0.5) {
      this.state.duration = d
      timeChanged = true
    }

    if (this.state.playing && this.current != null && now - this.lastSavedAt > 5000) {
      this.lastSavedAt = now
      library.setTrackProgress(this.current.key, t)
      this.persist()
    }

    if (this.state.sleepEndsAt != null) {
      const left = this.state.sleepEndsAt - now
      if (left <= 0) {
        this.state.sleepEndsAt = null
        this.state.sleepMinutes = null
        this.lastSleepMin = -1
        this.ap.pause()
        this.state.playing = false
        try {
          this.ap.volume = 1
        } catch {}
        this.fading = false
        this.syncBackground()
        this.syncNowPlaying(true)
        this.persist()
        stateChanged = true
      } else {
        const min = Math.max(1, Math.round(left / 60000))
        if (min !== this.lastSleepMin) {
          this.lastSleepMin = min
          timeChanged = true
        }
        if (left <= 15000 && this.state.playing) {
          // 最后 15 秒慢慢淡出，睡着前不会被掐断
          try {
            this.ap.volume = Math.max(0.04, left / 15000)
          } catch {}
          this.fading = true
        } else if (this.fading) {
          try {
            this.ap.volume = 1
          } catch {}
          this.fading = false
        }
      }
    }

    if (this.state.playing) this.syncNowPlaying()

    if (stateChanged) this.emit()
    else if (timeChanged) this.emitTime()
  }
}

export const player = new PlayerController()
