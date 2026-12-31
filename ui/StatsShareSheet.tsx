import {
  Device,
  HStack,
  Image,
  ImageRenderer,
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
import type { Color } from "scripting"
import { isMac } from "../lib/platform"
import { cvTone, circleTone, tagTone, toneColors } from "../lib/palette"
import {
  fmtCompact,
  fmtHM,
  hourLabel,
  listeningPersona,
  periodOfHour,
  topCircles,
  topLoops,
  topTags,
  topVas,
  topWorks,
  totals,
} from "../lib/stats"
import type { Bucket, ListeningPersona, PeriodKey, Totals, WorkRank } from "../lib/stats"
import type { ListenRecord } from "../lib/store"
import { shape, usePalette } from "../lib/theme"
import { ringStroke } from "./parts"

export type ReportVariant = "midnight" | "daylight"

const VARIANTS: { key: ReportVariant; label: string }[] = [
  { key: "midnight", label: "暗夜" },
  { key: "daylight", label: "清透" },
]

const PAD = 18

function periodColor(key: PeriodKey, accent: Color): Color {
  if (key === "morning") return "#F6AD55"
  if (key === "day") return "#38B2AC"
  if (key === "evening") return "#9F7AEA"
  return accent
}

function StatsReportCard({
  variant,
  width,
  t,
  persona,
  vas,
  circles,
  tags,
  topWork,
  topLoop,
  cover,
}: {
  variant: ReportVariant
  width: number
  t: Totals
  persona: ListeningPersona
  vas: Bucket[]
  circles: Bucket[]
  tags: Bucket[]
  topWork?: WorkRank
  topLoop?: ListenRecord
  cover?: UIImage
}) {
  const dark = variant === "midnight"
  const accent: Color = dark ? "#FF6B9A" : "#E03E73"
  const accentSoft: Color = dark ? "rgba(255,107,154,0.18)" : "rgba(224,62,115,0.12)"
  const cardBg: Color = dark ? "#141016" : "#FFFFFF"
  const tileBg: Color = dark ? "rgba(255,255,255,0.06)" : "rgba(18,16,20,0.045)"
  const borderColor: Color = dark ? "rgba(255,255,255,0.12)" : "rgba(18,16,20,0.09)"
  const ink: Color = dark ? "#FFFFFF" : "#151218"
  const sub: Color = dark ? "rgba(255,255,255,0.68)" : "rgba(21,18,24,0.66)"
  const faint: Color = dark ? "rgba(255,255,255,0.40)" : "rgba(21,18,24,0.44)"
  const emptyBar: Color = dark ? "rgba(255,255,255,0.10)" : "rgba(21,18,24,0.08)"

  const innerW = width - PAD * 2
  const barGap = 2
  const barW = Math.max(2, (innerW - 23 * barGap) / 24)
  const barMaxH = 52
  const maxHour = Math.max(1, ...t.hours)

  const rankItems = vas.length > 0 ? vas : circles
  const rankLabel = vas.length > 0 ? "最常听声优" : "最常听社团"
  const rankIsVa = vas.length > 0
  const tagRows: Bucket[][] = []
  const shownTags = tags.slice(0, 6)
  for (let i = 0; i < shownTags.length; i += 2) {
    tagRows.push(shownTags.slice(i, i + 2))
  }

  const featuredTitle = topWork?.workTitle ?? topLoop?.trackTitle ?? ""
  const featuredMeta =
    topWork != null
      ? `${topWork.circle || "未知社团"} · ${fmtCompact(topWork.seconds)}`
      : topLoop != null
        ? `播放 ${topLoop.plays} 次 · ${fmtCompact(topLoop.seconds)}`
        : ""
  const featuredUrl = topWork?.cover || topLoop?.cover || ""

  return (
    <VStack
      alignment="leading"
      spacing={14}
      padding={PAD}
      frame={{ width }}
      background={{
        colors: dark ? ["#261321", "#131016", "#111015"] : ["#FFF4F8", "#FFFFFF", "#FAF8FC"],
        startPoint: "topLeading",
        endPoint: "bottomTrailing",
      }}
      overlay={ringStroke(24, borderColor, 1)}
      clipShape={shape(24)}
      shadow={{ color: dark ? "rgba(0,0,0,0.40)" : "rgba(20,16,24,0.14)", radius: 22, y: 10 }}
    >
      <HStack spacing={0} frame={{ width: innerW }} alignment="center">
        <Text font="caption2" fontWeight="bold" foregroundStyle={faint}>
          A S M R . O N E
        </Text>
        <Spacer />
        <Text font="caption2" fontWeight="semibold" foregroundStyle={accent}>
          收听口味报告
        </Text>
      </HStack>

      <VStack alignment="leading" spacing={9} frame={{ width: innerW }}>
        <HStack spacing={12} alignment="center" frame={{ width: innerW }}>
          <ZStack frame={{ width: 42, height: 42 }} background={accent} clipShape={shape(12)}>
            <Image systemName={persona.icon} font="headline" fontWeight="semibold" foregroundStyle="#FFFFFF" />
          </ZStack>
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity, alignment: "leading" }}>
            <Text font="title3" fontWeight="bold" foregroundStyle={ink} lineLimit={1}>
              {persona.title}
            </Text>
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle={accent}
              padding={{ horizontal: 8, vertical: 2 }}
              background={accentSoft}
              clipShape="capsule"
              lineLimit={1}
            >
              {persona.badge}
            </Text>
          </VStack>
        </HStack>
        <Text
          font="caption"
          foregroundStyle={sub}
          multilineTextAlignment="leading"
          frame={{ width: innerW, alignment: "leading" }}
        >
          {persona.summary}
        </Text>
      </VStack>

      <VStack
        alignment="leading"
        spacing={8}
        padding={12}
        frame={{ width: innerW }}
        background={tileBg}
        overlay={ringStroke(14, borderColor, 0.7)}
        clipShape={shape(14)}
      >
        <HStack spacing={0} frame={{ maxWidth: Infinity }} alignment="bottom">
          <VStack alignment="leading" spacing={2}>
            <Text font="caption2" foregroundStyle={faint}>
              累计收听
            </Text>
            <Text font="title2" fontWeight="bold" foregroundStyle={ink} lineLimit={1}>
              {fmtHM(t.seconds)}
            </Text>
          </VStack>
          <Spacer />
        </HStack>
        <HStack spacing={8} frame={{ maxWidth: Infinity }}>
          <MiniStat label="听过作品" value={`${t.workCount} 部`} ink={ink} faint={faint} />
          <MiniStat label="播放单集" value={`${t.trackCount} 轨`} ink={ink} faint={faint} />
          <MiniStat label="深夜占比" value={`${Math.round(t.nightRatio * 100)}%`} ink={ink} faint={faint} />
        </HStack>
      </VStack>

      <VStack alignment="leading" spacing={6} frame={{ width: innerW }}>
        <HStack spacing={0} frame={{ width: innerW }} alignment="center">
          <Text font="caption" fontWeight="semibold" foregroundStyle={ink}>
            24 小时节律
          </Text>
          <Spacer />
          <Text font="caption2" foregroundStyle={faint}>
            {`最常 ${hourLabel(t.peakHour)}:00`}
          </Text>
        </HStack>
        <HStack alignment="bottom" spacing={barGap} frame={{ width: innerW, height: barMaxH }}>
          {t.hours.map((s, h) => {
            const hh = Math.max(s > 0 ? 4 : 2, Math.round((s / maxHour) * barMaxH))
            const color = s > 0 ? periodColor(periodOfHour(h), accent) : emptyBar
            return (
              <Rectangle
                key={h}
                fill={color}
                frame={{ width: barW, height: hh }}
                clipShape={shape(2)}
              />
            )
          })}
        </HStack>
        <HStack spacing={0} frame={{ width: innerW }}>
          <Text font="caption2" foregroundStyle={faint}>{"00"}</Text>
          <Spacer />
          <Text font="caption2" foregroundStyle={faint}>{"06"}</Text>
          <Spacer />
          <Text font="caption2" foregroundStyle={faint}>{"12"}</Text>
          <Spacer />
          <Text font="caption2" foregroundStyle={faint}>{"18"}</Text>
          <Spacer />
          <Text font="caption2" foregroundStyle={faint}>{"23"}</Text>
        </HStack>
      </VStack>

      {rankItems.length > 0 ? (
        <VStack alignment="leading" spacing={6} frame={{ width: innerW }}>
          <Text font="caption" fontWeight="semibold" foregroundStyle={ink}>
            {rankLabel}
          </Text>
          <VStack spacing={5} frame={{ width: innerW }}>
            {rankItems.slice(0, 3).map((item, i) => {
              const c = toneColors(rankIsVa ? cvTone(item.name) : circleTone(item.name), dark)
              return (
                <HStack
                  key={item.name}
                  spacing={8}
                  padding={{ horizontal: 10, vertical: 7 }}
                  frame={{ width: innerW }}
                  background={tileBg}
                  clipShape={shape(10)}
                  alignment="center"
                >
                  <ZStack frame={{ width: 20, height: 20 }} background={c.bg} clipShape="circle">
                    <Text font="caption2" fontWeight="bold" foregroundStyle={c.fg}>
                      {String(i + 1)}
                    </Text>
                  </ZStack>
                  <Text font="caption" fontWeight="medium" foregroundStyle={ink} lineLimit={1} frame={{ maxWidth: Infinity, alignment: "leading" }}>
                    {item.name}
                  </Text>
                  <Text font="caption2" foregroundStyle={sub} lineLimit={1}>
                    {fmtCompact(item.seconds)}
                  </Text>
                </HStack>
              )
            })}
          </VStack>
        </VStack>
      ) : null}

      {tagRows.length > 0 ? (
        <VStack alignment="leading" spacing={6} frame={{ width: innerW }}>
          <Text font="caption" fontWeight="semibold" foregroundStyle={ink}>
            口味标签
          </Text>
          <VStack spacing={6} frame={{ width: innerW }}>
            {tagRows.map((row, ri) => (
              <HStack key={ri} spacing={6} frame={{ width: innerW }}>
                {row.map((tag) => {
                  const c = toneColors(tagTone(tag.name), dark)
                  return (
                    <HStack
                      key={tag.name}
                      spacing={4}
                      padding={{ horizontal: 9, vertical: 5 }}
                      background={c.bg}
                      clipShape="capsule"
                      frame={{ maxWidth: Infinity }}
                    >
                      <Text
                        font="caption2"
                        fontWeight="semibold"
                        foregroundStyle={c.fg}
                        lineLimit={1}
                        frame={{ maxWidth: Infinity, alignment: "leading" }}
                      >
                        {tag.name}
                      </Text>
                      <Text font="caption2" foregroundStyle={c.fg} opacity={0.72} lineLimit={1}>
                        {fmtCompact(tag.seconds)}
                      </Text>
                    </HStack>
                  )
                })}
                {row.length === 1 ? <Spacer /> : null}
              </HStack>
            ))}
          </VStack>
        </VStack>
      ) : null}

      {featuredTitle.length > 0 ? (
        <HStack
          spacing={10}
          padding={9}
          frame={{ width: innerW }}
          background={tileBg}
          overlay={ringStroke(12, borderColor, 0.7)}
          clipShape={shape(12)}
          alignment="center"
        >
          {cover != null ? (
            <Image
              image={cover}
              resizable
              aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
              frame={{ width: 48, height: 36 }}
              clipShape={shape(7)}
            />
          ) : featuredUrl.length > 0 ? (
            <Image
              imageUrl={featuredUrl}
              resizable
              aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
              frame={{ width: 48, height: 36 }}
              clipShape={shape(7)}
              placeholder={<Rectangle fill={emptyBar} frame={{ width: 48, height: 36 }} />}
            />
          ) : (
            <ZStack frame={{ width: 48, height: 36 }} background={accentSoft} clipShape={shape(7)}>
              <Image systemName="waveform" font="caption" foregroundStyle={accent} />
            </ZStack>
          )}
          <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
            <Text font="caption2" foregroundStyle={faint}>
              {topWork != null ? "最常陪伴的作品" : "最常循环的单集"}
            </Text>
            <Text font="caption" fontWeight="semibold" foregroundStyle={ink} lineLimit={1}>
              {featuredTitle}
            </Text>
            {featuredMeta.length > 0 ? (
              <Text font="caption2" foregroundStyle={sub} lineLimit={1}>
                {featuredMeta}
              </Text>
            ) : null}
          </VStack>
        </HStack>
      ) : null}

      <Rectangle fill={borderColor} frame={{ width: innerW, height: 0.5 }} />

      <HStack spacing={8} frame={{ width: innerW }} alignment="center">
        <ZStack frame={{ width: 20, height: 20 }} background={accent} clipShape="circle">
          <Text font="caption2" fontWeight="bold" foregroundStyle="#FFFFFF">
            A
          </Text>
        </ZStack>
        <Text font="caption" fontWeight="semibold" foregroundStyle={sub}>
          ASMR One
        </Text>
        <Spacer />
        <Text font="caption2" foregroundStyle={faint}>
          {`${t.playCount} 次播放`}
        </Text>
      </HStack>
    </VStack>
  )
}

