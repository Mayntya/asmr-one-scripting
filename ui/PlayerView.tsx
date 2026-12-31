import {
  Button,
  DragGesture,
  GeometryReader,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  NavigationStack,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { present, isMac } from "../lib/platform"
import type { PlayerState } from "../lib/player"
import { player } from "../lib/player"
import { cueIndexAt } from "../lib/lrc"
import type { LrcCue } from "../lib/lrc"
import { formatDuration } from "../lib/api"
import { library } from "../lib/store"
import { glass, shape, usePalette } from "../lib/theme"
import type { Mesh } from "../lib/artwork"
import { loadMesh, meshFor } from "../lib/artwork"
import { MeshBackdrop } from "./MeshBackdrop"
import { WorkDetail } from "./WorkDetail"
import { glassRim, ringStroke } from "./parts"

/** 播放页压在 mesh 背景上：深色给白字，浅色反过来给深字，玻璃块用半透明瓷白，别做成抠出来的白纸片。 */
const ON_DARK = {
  text: "#FFFFFF",
  sub: "rgba(255,255,255,0.72)",
  faint: "rgba(255,255,255,0.46)",
  glass: "rgba(255,255,255,0.14)",
  glassHi: "rgba(255,255,255,0.22)",
  border: "rgba(255,255,255,0.18)",
  track: "rgba(255,255,255,0.26)",
  accent: "#FFA6C4",
  playBg: "rgba(255,255,255,0.95)",
  playFg: "#1B1017",
  playShadow: "rgba(0,0,0,0.30)",
} as const

const ON_LIGHT = {
  text: "#15151A",
  sub: "rgba(21,21,26,0.66)",
  faint: "rgba(21,21,26,0.44)",
  glass: "rgba(255,255,255,0.50)",
  glassHi: "rgba(255,255,255,0.68)",
  border: "rgba(0,0,0,0.09)",
  track: "rgba(21,21,26,0.16)",
  accent: "#D9457F",
  playBg: "rgba(255,255,255,0.80)",
  playFg: "#1B1017",
  playShadow: "rgba(0,0,0,0.15)",
} as const

function useOn() {
  return usePalette().scheme === "dark" ? ON_DARK : ON_LIGHT
}

type ToolKind = "rate" | "sleep" | "repeat" | "quality"

function fmtRate(r: number): string {
  return `${r}×`
}

/** 播放页底部的四个开关，长得像一颗颗小玻璃。 */
function ToolChip({ text, on, onTap }: { text: string; on: boolean; onTap: () => void }) {
  const ON = useOn()
  return (
    <HStack
      spacing={0}
      padding={{ horizontal: 11, vertical: 8 }}
      background={on ? ON.glassHi : ON.glass}
      overlay={ringStroke(13, ON.border, 0.75)}
      clipShape={shape(13)}
      contentShape="rect"
      onTapGesture={onTap}
    >
      <Text font="caption2" fontWeight="semibold" foregroundStyle={on ? ON.accent : ON.sub} lineLimit={1}>
        {text}
      </Text>
    </HStack>
  )
}

/** 自绘选项弹层（系统 confirmationDialog 在这个 App 里会顶掉导航栈）。父视图必须是 ZStack。 */
function OptionLayer({
  title,
  note,
  options,
  value,
  onPick,
  onClose,
}: {
  title: string
  note?: string
  options: { id: string; label: string; sub?: string }[]
  value: string | null
  onPick: (id: string) => void
  onClose: () => void
}) {
  const ON = useOn()
  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <Rectangle
        fill="rgba(0,0,0,0.45)"
        ignoresSafeArea
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
        onTapGesture={onClose}
      />
      <VStack spacing={10} frame={{ maxWidth: 300 }}>
        <VStack
          alignment="leading"
          spacing={4}
          padding={{ horizontal: 20, vertical: 18 }}
          frame={{ maxWidth: Infinity }}
          glassEffect={glass(26)}
          background={ON.glassHi}
          overlay={ringStroke(26, ON.border, 0.75)}
          clipShape={shape(26)}
        >
          <Text font="headline" fontWeight="semibold" foregroundStyle={ON.text} multilineTextAlignment="leading">
            {title}
          </Text>
          {note != null ? (
            <Text font="caption" foregroundStyle={ON.sub} multilineTextAlignment="leading">
              {note}
            </Text>
          ) : null}
        </VStack>
        <VStack
          spacing={0}
          frame={{ maxWidth: Infinity }}
          glassEffect={glass(26)}
          background={ON.glassHi}
          overlay={ringStroke(26, ON.border, 0.75)}
          clipShape={shape(26)}
        >
          {options.map((o) => {
            const sel = o.id === value
            return (
              <HStack
                key={o.id}
                spacing={10}
                padding={{ horizontal: 18, vertical: 13 }}
                frame={{ maxWidth: Infinity }}
                contentShape="rect"
                onTapGesture={() => {
                  onPick(o.id)
                  onClose()
                }}
              >
                <Text
                  font="subheadline"
                  fontWeight={sel ? "semibold" : "regular"}
                  foregroundStyle={ON.text}
                  lineLimit={1}
                >
                  {o.label}
                </Text>
                <Spacer />
                {o.sub != null ? (
                  <Text font="caption2" foregroundStyle={ON.faint} lineLimit={1}>
                    {o.sub}
                  </Text>
                ) : null}
                {sel ? <Image systemName="checkmark" font="footnote" fontWeight="bold" foregroundStyle={ON.accent} /> : null}
              </HStack>
            )
          })}
        </VStack>
      </VStack>
    </ZStack>
  )
}

