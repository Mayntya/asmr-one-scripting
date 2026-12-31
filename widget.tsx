import {
  Button,
  Capsule,
  Circle,
  HStack,
  Image,
  Rectangle,
  RoundedRectangle,
  Script,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import type { Color } from "scripting"
import { WidgetPlayerIntent } from "./app_intents"
import { formatDuration } from "./lib/api"
import { loadSession } from "./lib/session"
import { WIDGET_COVER_PATH, readWidgetState } from "./lib/widgetbridge"
import type { WidgetState } from "./lib/widgetbridge"

const APP_URL = Script.createRunSingleURLScheme("ASMR One")

function shape(radius: number) {
  return { type: "rect" as const, cornerRadius: radius }
}

function resolveState(): WidgetState | null {
  const live = readWidgetState()
  if (live != null && live.title.length > 0) return live
  // 主程序还没写过共享状态时，回落读上次播放会话
  const ses = loadSession()
  if (ses == null) return null
  const tr = ses.tracks[ses.index]
  let coverPath = ""
  try {
    if (FileManager.existsSync(WIDGET_COVER_PATH)) coverPath = WIDGET_COVER_PATH
  } catch {}
  return {
    workId: ses.work.id,
    title: tr?.title || ses.work.title,
    workTitle: ses.work.title,
    circle: ses.work.circle,
    coverUrl: ses.work.cover || ses.work.thumb,
    coverPath,
    playing: false,
    time: Math.floor(ses.time || 0),
    duration: Math.floor(tr?.duration || ses.work.duration || 0),
    index: ses.index,
    count: ses.tracks.length,
    accent: "#FB7299",
    ts: Date.now(),
  }
}

async function ensureCover(state: WidgetState): Promise<WidgetState> {
  try {
    if (state.coverPath.length > 0 && FileManager.existsSync(state.coverPath)) return state
  } catch {}
  if (state.coverUrl.length === 0) return state
  try {
    const img = await UIImage.fromURL(state.coverUrl)
    const data = img?.toJPEGData(0.85)
    if (data != null) {
      FileManager.writeAsDataSync(WIDGET_COVER_PATH, data)
      return { ...state, coverPath: WIDGET_COVER_PATH }
    }
  } catch {}
  return state
}
function cleanTrackTitle(t: string): string {
  return t.replace(/\.(mp3|wav|flac|m4a|ogg|opus|aac)$/i, "").trim()
}

/** 底部圆形磨砂播放控制键。 */
function ControlBtn({
  icon,
  action,
  size,
  iconFont,
  primary = false,
}: {
  icon: string
  action: "prev" | "toggle" | "next"
  size: number
  iconFont: number
  primary?: boolean
}) {
  const bg: Color = primary ? "rgba(255, 255, 255, 0.95)" : "rgba(255, 255, 255, 0.20)"
  const fg: Color = primary ? "#141016" : "#FFFFFF"
  return (
    <Button buttonStyle="plain" intent={WidgetPlayerIntent(action)}>
      <ZStack
        frame={{ width: size, height: size }}
        background={bg}
        overlay={primary ? undefined : <Circle stroke={{ shapeStyle: "rgba(255,255,255,0.22)", strokeStyle: { lineWidth: 0.75 } }} padding={0.375} />}
        clipShape={shape(size / 2)}
        shadow={primary ? { color: "rgba(0,0,0,0.35)", radius: 8, y: 3 } : undefined}
      >
        <Image systemName={icon} font={iconFont} fontWeight="semibold" foregroundStyle={fg} />
      </ZStack>
    </Button>
  )
}

/** 极简进度条。 */
function ProgressBar({ ratio, accent, width }: { ratio: number; accent: Color; width: number }) {
  const pct = Math.max(0, Math.min(1, ratio))
  const fillW = Math.max(pct > 0 ? 4 : 0, Math.round(width * pct))
  return (
    <ZStack alignment="leading" frame={{ width, height: 3 }}>
      <Rectangle fill="rgba(255, 255, 255, 0.24)" frame={{ width, height: 3 }} clipShape="capsule" />
      {fillW > 0 ? <Rectangle fill={accent} frame={{ width: fillW, height: 3 }} clipShape="capsule" /> : null}
    </ZStack>
  )
}

/** 背景封面 + 电影感竖向渐隐遮罩。 */
function PosterBackdrop({
  state,
  w,
  h,
  accent,
}: {
  state: WidgetState
  w: number
  h: number
  accent: Color
}) {
  let hasFile = false
  try {
    hasFile = state.coverPath.length > 0 && FileManager.existsSync(state.coverPath)
  } catch {}

  return (
    <ZStack frame={{ width: w, height: h }}>
      {hasFile ? (
        <Image
          filePath={state.coverPath}
          resizable
          scaleToFill
          frame={{ width: w, height: h }}
          clipped
        />
      ) : (
        <Rectangle
          fill={{
            colors: ["#2C1628", "#18101C", "#0E0B12"],
            startPoint: "topLeading",
            endPoint: "bottomTrailing",
          }}
          frame={{ width: w, height: h }}
        />
      )}
      {/* 顶部微暗 + 底部沉稳渐隐，让封面完整透出同时保证白字与控件高对比 */}
      <Rectangle
        fill={{
          colors: [
            "rgba(0, 0, 0, 0.22)",
            "rgba(0, 0, 0, 0.05)",
            "rgba(0, 0, 0, 0.45)",
            "rgba(0, 0, 0, 0.86)",
          ],
          startPoint: "top",
          endPoint: "bottom",
        }}
        frame={{ width: w, height: h }}
      />
      {/* 没有本地封面时在中央给一枚柔和的主色光晕耳机 */}
      {!hasFile ? (
        <ZStack frame={{ width: 64, height: 64 }} background="rgba(255,255,255,0.08)" clipShape={shape(32)} offset={{ x: 0, y: -22 }}>
          <Image systemName="headphones" font="title" foregroundStyle={accent} />
        </ZStack>
      ) : null}
    </ZStack>
  )
}

/** 空状态：还没播过任何作品。 */
function EmptyWidget({ w, h }: { w: number; h: number }) {
  return (
    <ZStack
      frame={{ width: w, height: h }}
      widgetURL={APP_URL}
      widgetBackground={{
        colors: ["#261321", "#140C14", "#0C090F"],
        startPoint: "topLeading",
        endPoint: "bottomTrailing",
      }}
    >
      <VStack spacing={8} padding={16} alignment="center">
        <ZStack frame={{ width: 46, height: 46 }} background="rgba(251, 114, 153, 0.18)" clipShape={shape(23)}>
          <Image systemName="headphones" font="title3" fontWeight="semibold" foregroundStyle="#FB7299" />
        </ZStack>
        <Text font="subheadline" fontWeight="bold" foregroundStyle="#FFFFFF">
          ASMR One
        </Text>
        <Text font="caption2" foregroundStyle="rgba(255,255,255,0.65)" multilineTextAlignment="center" lineLimit={2}>
          轻点打开，挑一部喜欢的作品开始听
        </Text>
      </VStack>
    </ZStack>
  )
}

/** 顶部状态小胶囊。 */
function StatusPill({ playing, accent }: { playing: boolean; accent: Color }) {
  return (
    <HStack
      spacing={4}
      padding={{ horizontal: 8, vertical: 3.5 }}
      background="rgba(0, 0, 0, 0.46)"
      overlay={<Capsule stroke={{ shapeStyle: "rgba(255,255,255,0.16)", strokeStyle: { lineWidth: 0.75 } }} padding={0.375} />}
      clipShape="capsule"
    >
      <Image
        systemName={playing ? "waveform" : "headphones"}
        font={9}
        fontWeight="semibold"
        foregroundStyle={playing ? accent : "rgba(255,255,255,0.78)"}
      />
      <Text font={10} fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.92)">
        {playing ? "正在播放" : "ASMR One"}
      </Text>
    </HStack>
  )
}