function MiniStat({ label, value, ink, faint }: { label: string; value: string; ink: Color; faint: Color }) {
  return (
    <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
      <Text font="caption2" foregroundStyle={faint} lineLimit={1}>
        {label}
      </Text>
      <Text font="footnote" fontWeight="bold" foregroundStyle={ink} lineLimit={1}>
        {value}
      </Text>
    </VStack>
  )
}

export function StatsShareSheet() {
  const T = usePalette()
  const dismiss = Navigation.useDismiss()
  const [variant, setVariant] = useState<ReportVariant>("midnight")
  const [cover, setCover] = useState<UIImage | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const t = totals()
  const persona = listeningPersona()
  const vas = topVas(3)
  const circles = topCircles(3)
  const tags = topTags(6)
  const topWork = topWorks(1)[0]
  const topLoop = topLoops(1)[0]
  const coverUrl = topWork?.cover || topLoop?.cover || ""

  useEffect(() => {
    if (coverUrl.length === 0) return
    let alive = true
    UIImage.fromURL(coverUrl).then((u) => {
      if (alive && u != null) setCover(u)
    })
    return () => {
      alive = false
    }
  }, [coverUrl])

  const cardW = Math.min(370, Device.screen.width - 44)
  const renderCard = () => (
    <StatsReportCard
      variant={variant}
      width={cardW}
      t={t}
      persona={persona}
      vas={vas}
      circles={circles}
      tags={tags}
      topWork={topWork}
      topLoop={topLoop}
      cover={cover ?? undefined}
    />
  )

  async function save() {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const data = await ImageRenderer.toPNGData(renderCard(), { scale: 3, opaque: true })
      const fileName = `ASMR-One-Report-${Date.now()}.png`
      if (isMac) {
        const dir = (FileManager as any).downloadsDirectory ?? FileManager.documentsDirectory
        const path = `${dir}/${fileName}`
        await FileManager.writeAsData(path, data)
        setMsg(`已存到 ${path}`)
        setBusy(false)
        return
      }
      const ok = await Photos.savePhoto(data, { fileName })
      setMsg(ok ? "存进相册了" : "没存成，去设置里看看相册权限")
    } catch {
      setMsg("导出失败了")
    }
    setBusy(false)
  }

  async function share() {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const img = await ImageRenderer.toUIImage(renderCard(), { scale: 3, opaque: true })
      await ShareSheet.present([img])
    } catch {
      setMsg("导出失败了")
    }
    setBusy(false)
  }

  return (
    <NavigationStack navigationBarVisibility="hidden" navigationBarBackButtonHidden>
      <VStack
        spacing={0}
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
        background={T.bg}
        safeAreaPadding={{ top: true, bottom: true }}
      >
        <HStack spacing={0} padding={{ horizontal: 16, vertical: 6 }} frame={{ maxWidth: Infinity }}>
          <ZStack
            frame={{ width: 34, height: 34 }}
            background={T.rowBg}
            clipShape="circle"
            contentShape="circle"
            onTapGesture={() => dismiss()}
          >
            <Image systemName="xmark" font="footnote" fontWeight="bold" foregroundStyle={T.text} />
          </ZStack>
          <Spacer />
          <Text font="headline" fontWeight="semibold" foregroundStyle={T.text}>
            分享收听报告
          </Text>
          <Spacer />
          <ZStack frame={{ width: 34, height: 34 }} />
        </HStack>

        <ScrollView>
          <VStack
            spacing={14}
            padding={{ horizontal: 16, top: 10, bottom: 20 }}
            frame={{ maxWidth: Infinity }}
          >
            <HStack spacing={8} padding={{ top: 4 }} frame={{ maxWidth: Infinity }}>
              {VARIANTS.map((v) => (
                <ZStack
                  key={v.key}
                  padding={{ horizontal: 14, vertical: 7 }}
                  frame={{ height: 32 }}
                  background={variant === v.key ? T.accent : T.rowBg}
                  clipShape="capsule"
                  contentShape="capsule"
                  onTapGesture={() => setVariant(v.key)}
                >
                  <Text
                    font="footnote"
                    fontWeight="semibold"
                    foregroundStyle={variant === v.key ? T.onAccent : T.subText}
                  >
                    {v.label}
                  </Text>
                </ZStack>
              ))}
              <Spacer />
            </HStack>

            {renderCard()}

            {msg != null ? (
              <Text font="footnote" foregroundStyle={T.subText}>
                {msg}
              </Text>
            ) : null}
          </VStack>
        </ScrollView>

        <HStack spacing={10} padding={{ horizontal: 16, bottom: 12 }} frame={{ maxWidth: Infinity }}>
          <ActionPill
            label={isMac ? "保存到下载文件夹" : "保存图片"}
            bg={T.accent}
            text={T.onAccent}
            disabled={busy}
            onTap={save}
          />
          <ActionPill label="分享" bg={T.rowBg} text={T.text} disabled={busy} onTap={share} />
        </HStack>
      </VStack>
    </NavigationStack>
  )
}

function ActionPill({
  label,
  bg,
  text,
  disabled,
  onTap,
}: {
  label: string
  bg: Color
  text: Color
  disabled: boolean
  onTap: () => void
}) {
  return (
    <ZStack
      frame={{ maxWidth: Infinity, height: 46 }}
      contentShape="rect"
      onTapGesture={disabled ? undefined : onTap}
    >
      <Rectangle fill={bg} clipShape="capsule" />
      <Text
        font="headline"
        fontWeight="semibold"
        foregroundStyle={text}
        opacity={disabled ? 0.5 : 1}
      >
        {label}
      </Text>
    </ZStack>
  )
}