export function usePlayerState(active = true): PlayerState {
  const [state, setState] = useState<PlayerState>({ ...player.state })
  useEffect(() => {
    if (!active) return
    setState({ ...player.state })
    const unsub = player.subscribe(() => setState({ ...player.state }))
    return () => unsub()
  }, [active])
  return state
}

interface PlayerTimeSnapshot {
  time: number
  duration: number
  sleepEndsAt: number | null
  sleepEndOfTrack: boolean
}

function readTimeSnapshot(): PlayerTimeSnapshot {
  const s = player.state
  return {
    time: s.time,
    duration: s.duration > 0 ? s.duration : s.tracks[s.index]?.duration ?? 0,
    sleepEndsAt: s.sleepEndsAt,
    sleepEndOfTrack: s.sleepEndOfTrack,
  }
}

/** 局部订阅高频播放时间与睡眠倒计时，避免每秒重绘整个播放页和渐变背景。 */
function usePlayerTime(active = true): PlayerTimeSnapshot {
  const [snap, setSnap] = useState<PlayerTimeSnapshot>(readTimeSnapshot)
  useEffect(() => {
    if (!active) return
    setSnap(readTimeSnapshot())
    return player.subscribeTime(() => setSnap(readTimeSnapshot()))
  }, [active])
  return snap
}

function MiniPlayerMeta({ active }: { active: boolean }) {
  const T = usePalette()
  const { time, duration } = usePlayerTime(active)
  return (
    <Text
      font="caption2"
      foregroundStyle={T.sub}
      lineLimit={1}
      frame={{ maxWidth: Infinity, alignment: "leading" }}
    >
      {`${formatDuration(time)} / ${formatDuration(duration)}`}
    </Text>
  )
}

function MiniPlayerBar({ active }: { active: boolean }) {
  const T = usePalette()
  const { time, duration } = usePlayerTime(active)
  const pct = duration > 0 ? Math.min(1, time / duration) : 0
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity, height: 2 }}>
      <GeometryReader>
        {(proxy) => {
          const barW = Math.max(40, proxy.size.width)
          return (
            <HStack spacing={0} frame={{ width: barW, height: 2 }} background={T.border}>
              <Rectangle fill={T.accent} frame={{ width: Math.max(2, barW * pct), height: 2 }} />
              <Spacer />
            </HStack>
          )
        }}
      </GeometryReader>
    </VStack>
  )
}