function SmallView({ state, w, h }: { state: WidgetState; w: number; h: number }) {
  const accent = (state.accent || "#FB7299") as Color
  const ratio = state.duration > 0 ? state.time / state.duration : 0
  const title = cleanTrackTitle(state.title)

  return (
    <ZStack frame={{ width: w, height: h }} widgetURL={APP_URL} widgetBackground="#0E0B12">
      <PosterBackdrop state={state} w={w} h={h} accent={accent} />
      <VStack alignment="leading" spacing={0} padding={12} frame={{ width: w, height: h }}>
        <HStack frame={{ maxWidth: Infinity }}>
          <StatusPill playing={state.playing} accent={accent} />
          <Spacer />
        </HStack>

        <Spacer />

        <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
          <Text
            font={12.5}
            fontWeight="bold"
            foregroundStyle="#FFFFFF"
            lineLimit={1}
            multilineTextAlignment="leading"
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            {title}
          </Text>
          {state.circle.length > 0 ? (
            <Text
              font={10}
              foregroundStyle="rgba(255,255,255,0.72)"
              lineLimit={1}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {state.circle}
            </Text>
          ) : null}
        </VStack>

        <VStack spacing={7} padding={{ top: 6 }} frame={{ maxWidth: Infinity }}>
          <ProgressBar ratio={ratio} accent={accent} width={Math.max(80, w - 24)} />
          <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
            <Spacer />
            <ControlBtn icon="backward.fill" action="prev" size={30} iconFont={11} />
            <ControlBtn
              icon={state.playing ? "pause.fill" : "play.fill"}
              action="toggle"
              size={36}
              iconFont={14}
              primary
            />
            <ControlBtn icon="forward.fill" action="next" size={30} iconFont={11} />
            <Spacer />
          </HStack>
        </VStack>
      </VStack>
    </ZStack>
  )
}

