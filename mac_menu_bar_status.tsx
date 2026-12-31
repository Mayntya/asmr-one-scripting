// Mac 菜单栏播放控件：状态栏是紧凑的播放条，点开面板能看封面、拖进度、翻播放清单。
// 数据走 Storage 共享域（asmr.mac.now / asmr.mac.queue / asmr.mac.cmd），见 lib/macbridge.ts。
// 用法：Mac App → 工具 → 脚本集成 → 菜单栏脚本，把这个项目放进一个槽位；
// 槽位参数（JSON，可选）：{"width":380,"height":520,"title":false} 调面板大小 / 隐藏状态栏歌名。
// @ts-ignore MacMenuBar / MacMenuBarStatus 只在 Mac 版的 scripting 模块里有导出，iPhone 上的 dts 会报导不存；运行时只在 Mac 菜单栏脚本里跑
import {
  Button,
  DragGesture,
  GeometryReader,
  HStack,
  Image,
  MacMenuBar,
  MacMenuBarStatus,
  ProgressView,
  Rectangle,
  ScrollView,
  ScrollViewReader,
  Spacer,
  Text,
  VStack,
  ZStack,
  useColorScheme,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color, ScrollViewProxy } from "scripting"

export type Now = {
  title: string
  sub: string
  work: string
  cover: string
  playing: boolean
  loading: boolean
  time: number
  duration: number
  index: number
  count: number
  ts: number
}

export type Track = { t: string; d: number }
export type Queue = { workId: number; work: string; circle: string; cover: string; tracks: Track[] }

const NOW_KEY = "asmr.mac.now"
const QUEUE_KEY = "asmr.mac.queue"
const CMD_KEY = "asmr.mac.cmd"
/** 心跳超过这么久没更新就认为主程序没在播了。 */
const STALE_MS = 15000

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

type Param = { width?: number; height?: number; title?: boolean }

const PARAM: Param = (() => {
  try {
    const p = JSON.parse(MacMenuBarStatus.parameter || "{}")
    return p != null && typeof p === "object" ? (p as Param) : {}
  } catch {
    return {}
  }
})()

const PANEL_W = clamp(typeof PARAM.width === "number" ? PARAM.width : 380, 320, 720)
const PANEL_H = clamp(typeof PARAM.height === "number" ? PARAM.height : 520, 220, 900)
const SHOW_TITLE = PARAM.title !== false

function readRaw(key: string): string {
  try {
    const raw = Storage.get<string>(key, { shared: true })
    return typeof raw === "string" ? raw : ""
  } catch {
    return ""
  }
}

function parseJson<T>(raw: string): T | null {
  if (raw.length === 0) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function readNow(): Now | null {
  return parseJson<Now>(readRaw(NOW_KEY))
}

function readQueue(): Queue | null {
  return parseJson<Queue>(readRaw(QUEUE_KEY))
}

function isActive(n: Now | null): n is Now {
  return n != null && n.title.length > 0 && Date.now() - n.ts <= STALE_MS
}

let seq = 0

function send(cmd: string, value?: number) {
  try {
    const id = `${Date.now()}-${++seq}`
    const payload: { id: string; cmd: string; value?: number } = { id, cmd }
    if (value !== undefined) payload.value = value
    Storage.set(CMD_KEY, JSON.stringify(payload), { shared: true })
  } catch {}
}

function mmss(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, "0")}`
}

function cut(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + "…" : s
}

// Color 是模板字面量类型（`#${string}` 等），字段必须标成 Color 才认 hex 字面量
type Skin = {
  text: Color
  sub: Color
  faint: Color
  row: Color
  border: Color
  track: Color
  accent: Color
  accentText: Color
  accentSoft: Color
  onAccent: Color
}

const DARK: Skin = {
  text: "#FFFFFF",
  sub: "rgba(235, 235, 245, 0.66)",
  faint: "rgba(235, 235, 245, 0.38)",
  row: "rgba(255, 255, 255, 0.08)",
  border: "rgba(255, 255, 255, 0.16)",
  track: "rgba(255, 255, 255, 0.22)",
  accent: "#FB7299",
  accentText: "#FF8FB3",
  accentSoft: "rgba(251, 114, 153, 0.22)",
  onAccent: "#FFFFFF",
}