export function MiniPlayer({ active = true }: { active?: boolean } = {}) {
  const T = usePalette()
  const state = usePlayerState(active)
  const work = state.work
  if (!active || work == null) return <VStack />
  const track = state.tracks[state.index]

  return (
    <VStack padding={{ horizontal: 12, bottom: 8 }} frame={{ maxWidth: Infinity }}>
      <VStack
        spacing={0}
        glassEffect={glass(22)}
        background={T.glassTint}
        overlay={glassRim(22, T, 0.9)}
        clipShape={shape(22)}
        shadow={{ color: "rgba(0,0,0,0.30)", radius: 20, y: 8 }}
        frame={{ maxWidth: Infinity }}
      >
        <HStack
          spacing={10}
          padding={{ horizontal: 10, vertical: 9 }}
          contentShape="rect"
          onTapGesture={() => {
            present({ element: <PlayerPage /> })
          }}
        >
          <Image
            imageUrl={work.thumb}
            resizable
            scaleToFill
            aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
            frame={{ width: 52, height: 39 }}
            clipShape={shape(10)}
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(10)} />}
            placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: 52, height: 39 }} />}
          />
          <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity }}>
            <Text
              font="footnote"
              fontWeight="semibold"
              foregroundStyle={T.text}
              lineLimit={1}
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {track?.title ?? work.title}
            </Text>
            <MiniPlayerMeta active={active} />
          </VStack>
          <Image
            systemName="backward.fill"
            font="footnote"
            foregroundStyle={T.text}
            padding={8}
            contentShape="circle"
            onTapGesture={() => player.prev()}
          />
          <ZStack
            frame={{ width: 34, height: 34 }}
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(17)} />}
            contentShape="circle"
            onTapGesture={() => player.toggle()}
          >
            <Rectangle fill={T.accentSoft} frame={{ width: 34, height: 34 }} clipShape={shape(17)} />
            <Image
              systemName={state.playing ? "pause.fill" : "play.fill"}
              font="callout"
              foregroundStyle={T.accent}
            />
          </ZStack>
          <Image
            systemName="forward.fill"
            font="footnote"
            foregroundStyle={T.text}
            padding={8}
            contentShape="circle"
            onTapGesture={() => player.next()}
          />
        </HStack>
        {/* GeometryReader 本身是贪心的：直接放进 VStack 会把整条迷你播放器撑满全屏（iPhone 上盖住首页）。
            必须像 StatsPage.RatioBar 那样先给一个固定高度的 VStack，再让 GeometryReader 填在里面。 */}
        <MiniPlayerBar active={active} />
      </VStack>
    </VStack>
  )
}

/** 无拇指的细滑杆：按下时轨道变粗，松手落回，拖拽中实时回调时间。 */
function Scrubber({
  time,
  duration,
  onDragTime,
  onSeek,
}: {
  time: number
  duration: number
  onDragTime?: (t: number | null) => void
  onSeek: (t: number) => void
}) {
  const ON = useOn()
  const [dragging, setDragging] = useState<number | null>(null)
  const base = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0
  const pct = dragging == null ? base : dragging
  const h = dragging == null ? 4 : 8

  // 同上：GeometryReader 得塞进固定高度的 VStack 里，裸放会抢走整屏高度
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity, height: 24 }}>
      <GeometryReader>
        {(proxy) => {
          const barW = Math.max(60, proxy.size.width)
          const clamp = (x: number) => Math.min(1, Math.max(0, x / barW))
          const fillW = Math.max(2, barW * pct)
          return (
            <ZStack
              frame={{ width: barW, height: 24 }}
              contentShape="rect"
              gesture={DragGesture({ minDistance: 0 })
                .onChanged((d) => {
                  const p = clamp(d.location.x)
                  setDragging(p)
                  onDragTime?.(p * duration)
                })
                .onEnded((d) => {
                  const p = clamp(d.location.x)
                  onSeek(p * duration)
                  setDragging(null)
                  onDragTime?.(null)
                })}
            >
              <HStack
                spacing={0}
                frame={{ width: barW, height: h }}
                background={ON.track}
                clipShape="capsule"
                animation={{ animation: Animation.easeOut(0.18), value: h }}
              >
                <Rectangle fill={ON.text} frame={{ width: fillW, height: h }} clipShape="capsule" />
                <Spacer />
              </HStack>
            </ZStack>
          )
        }}
      </GeometryReader>
    </VStack>
  )
}