function MediumView({ state, w, h }: { state: WidgetState; w: number; h: number }) {
  const accent = (state.accent || "#FB7299") as Color
  const ratio = state.duration > 0 ? state.time / state.duration : 0
  const title = cleanTrackTitle(state.title)

  return (
    <ZStack frame={{ width: w, height: h }} widgetURL={APP_URL} widgetBackground="#0E0B12">
      <PosterBackdrop state={state} w={w} h={h} accent={accent} />
      <VStack alignment="leading" spacing={0} padding={14} frame={{ width: w, height: h }}>
        <HStack frame={{ maxWidth: Infinity }} alignment="center">
          <StatusPill playing={state.playing} accent={accent} />
          <Spacer />
          {state.count > 0 ? (
            <Text
              font={10}
              fontWeight="semibold"
              foregroundStyle="rgba(255,255,255,0.85)"
              padding={{ horizontal: 8, vertical: 3 }}
              background="rgba(0,0,0,0.42)"
              clipShape="capsule"
            >
              {`${state.index + 1} / ${state.count}`}
            </Text>
          ) : null}
        </HStack>

        <Spacer />

        <HStack spacing={12} alignment="bottom" frame={{ maxWidth: Infinity }}>
          <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity, alignment: "leading" }}>
            <Text
              font={14}
              fontWeight="bold"
              foregroundStyle="#FFFFFF"
              lineLimit={2}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {title}
            </Text>
            <Text
              font={11}
              foregroundStyle="rgba(255,255,255,0.74)"
              lineLimit={1}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {state.circle || state.workTitle}
            </Text>
            <HStack spacing={6} alignment="center" padding={{ top: 2 }}>
              <ProgressBar ratio={ratio} accent={accent} width={Math.max(56, w - 224)} />
              {state.duration > 0 ? (
                <Text font={10} foregroundStyle="rgba(255,255,255,0.72)" lineLimit={1} fixedSize monospacedDigit>
                  {formatDuration(state.duration)}
                </Text>
              ) : null}
            </HStack>
          </VStack>

          <HStack spacing={8} alignment="center">
            <ControlBtn icon="backward.fill" action="prev" size={32} iconFont={12} />
            <ControlBtn
              icon={state.playing ? "pause.fill" : "play.fill"}
              action="toggle"
              size={42}
              iconFont={16}
              primary
            />
            <ControlBtn icon="forward.fill" action="next" size={32} iconFont={12} />
          </HStack>
        </HStack>
      </VStack>
    </ZStack>
  )
}