const LIGHT: Skin = {
  text: "#0B0B0F",
  sub: "rgba(20, 20, 24, 0.68)",
  faint: "rgba(20, 20, 24, 0.42)",
  row: "rgba(0, 0, 0, 0.05)",
  border: "rgba(0, 0, 0, 0.12)",
  track: "rgba(0, 0, 0, 0.15)",
  accent: "#FB7299",
  accentText: "#C2255E",
  accentSoft: "rgba(251, 114, 153, 0.16)",
  onAccent: "#FFFFFF",
}

function shape(radius: number) {
  return { type: "rect" as const, cornerRadius: radius }
}

/**
 * 自绘进度条。
 * 不用原生 Slider：它的 step 默认 1，macOS 会在轨道下面画一排几十个刻度小点（用户在面板里看见了）。
 * 拖拽用 DragGesture 本地坐标，松手才发 seek。
 */
function Scrubber(props: {
  value: number
  duration: number
  accent: Color
  track: Color
  onChange: (v: number) => void
  onCommit: (v: number) => void
}) {
  const [dragPct, setDragPct] = useState<number | null>(null)
  const dur = Math.max(1, props.duration)
  const pct = dragPct != null ? dragPct : Math.min(1, Math.max(0, props.value / dur))
  const h = dragPct != null ? 8 : 6
  const knob = dragPct != null ? 16 : 13
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity, height: 24 }}>
      <GeometryReader>
        {(proxy) => {
          const barW = Math.max(60, proxy.size.width)
          const clampX = (x: number) => Math.min(1, Math.max(0, x / barW))
          const fillW = Math.max(h, barW * pct)
          return (
            <ZStack
              frame={{ width: barW, height: 24 }}
              contentShape="rect"
              gesture={DragGesture({ minDistance: 0 })
                .onChanged((d) => {
                  const p = clampX(d.location.x)
                  setDragPct(p)
                  props.onChange(p * dur)
                })
                .onEnded((d) => {
                  const p = clampX(d.location.x)
                  setDragPct(null)
                  props.onCommit(p * dur)
                })}
            >
              <HStack spacing={0} frame={{ width: barW, height: h }} background={props.track} clipShape="capsule">
                <Rectangle fill={props.accent} frame={{ width: fillW, height: h }} clipShape="capsule" />
                <Spacer />
              </HStack>
              <ZStack
                frame={{ width: knob, height: knob }}
                background="#FFFFFF"
                clipShape="circle"
                offset={{ x: clamp(barW * pct - barW / 2, -(barW - knob) / 2, (barW - knob) / 2), y: 0 }}
              />
            </ZStack>
          )
        }}
      </GeometryReader>
    </VStack>
  )
}