function PlayerScrubberBlock() {
  const ON = useOn()
  const { time, duration } = usePlayerTime()
  const [dragTime, setDragTime] = useState<number | null>(null)
  const shownTime = dragTime != null ? dragTime : time
  return (
    <VStack spacing={2} frame={{ maxWidth: Infinity }}>
      <Scrubber
        time={shownTime}
        duration={duration}
        onDragTime={setDragTime}
        onSeek={(t) => player.seek(t)}
      />
      <HStack frame={{ maxWidth: Infinity }}>
        <Text font="caption2" foregroundStyle={ON.sub}>
          {formatDuration(shownTime)}
        </Text>
        <Spacer />
        <Text font="caption2" foregroundStyle={ON.sub}>
          {`-${formatDuration(Math.max(0, duration - shownTime))}`}
        </Text>
      </HStack>
    </VStack>
  )
}

function SleepToolChip({ onTap }: { onTap: () => void }) {
  const { sleepEndsAt, sleepEndOfTrack } = usePlayerTime()
  const sleepLabel = sleepEndOfTrack
    ? "轨尾"
    : sleepEndsAt != null
      ? `${Math.max(1, Math.round((sleepEndsAt - Date.now()) / 60000))}分`
      : "关"
  return (
    <ToolChip
      text={`睡眠 ${sleepLabel}`}
      on={sleepEndsAt != null || sleepEndOfTrack}
      onTap={onTap}
    />
  )
}

function SubtitlePanel({ lrc, loading }: { lrc: LrcCue[]; loading: boolean }) {
  const ON = useOn()
  const { time } = usePlayerTime()
  const cueAt = cueIndexAt(lrc, time)
  const curLine = cueAt >= 0 ? lrc[cueAt].text : ""
  const prevLine = cueAt > 0 ? lrc[cueAt - 1].text : ""
  const nextLine = cueAt >= 0 && cueAt + 1 < lrc.length ? lrc[cueAt + 1].text : ""
  return (
    <VStack
      spacing={8}
      padding={14}
      glassEffect={glass(20)}
      background={ON.glass}
      overlay={ringStroke(20, ON.border, 0.75)}
      clipShape={shape(20)}
      frame={{ maxWidth: Infinity }}
    >
      {loading ? (
        <Text font="caption" foregroundStyle={ON.sub} multilineTextAlignment="center">
          字幕载入中…
        </Text>
      ) : (
        <VStack spacing={6} frame={{ maxWidth: Infinity, minHeight: 58 }} padding={{ vertical: 2 }}>
          <Text font="caption2" foregroundStyle={ON.faint} multilineTextAlignment="center" lineLimit={1}>
            {prevLine}
          </Text>
          <Text
            font="subheadline"
            fontWeight="semibold"
            foregroundStyle={ON.text}
            multilineTextAlignment="center"
            lineLimit={2}
          >
            {curLine}
          </Text>
          <Text font="caption2" foregroundStyle={ON.faint} multilineTextAlignment="center" lineLimit={1}>
            {nextLine}
          </Text>
        </VStack>
      )}
    </VStack>
  )
}