function LargeView({ state, w, h }: { state: WidgetState; w: number; h: number }) {
  const accent = (state.accent || "#FB7299") as Color
  const ratio = state.duration > 0 ? state.time / state.duration : 0
  const title = cleanTrackTitle(state.title)

  return (
    <ZStack frame={{ width: w, height: h }} widgetURL={APP_URL} widgetBackground="#0E0B12">
      <PosterBackdrop state={state} w={w} h={h} accent={accent} />
      <VStack alignment="leading" spacing={0} padding={16} frame={{ width: w, height: h }}>
        <HStack frame={{ maxWidth: Infinity }} alignment="center">
          <StatusPill playing={state.playing} accent={accent} />
          <Spacer />
          {state.count > 0 ? (
            <Text
              font={11}
              fontWeight="semibold"
              foregroundStyle="rgba(255,255,255,0.88)"
              padding={{ horizontal: 9, vertical: 3.5 }}
              background="rgba(0,0,0,0.44)"
              clipShape="capsule"
            >
              {`${state.index + 1} / ${state.count}`}
            </Text>
          ) : null}
        </HStack>

        <Spacer />

        <VStack
          alignment="leading"
          spacing={10}
          padding={14}
          background="rgba(18, 14, 22, 0.56)"
          overlay={<RoundedRectangle cornerRadius={19.625} style="continuous" stroke={{ shapeStyle: "rgba(255,255,255,0.16)", strokeStyle: { lineWidth: 0.75 } }} padding={0.375} />}
          clipShape={shape(20)}
          frame={{ maxWidth: Infinity }}
        >
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity, alignment: "leading" }}>
            <Text
              font="headline"
              fontWeight="bold"
              foregroundStyle="#FFFFFF"
              lineLimit={2}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {title}
            </Text>
            <Text
              font="caption"
              foregroundStyle="rgba(255,255,255,0.74)"
              lineLimit={1}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {state.circle ? `${state.circle} · ${state.workTitle}` : state.workTitle}
            </Text>
          </VStack>

          <VStack spacing={4} frame={{ maxWidth: Infinity }}>
            <ProgressBar ratio={ratio} accent={accent} width={Math.max(120, w - 60)} />
            <HStack frame={{ maxWidth: Infinity }}>
              <Text font={10} foregroundStyle="rgba(255,255,255,0.68)" monospacedDigit>
                {formatDuration(state.time)}
              </Text>
              <Spacer />
              <Text font={10} foregroundStyle="rgba(255,255,255,0.68)" monospacedDigit>
                {formatDuration(state.duration)}
              </Text>
            </HStack>
          </VStack>

          <HStack spacing={18} frame={{ maxWidth: Infinity }} alignment="center">
            <Spacer />
            <ControlBtn icon="backward.fill" action="prev" size={38} iconFont={15} />
            <ControlBtn
              icon={state.playing ? "pause.fill" : "play.fill"}
              action="toggle"
              size={50}
              iconFont={20}
              primary
            />
            <ControlBtn icon="forward.fill" action="next" size={38} iconFont={15} />
            <Spacer />
          </HStack>
        </VStack>
      </VStack>
    </ZStack>
  )
}

function WidgetView({ state }: { state: WidgetState | null }) {
  const size = Widget.displaySize
  const w = size?.width || (Widget.family === "systemSmall" ? 158 : Widget.family === "systemExtraLarge" ? 715 : 338)
  const h = size?.height || (Widget.family === "systemLarge" ? 354 : 158)

  if (state == null) return <EmptyWidget w={w} h={h} />
  if (Widget.family === "systemSmall") return <SmallView state={state} w={w} h={h} />
  if (Widget.family === "systemLarge" || Widget.family === "systemExtraLarge") return <LargeView state={state} w={w} h={h} />
  return <MediumView state={state} w={w} h={h} />
}

async function run() {
  const raw = resolveState()
  const state = raw != null ? await ensureCover(raw) : null
  Widget.present(<WidgetView state={state} />, {
    policy: "after",
    date: new Date(Date.now() + 1000 * 60 * 15),
  })
}

run()