/** 点开的播放面板：封面 + 曲目信息 + 进度 + 播放控制 + 播放清单。 */
function Panel() {
  const scheme = useColorScheme()
  const S = scheme === "dark" ? DARK : LIGHT
  const [now, setNow] = useState<Now | null>(() => readNow())
  const [queue, setQueue] = useState<Queue | null>(() => readQueue())
  const [scrub, setScrub] = useState<number | null>(null)
  const [pending, setPending] = useState<number | null>(null)
  const [flip, setFlip] = useState<{ playing: boolean; until: number } | null>(null)
  const scrubTimerRef = useRef<any>(null)
  const scrollTimerRef = useRef<any>(null)
  const proxyRef = useRef<ScrollViewProxy | null>(null)
  const scrolledRef = useRef(false)

  useEffect(() => {
    return () => {
      if (scrubTimerRef.current != null) clearTimeout(scrubTimerRef.current)
      if (scrollTimerRef.current != null) clearTimeout(scrollTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let alive = true
    let timer: any = null
    let lastNowRaw = readRaw(NOW_KEY)
    let lastQueueRaw = readRaw(QUEUE_KEY)
    const tick = () => {
      if (!alive) return
      const nr = readRaw(NOW_KEY)
      if (nr !== lastNowRaw) {
        lastNowRaw = nr
        setNow(parseJson<Now>(nr))
      }
      const qr = readRaw(QUEUE_KEY)
      if (qr !== lastQueueRaw) {
        lastQueueRaw = qr
        setQueue(parseJson<Queue>(qr))
      }
      timer = setTimeout(tick, 500)
    }
    timer = setTimeout(tick, 500)
    return () => {
      alive = false
      if (timer != null) clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (pending != null && now != null && now.index === pending) setPending(null)
  }, [now != null ? now.index : -1, pending])

  useEffect(() => {
    if (flip != null && now != null && now.playing === flip.playing) setFlip(null)
  }, [now != null && now.playing, flip])

  // 面板第一次拿到数据时把当前音轨滚到中间
  useEffect(() => {
    if (scrolledRef.current || now == null || !isActive(now) || now.count === 0) return
    const proxy = proxyRef.current
    if (proxy == null) return
    scrolledRef.current = true
    const idx = now.index
    if (scrollTimerRef.current != null) clearTimeout(scrollTimerRef.current)
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null
      try {
        proxy.scrollTo(idx, "center")
      } catch {}
    }, 160)
  }, [now, queue])

  if (now == null || !isActive(now)) {
    return (
      <VStack spacing={8} alignment="center" padding={20} frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
        <Image systemName="headphones" font="largeTitle" foregroundStyle={S.faint} />
        <Text font="headline" fontWeight="semibold" foregroundStyle={S.text}>
          ASMR One 没在播放
        </Text>
        <Text font="caption" foregroundStyle={S.sub} lineLimit={2} multilineTextAlignment="center">
          在主程序里选一部作品开始播放，这里就会跟着亮起来。
        </Text>
      </VStack>
    )
  }

  const playing = flip != null && Date.now() < flip.until ? flip.playing : now.playing
  const curIndex = pending != null ? pending : now.index
  const dur = Math.max(1, now.duration || 0)
  const pos = Math.min(dur, Math.max(0, scrub != null ? scrub : now.time))
  const tracks = queue != null ? queue.tracks : []
  const isAlbum = now.work.length > 0 && now.work !== now.title
  const album = isAlbum ? now.work : now.sub
  const sub = isAlbum ? now.sub : ""

  const toggle = () => {
    send("toggle")
    setFlip({ playing: !playing, until: Date.now() + 2500 })
  }

  const jump = (i: number) => {
    send("jump", i)
    setPending(i)
    setFlip({ playing: true, until: Date.now() + 2500 })
  }

  return (
    <VStack
      spacing={0}
      padding={{ horizontal: 16, top: 16, bottom: 12 }}
      frame={{ maxWidth: Infinity, maxHeight: Infinity }}
      alignment="leading"
    >
      {/* 封面 + 曲目信息 */}
      <HStack spacing={12} alignment="center" frame={{ maxWidth: Infinity }}>
        <Image
          imageUrl={now.cover}
          resizable
          scaleToFill
          aspectRatio={{ value: 1, contentMode: "fill" }}
          frame={{ width: 78, height: 78 }}
          clipShape={shape(12)}
          placeholder={
            <ZStack frame={{ width: 78, height: 78 }} background={S.row} clipShape={shape(12)}>
              <Image systemName="headphones" font="title2" foregroundStyle={S.faint} />
            </ZStack>
          }
        />
        <VStack spacing={4} alignment="leading" frame={{ maxWidth: Infinity }}>
          <Text font="headline" fontWeight="semibold" foregroundStyle={S.text} lineLimit={2}>
            {now.title}
          </Text>
          {album.length > 0 ? (
            <Text font="caption" foregroundStyle={S.sub} lineLimit={1}>
              {album}
            </Text>
          ) : null}
          {sub.length > 0 ? (
            <Text font="caption" foregroundStyle={S.faint} lineLimit={1}>
              {sub}
            </Text>
          ) : null}
        </VStack>
      </HStack>

      {/* 进度 */}
      <VStack spacing={2} frame={{ maxWidth: Infinity }} padding={{ top: 12 }}>
        <Scrubber
          value={pos}
          duration={dur}
          accent={S.accent}
          track={S.track}
          onChange={(v) => {
            if (scrubTimerRef.current != null) {
              clearTimeout(scrubTimerRef.current)
              scrubTimerRef.current = null
            }
            setScrub(v)
          }}
          onCommit={(v) => {
            send("seek", v)
            if (scrubTimerRef.current != null) clearTimeout(scrubTimerRef.current)
            scrubTimerRef.current = setTimeout(() => {
              scrubTimerRef.current = null
              setScrub(null)
            }, 1600)
          }}
        />
        <HStack spacing={6} frame={{ maxWidth: Infinity }}>
          <Text font="caption2" fontDesign="monospaced" monospacedDigit foregroundStyle={S.sub}>
            {mmss(pos)}
          </Text>
          {now.loading ? <ProgressView /> : null}
          <Spacer />
          <Text font="caption2" fontDesign="monospaced" monospacedDigit foregroundStyle={S.sub}>
            {mmss(now.duration)}
          </Text>
        </HStack>
      </VStack>

      {/* 播放控制 */}
      <HStack spacing={26} alignment="center" frame={{ maxWidth: Infinity, alignment: "center" }} padding={{ top: 8, bottom: 12 }}>
        <Button
          buttonStyle="plain"
          accessibilityLabel="上一首"
          action={() => {
            send("prev")
            if (now.count > 0 && pos <= 5) {
              setPending((curIndex - 1 + now.count) % now.count)
            }
          }}
        >
          <Image systemName="backward.fill" font="title3" foregroundStyle={S.text} frame={{ width: 40, height: 40 }} />
        </Button>
        <Button buttonStyle="plain" accessibilityLabel={playing ? "暂停" : "播放"} action={toggle}>
          <ZStack frame={{ width: 50, height: 50 }} background={S.accent} clipShape="circle">
            <Image
              systemName={playing ? "pause.fill" : "play.fill"}
              font="title3"
              fontWeight="bold"
              foregroundStyle={S.onAccent}
            />
          </ZStack>
        </Button>
        <Button
          buttonStyle="plain"
          accessibilityLabel="下一首"
          action={() => {
            send("next")
            if (now.count > 0) {
              setPending((curIndex + 1) % now.count)
            }
          }}
        >
          <Image systemName="forward.fill" font="title3" foregroundStyle={S.text} frame={{ width: 40, height: 40 }} />
        </Button>
      </HStack>

      <Rectangle fill={S.border} frame={{ height: 0.6, maxWidth: Infinity }} />

      {/* 播放清单 */}
      <HStack frame={{ maxWidth: Infinity }} padding={{ top: 10, bottom: 6 }}>
        <Text font="caption" fontWeight="semibold" foregroundStyle={S.sub}>
          播放清单
        </Text>
        <Spacer />
        <Text font="caption" foregroundStyle={S.faint}>
          {tracks.length === 0 ? "读取中…" : now.count > tracks.length ? `${tracks.length} / ${now.count} 首` : `${tracks.length} 首`}
        </Text>
      </HStack>

      <ScrollView frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
        <ScrollViewReader>
          {(proxy) => {
            proxyRef.current = proxy
            return (
              <VStack spacing={2} frame={{ maxWidth: Infinity }} alignment="leading">
                {tracks.map((tr, i) => {
                  const cur = i === curIndex
                  return (
                    <Button
                      key={i}
                      buttonStyle="plain"
                      accessibilityLabel={`播放第 ${i + 1} 首：${tr.t.length > 0 ? tr.t : "未命名"}`}
                      action={() => jump(i)}
                    >
                      <HStack
                        spacing={8}
                        alignment="center"
                        frame={{ maxWidth: Infinity }}
                        padding={{ horizontal: 8, vertical: 6 }}
                        background={cur ? S.accentSoft : undefined}
                        clipShape={shape(8)}
                      >
                        <ZStack frame={{ width: 20, height: 20 }}>
                          {cur ? (
                            <Image
                              systemName={playing ? "waveform" : "pause.fill"}
                              font="caption2"
                              fontWeight="bold"
                              foregroundStyle={S.accent}
                            />
                          ) : (
                            <Text font="caption2" fontDesign="monospaced" foregroundStyle={S.faint}>
                              {String(i + 1)}
                            </Text>
                          )}
                        </ZStack>
                        <Text
                          font="subheadline"
                          fontWeight={cur ? "semibold" : "regular"}
                          foregroundStyle={cur ? S.accentText : S.text}
                          lineLimit={1}
                          frame={{ maxWidth: Infinity, alignment: "leading" }}
                        >
                          {tr.t.length > 0 ? tr.t : `第 ${i + 1} 轨`}
                        </Text>
                        <Text font="caption2" fontDesign="monospaced" foregroundStyle={S.sub}>
                          {mmss(tr.d)}
                        </Text>
                      </HStack>
                    </Button>
                  )
                })}
              </VStack>
            )
          }}
        </ScrollViewReader>
      </ScrollView>
    </VStack>
  )
}

/** 状态栏里的纯图标按钮。不能用 Button(title: "", systemImage:)：空 title 会占一段空白，图标看着往左偏。 */
function IconButton(props: { symbol: string; label: string; action: () => void }) {
  return (
    <Button buttonStyle="plain" accessibilityLabel={props.label} action={props.action}>
      <Image systemName={props.symbol} font="body" frame={{ width: 14, height: 14 }} />
    </Button>
  )
}

/** 状态栏里的紧凑播放条。 */
function Status() {
  const [now, setNow] = useState<Now | null>(() => {
    const n = readNow()
    return isActive(n) ? n : null
  })
  const sigRef = useRef("")

  useEffect(() => {
    let alive = true
    let timer: any = null
    const tick = () => {
      if (!alive) return
      const n = readNow()
      const ok = isActive(n)
      // 状态栏只关心歌名 / 播放态 / 有没有下一首，进度秒数变化不用重绘
      const sig = ok ? `${n.title}|${n.playing ? 1 : 0}|${n.count > 1 ? 1 : 0}|${n.index}` : "idle"
      if (sig !== sigRef.current) {
        sigRef.current = sig
        setNow(ok ? n : null)
      }
      timer = setTimeout(tick, 1000)
    }
    timer = setTimeout(tick, 1000)
    return () => {
      alive = false
      if (timer != null) clearTimeout(timer)
    }
  }, [])

  const open = () => {
    MacMenuBar.present(<Panel />, { width: PANEL_W, height: PANEL_H }).catch(() => {})
  }

  // 主脚本没跑、或者心跳断了：只挂个耳机图标，点了就开面板看个状态
  if (now == null) {
    return <IconButton symbol="headphones" label="ASMR One 播放面板" action={open} />
  }

  return (
    <HStack spacing={10} alignment="center">
      <HStack spacing={8} alignment="center">
        <IconButton symbol="backward.fill" label="上一首" action={() => send("prev")} />
        <IconButton
          symbol={now.playing ? "pause.fill" : "play.fill"}
          label={now.playing ? "暂停" : "播放"}
          action={() => {
            // 先把图标翻过来并同步 sigRef，别等主程序下一个心跳
            const nextPlaying = !now.playing
            sigRef.current = `${now.title}|${nextPlaying ? 1 : 0}|${now.count > 1 ? 1 : 0}|${now.index}`
            setNow({ ...now, playing: nextPlaying })
            send("toggle")
          }}
        />
        <IconButton symbol="forward.fill" label="下一首" action={() => send("next")} />
      </HStack>
      {SHOW_TITLE ? (
        <Button
          title={cut(now.title, 12)}
          buttonStyle="plain"
          accessibilityLabel="打开播放面板"
          action={open}
        />
      ) : (
        <IconButton symbol="chevron.down" label="打开播放面板" action={open} />
      )}
    </HStack>
  )
}

MacMenuBarStatus.present(<Status />).catch(() => {})