export function PlayerPage() {
  const T = usePalette()
  const ON = useOn()
  const state = usePlayerState()
  const dismiss = Navigation.useDismiss()
  const [tick, setTick] = useState(0)
  const [tool, setTool] = useState<ToolKind | null>(null)
  const work = state.work
  const track = state.tracks[state.index]

  const meshUrl = work?.thumb || work?.cover
  const [mesh, setMesh] = useState<Mesh>(() => meshFor(meshUrl))
  // 进/出播放页各推一次锁屏信息，免得系统把首次注册丢了
  useEffect(() => {
    player.refreshNowPlaying()
    return () => {
      player.refreshNowPlaying()
    }
  }, [])

  // 别处（例如从播放页点进详情页）改了收藏也要同步心形状态
  useEffect(() => {
    return library.subscribe(() => setTick((n) => n + 1))
  }, [])

  useEffect(() => {
    let alive = true
    setMesh(meshFor(meshUrl))
    if (meshUrl != null) {
      loadMesh(meshUrl).then((m) => {
        if (alive) setMesh(m)
      })
    }
    return () => {
      alive = false
    }
  }, [meshUrl])

  const hasSubtitle = state.lrc.length > 0 || state.subtitleLoading
  const subtitleOpen = hasSubtitle && state.subtitleOn
  const nextList = state.tracks.slice(state.index + 1, state.index + 1 + (subtitleOpen ? 1 : 3))

  if (work == null) {
    return (
      <NavigationStack navigationTitle="播放器" navigationBarTitleDisplayMode="inline">
        <VStack
          spacing={16}
          padding={{ horizontal: 20, top: 40 }}
          background={<Rectangle fill={T.bg} ignoresSafeArea />}
        >
          <Text foregroundStyle={T.sub}>还没有在播放的内容</Text>
        </VStack>
      </NavigationStack>
    )
  }

  const fav = tick >= 0 && library.isFavorite(work.id)
  const repeatShort: Record<string, string> = { all: "列表", one: "单曲", none: "停止", shuffle: "随机" }

  return (
    <NavigationStack
      navigationTitle=""
      navigationBarTitleDisplayMode="inline"
      navigationBarVisibility="hidden"
      navigationBarBackButtonHidden
    >
      <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        safeAreaPadding={{ top: true }}
        background={<MeshBackdrop mesh={mesh} />}
      >
        {/* 顶部胶囊 */}
        <VStack frame={{ maxWidth: Infinity }} padding={{ horizontal: 18, top: 6, bottom: 2 }}>
          <ZStack
            frame={{ maxWidth: Infinity }}
            padding={{ horizontal: 16, vertical: 9 }}
            glassEffect={glass(26)}
            background={ON.glass}
            overlay={ringStroke(26, ON.border, 0.75)}
            clipShape={shape(26)}
          >
            <VStack
              spacing={0}
              padding={{ horizontal: 38, vertical: 2 }}
              contentShape="rect"
              onTapGesture={() =>
                present({
                  element: (
                    <NavigationStack navigationTitle="" navigationBarTitleDisplayMode="inline">
                      <WorkDetail work={work} />
                    </NavigationStack>
                  ),
                })
              }
            >
              <Text font="caption2" foregroundStyle={ON.faint}>
                正在播放
              </Text>
              <Text font="caption" fontWeight="semibold" foregroundStyle={ON.text} lineLimit={1}>
                {work.circle}
              </Text>
            </VStack>
            <HStack frame={{ maxWidth: Infinity }}>
              <Image
                systemName="chevron.down"
                font="subheadline"
                fontWeight="semibold"
                foregroundStyle={ON.text}
                padding={6}
                contentShape="rect"
                onTapGesture={() => dismiss()}
              />
              <Spacer />
              <Image
                systemName={fav ? "heart.fill" : "heart"}
                font="subheadline"
                fontWeight="semibold"
                foregroundStyle={fav ? ON.accent : ON.text}
                padding={6}
                contentShape="rect"
                onTapGesture={() => {
                  library.toggleFavorite(work)
                  setTick(tick + 1)
                }}
              />
            </HStack>
          </ZStack>
        </VStack>

        <ScrollView
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          animation={{ animation: Animation.smooth({ duration: 0.32 }), value: subtitleOpen ? 1 : 0 }}
        >
          <HStack spacing={0} frame={{ maxWidth: Infinity }} alignment="top">
            <VStack spacing={20} padding={{ horizontal: 22, top: 12, bottom: 44 }} frame={{ maxWidth: 620 }}>
            {isMac ? (
              <HStack frame={{ maxWidth: Infinity }} alignment="center">
                <Spacer />
                <Image
                  imageUrl={work.cover}
                  resizable
                  scaleToFill
                  aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                  frame={{ width: 380, height: 285 }}
                  clipShape={shape(22)}
                  mask={<Rectangle fill="#FFFFFF" clipShape={shape(22)} />}
                  placeholder={
                    <Rectangle fill={ON.glass} frame={{ width: 380, height: 285 }} clipShape={shape(22)} />
                  }
                  shadow={{ color: "rgba(0,0,0,0.55)", radius: 34, y: 16 }}
                />
                <Spacer />
              </HStack>
            ) : (
              <Image
                imageUrl={work.cover}
                resizable
                scaleToFill
                aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                frame={{ maxWidth: "infinity", height: 250 }}
                clipShape={shape(22)}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(22)} />}
                placeholder={
                  <Rectangle fill={ON.glass} frame={{ maxWidth: "infinity", height: 250 }} clipShape={shape(22)} />
                }
                shadow={{ color: "rgba(0,0,0,0.55)", radius: 34, y: 16 }}
              />
            )}

            <HStack spacing={12} frame={{ maxWidth: Infinity }} alignment="top">
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity }}>
                <Text
                  font="title3"
                  fontWeight="bold"
                  foregroundStyle={ON.text}
                  multilineTextAlignment="leading"
                  lineLimit={2}
                  frame={{ maxWidth: Infinity, alignment: "leading" }}
                >
                  {track?.title ?? work.title}
                </Text>
                <Text
                  font="subheadline"
                  foregroundStyle={ON.sub}
                  lineLimit={1}
                  frame={{ maxWidth: Infinity, alignment: "leading" }}
                >
                  {work.circle}
                </Text>
              </VStack>
              <Image
                systemName={state.subtitleOn ? "captions.bubble.fill" : "captions.bubble"}
                font="body"
                foregroundStyle={state.subtitleOn && hasSubtitle ? ON.accent : ON.text}
                opacity={hasSubtitle ? 1 : 0.4}
                frame={{ width: 46, height: 46 }}
                glassEffect={glass(23)}
                background={ON.glass}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(23)} />}
                clipShape={shape(23)}
                contentShape="circle"
                onTapGesture={() => {
                  if (hasSubtitle) player.toggleSubtitle()
                }}
              />
              <Image
                systemName="list.bullet"
                font="body"
                foregroundStyle={ON.text}
                frame={{ width: 46, height: 46 }}
                glassEffect={glass(23)}
                background={ON.glass}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(23)} />}
                clipShape={shape(23)}
                contentShape="circle"
                onTapGesture={() => present({ element: <QueuePage /> })}
              />
            </HStack>

            <PlayerScrubberBlock />

            <HStack spacing={26} alignment="center" frame={{ maxWidth: Infinity }}>
              <Image
                systemName="gobackward.15"
                font="title3"
                foregroundStyle={ON.text}
                frame={{ width: 46, height: 46 }}
                contentShape="circle"
                onTapGesture={() => player.seek(Math.max(0, player.state.time - 15))}
              />
              <Image
                systemName="backward.fill"
                font="title2"
                foregroundStyle={ON.text}
                frame={{ width: 46, height: 46 }}
                contentShape="circle"
                onTapGesture={() => player.prev()}
              />
              <Image
                systemName={state.playing ? "pause.fill" : "play.fill"}
                font="largeTitle"
                foregroundStyle={ON.playFg}
                frame={{ width: 82, height: 82 }}
                glassEffect={glass(41)}
                background={ON.playBg}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(41)} />}
                clipShape={shape(41)}
                shadow={{ color: ON.playShadow, radius: 18, y: 8 }}
                contentShape="circle"
                onTapGesture={() => player.toggle()}
              />
              <Image
                systemName="forward.fill"
                font="title2"
                foregroundStyle={ON.text}
                frame={{ width: 46, height: 46 }}
                contentShape="circle"
                onTapGesture={() => player.next()}
              />
              <Image
                systemName="goforward.15"
                font="title3"
                foregroundStyle={ON.text}
                frame={{ width: 46, height: 46 }}
                contentShape="circle"
                onTapGesture={() => {
                  const d = player.state.duration > 0 ? player.state.duration : player.current?.duration ?? 0
                  player.seek(Math.min(d, player.state.time + 15))
                }}
              />
            </HStack>

            {isMac ? (
              // 隐藏挂载快捷键按钮，保留 空格 / ⌘←→ / ⌥⌘←→ 键盘操作但不重复画第二排可见控件
              <HStack spacing={0} frame={{ width: 0, height: 0 }} opacity={0} clipped>
                <Button
                  title="快退"
                  keyboardShortcut={{ key: "leftArrow", modifiers: ["option", "command"] }}
                  action={() => player.seek(Math.max(0, player.state.time - 15))}
                />
                <Button
                  title="上一首"
                  keyboardShortcut={{ key: "leftArrow", modifiers: ["command"] }}
                  action={() => player.prev()}
                />
                <Button
                  title={state.playing ? "暂停" : "播放"}
                  keyboardShortcut={{ key: "space", modifiers: [] }}
                  action={() => player.toggle()}
                />
                <Button
                  title="下一首"
                  keyboardShortcut={{ key: "rightArrow", modifiers: ["command"] }}
                  action={() => player.next()}
                />
                <Button
                  title="快进"
                  keyboardShortcut={{ key: "rightArrow", modifiers: ["option", "command"] }}
                  action={() => {
                    const d = player.state.duration > 0 ? player.state.duration : player.current?.duration ?? 0
                    player.seek(Math.min(d, player.state.time + 15))
                  }}
                />
              </HStack>
            ) : null}

            <HStack spacing={7} frame={{ maxWidth: Infinity }} alignment="center">
              <ToolChip text={`倍速 ${fmtRate(state.rate)}`} on={state.rate !== 1} onTap={() => setTool("rate")} />
              <SleepToolChip onTap={() => setTool("sleep")} />
              <ToolChip
                text={`循环 ${repeatShort[state.repeat] ?? "列表"}`}
                on={state.repeat !== "all"}
                onTap={() => setTool("repeat")}
              />
              <ToolChip
                text={`音质 ${state.quality === "low" ? "省流" : "自动"}`}
                on={state.quality === "low"}
                onTap={() => setTool("quality")}
              />
              <Spacer />
            </HStack>

            {subtitleOpen ? <SubtitlePanel lrc={state.lrc} loading={state.subtitleLoading} /> : null}

            {state.error != null ? (
              <Text font="footnote" foregroundStyle={ON.accent} multilineTextAlignment="center">
                {state.error}
              </Text>
            ) : null}

            {nextList.length > 0 ? (
              <VStack spacing={8} frame={{ maxWidth: Infinity }} padding={{ top: 2 }}>
                <Text
                  font="caption2"
                  foregroundStyle={ON.faint}
                  multilineTextAlignment="leading"
                  frame={{ maxWidth: Infinity, alignment: "leading" }}
                >
                  接下来
                </Text>
                {nextList.map((t, k) => (
                  <HStack
                    key={t.key}
                    spacing={10}
                    padding={{ horizontal: 14, vertical: 14 }}
                    background={ON.glass}
                    overlay={ringStroke(14, ON.border, 0.75)}
                    clipShape={shape(14)}
                    frame={{ maxWidth: Infinity }}
                    contentShape="rect"
                    onTapGesture={() => player.jumpTo(state.index + 1 + k)}
                  >
                    <Text font="caption2" fontWeight="semibold" foregroundStyle={ON.accent}>
                      {String(state.index + 2 + k).padStart(2, "0")}
                    </Text>
                    <Text
                      font="footnote"
                      fontWeight="medium"
                      foregroundStyle={ON.sub}
                      multilineTextAlignment="leading"
                      lineLimit={1}
                      frame={{ maxWidth: Infinity, alignment: "leading" }}
                    >
                      {t.title}
                    </Text>
                    <Text font="caption2" foregroundStyle={ON.faint}>
                      {formatDuration(t.duration)}
                    </Text>
                  </HStack>
                ))}
              </VStack>
            ) : null}
          </VStack>
          </HStack>
        </ScrollView>
      </VStack>

      {tool === "rate" ? (
        <OptionLayer
          title="播放倍速"
          note="慢一点更催眠，快一点省时间。"
          value={String(state.rate)}
          options={[0.75, 1, 1.25, 1.5, 2].map((r) => ({ id: String(r), label: fmtRate(r) }))}
          onPick={(id) => player.setRate(Number(id))}
          onClose={() => setTool(null)}
        />
      ) : null}

      {tool === "sleep" ? (
        <OptionLayer
          title="睡眠定时"
          note="最后 15 秒会渐弱，不会被突然掐断。"
          value={state.sleepEndOfTrack ? "track" : state.sleepMinutes != null ? String(state.sleepMinutes) : "off"}
          options={[
            { id: "off", label: "关闭" },
            { id: "15", label: "15 分钟" },
            { id: "30", label: "30 分钟" },
            { id: "45", label: "45 分钟" },
            { id: "60", label: "60 分钟" },
            { id: "90", label: "90 分钟" },
            { id: "track", label: "本轨播完就停" },
          ]}
          onPick={(id) => {
            if (id === "off") player.cancelSleep()
            else if (id === "track") player.sleepAtEndOfTrack()
            else player.sleepIn(Number(id))
          }}
          onClose={() => setTool(null)}
        />
      ) : null}

      {tool === "repeat" ? (
        <OptionLayer
          title="播放模式"
          note="单曲循环适合循环催眠音；播完即停半夜不会被吵。"
          value={state.repeat}
          options={[
            { id: "all", label: "列表循环", sub: "整张听完从头再来" },
            { id: "one", label: "单曲循环", sub: "一直停在当前这轨" },
            { id: "none", label: "播完即停", sub: "最后一轨结束就停" },
            { id: "shuffle", label: "随机播放", sub: "随机挑下一轨" },
          ]}
          onPick={(id) => player.setRepeat(id as PlayerState["repeat"])}
          onClose={() => setTool(null)}
        />
      ) : null}

      {tool === "quality" ? (
        <OptionLayer
          title="音质"
          note="省流用低码率音源，流量紧张时切这个；已下载的离线文件不受影响。"
          value={state.quality}
          options={[
            { id: "auto", label: "自动", sub: "原始文件" },
            { id: "low", label: "省流", sub: "低码率" },
          ]}
          onPick={(id) => player.setQuality(id as PlayerState["quality"])}
          onClose={() => setTool(null)}
        />
      ) : null}
      </ZStack>
    </NavigationStack>
  )
}

export function QueuePage() {
  const T = usePalette()
  const state = usePlayerState()
  const dismiss = Navigation.useDismiss()

  return (
    <NavigationStack navigationTitle="播放队列" navigationBarTitleDisplayMode="inline">
      <ScrollView background={<Rectangle fill={T.bg} ignoresSafeArea />}>
        <LazyVStack spacing={8} padding={{ horizontal: 14, top: 10, bottom: 40 }} frame={{ maxWidth: Infinity }}>
          {state.tracks.length === 0 ? (
            <Text font="footnote" foregroundStyle={T.sub} multilineTextAlignment="center" padding={{ top: 24 }}>
              队列是空的
            </Text>
          ) : null}
          {state.tracks.map((t, i) => {
            const on = i === state.index
            return (
              <HStack
                key={t.key}
                spacing={12}
                padding={{ horizontal: 14, vertical: 12 }}
                background={on ? T.accentSoft : T.glassBg}
                overlay={on ? ringStroke(14, T.accent, 0.9) : undefined}
                clipShape={shape(14)}
                frame={{ maxWidth: Infinity }}
                contentShape="rect"
                onTapGesture={() => {
                  player.jumpTo(i)
                  dismiss()
                }}
              >
                <ZStack frame={{ width: 26, height: 26 }}>
                  {on ? (
                    <Image systemName="waveform" font="caption" foregroundStyle={T.accent} />
                  ) : (
                    <Text font="caption2" foregroundStyle={T.faint}>
                      {String(i + 1).padStart(2, "0")}
                    </Text>
                  )}
                </ZStack>
                <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity }}>
                  <Text
                    font="subheadline"
                    fontWeight={on ? "semibold" : "regular"}
                    foregroundStyle={on ? T.text : T.subText}
                    multilineTextAlignment="leading"
                    lineLimit={2}
                    frame={{ maxWidth: Infinity, alignment: "leading" }}
                  >
                    {t.title}
                  </Text>
                  <Text font="caption2" foregroundStyle={on ? T.accent : T.faint}>
                    {formatDuration(t.duration)}
                  </Text>
                </VStack>
              </HStack>
            )
          })}
        </LazyVStack>
      </ScrollView>
    </NavigationStack>
  )
}
