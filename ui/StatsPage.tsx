import {
  Chart,
  DonutChart,
  GeometryReader,
  HStack,
  Image,
  LazyVGrid,
  NavigationLink,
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
import type { Work } from "../lib/api"
import { circleTone, cvTone, tagTone, toneColors } from "../lib/palette"
import {
  computePersona,
  donutSlices,
  fmtCompact,
  fmtHM,
  hourLabel,
  periodBreakdown,
  periodOfHour,
  topCircles,
  topLoops,
  topTags,
  topVas,
  topWorks,
  totals,
} from "../lib/stats"
import type { DonutSlice, PeriodKey, PeriodStat } from "../lib/stats"
import type { ListenRecord } from "../lib/store"
import { library } from "../lib/store"
import { present } from "../lib/platform"
import { glass, shape, usePalette } from "../lib/theme"
import {
  AmbientBackdrop,
  EmptyState,
  GroupLabel,
  LIFT,
  ListCard,
  PageHeader,
  SegmentedBar,
  SettingsColumn,
  glassRim,
  ringStroke,
} from "./parts"
import { StatsShareSheet } from "./StatsShareSheet"
import { TagPage } from "./TagPage"
import { WorkDetail } from "./WorkDetail"

const BAR_H = 88

type PodiumTab = "loops" | "works"
type TasteTab = "tag" | "cv" | "circle"

function periodColor(key: PeriodKey, accent: Color): Color {
  if (key === "morning") return "#F6AD55"
  if (key === "day") return "#38B2AC"
  if (key === "evening") return "#9F7AEA"
  return accent
}

function medalColor(index: number): Color {
  if (index === 0) return "#F5B731"
  if (index === 1) return "#94A3B8"
  return "#CD8554"
}

/** 用收听记录拼出作品对象，缓存里有真身就用真身。 */
function workOf(rec: ListenRecord): Work {
  const hit = library.cachedWorks.find((w) => w.id === rec.workId)
  if (hit != null) return hit
  return {
    id: rec.workId,
    title: rec.workTitle,
    circle: rec.circle,
    vas: rec.vas,
    tags: rec.tags,
    duration: 0,
    nsfw: false,
    rate: 0,
    rateCount: 0,
    dlCount: 0,
    release: "",
    cover: rec.cover,
    thumb: rec.cover,
    samCover: rec.cover,
  }
}

/** 一条按实际宽度算的比例条。外层宽度由固定高度 VStack 内的 GeometryReader 量。 */
function RatioBar({ ratio, color }: { ratio: number; color: Color }) {
  const T = usePalette()
  const w = Math.max(0, Math.min(1, ratio))
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity, height: 5 }}>
      <GeometryReader>
        {(p) => (
          <HStack
            spacing={0}
            frame={{ width: p.size.width, height: 5, alignment: "leading" }}
            background={T.rowBgHi}
            clipShape="capsule"
          >
            <Rectangle fill={color} frame={{ width: Math.max(4, p.size.width * w), height: 5 }} clipShape="capsule" />
          </HStack>
        )}
      </GeometryReader>
    </VStack>
  )
}

/** 四时段彩色比例条。 */
function PeriodBar({ periods, accent }: { periods: PeriodStat[]; accent: Color }) {
  const T = usePalette()
  const active = periods.filter((p) => p.seconds > 0)
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity, height: 8 }}>
      <GeometryReader>
        {(p) => {
          const totalW = Math.max(0, p.size.width)
          const sumSec = active.reduce((acc, item) => acc + item.seconds, 0)
          return (
            <HStack
              spacing={0}
              frame={{ width: totalW, height: 8, alignment: "leading" }}
              background={T.rowBgHi}
              clipShape="capsule"
            >
              {active.map((item) => {
                const segW = sumSec > 0 ? Math.max(3, (item.seconds / sumSec) * totalW) : 0
                return (
                  <Rectangle
                    key={item.key}
                    fill={periodColor(item.key, accent)}
                    frame={{ width: segW, height: 8 }}
                  />
                )
              })}
            </HStack>
          )
        }}
      </GeometryReader>
    </VStack>
  )
}

/** 24 小时可交互柱状图。轻点任意柱子可查看该小时收听明细。 */
function HourBars({
  hours,
  selectedHour,
  peakHour,
  onSelect,
}: {
  hours: number[]
  selectedHour: number | null
  peakHour: number
  onSelect: (h: number) => void
}) {
  const T = usePalette()
  const max = Math.max(1, ...hours)
  return (
    <HStack
      alignment="bottom"
      spacing={2}
      frame={{ maxWidth: Infinity, height: BAR_H + 10 }}
      animation={{ animation: Animation.spring({ duration: 0.32, bounce: 0.14 }), value: selectedHour ?? -1 }}
    >
      {hours.map((s, h) => {
        const hh = Math.max(s > 0 ? 5 : 2, Math.round((s / max) * BAR_H))
        const color = s > 0 ? periodColor(periodOfHour(h), T.accent) : T.rowBgHi
        const isSelected = selectedHour === h
        const showDot = selectedHour != null ? isSelected : h === peakHour && s > 0
        const dimmed = selectedHour != null && !isSelected
        return (
          <VStack
            key={h}
            alignment="center"
            spacing={3}
            frame={{ maxWidth: Infinity, height: BAR_H + 10, alignment: "bottom" }}
            contentShape="rect"
            onTapGesture={() => onSelect(h)}
          >
            {showDot ? (
              <Rectangle
                fill={color}
                frame={{ width: 4, height: 4 }}
                clipShape="circle"
                opacity={selectedHour != null ? 1 : 0.7}
              />
            ) : (
              <ZStack frame={{ width: 4, height: 4 }} />
            )}
            <Rectangle
              fill={color}
              frame={{ maxWidth: Infinity, height: hh }}
              clipShape={shape(3)}
              opacity={dimmed ? 0.35 : 1}
            />
          </VStack>
        )
      })}
    </HStack>
  )
}

function KpiTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  const T = usePalette()
  return (
    <VStack
      alignment="leading"
      spacing={3}
      padding={{ horizontal: 12, vertical: 10 }}
      frame={{ maxWidth: Infinity, alignment: "leading" }}
      background={T.rowBg}
      overlay={ringStroke(12, T.border, 0.5)}
      clipShape={shape(12)}
    >
      <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
        {label}
      </Text>
      <Text font="title3" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
        {value}
      </Text>
      <Text font="caption2" foregroundStyle={T.sub} lineLimit={1}>
        {sub}
      </Text>
    </VStack>
  )
}

export function StatsPage() {
  const T = usePalette()
  const dark = T.scheme === "dark"

  const [, setTick] = useState(0)
  const [selectedHour, setSelectedHour] = useState<number | null>(null)
  const [podiumTab, setPodiumTab] = useState<PodiumTab>("loops")
  const [tasteTab, setTasteTab] = useState<TasteTab>("tag")

  useEffect(() => {
    return library.subscribe(() => setTick((n) => n + 1))
  }, [])

  const t = totals()
  const loops = topLoops(3)
  const works = topWorks(3)
  const circles = topCircles(10)
  const vas = topVas(10)
  const tags = topTags(16)
  const periods = periodBreakdown(t.hours)
  const persona = computePersona(t, tags, vas, circles, loops)

  const tasteBuckets = tasteTab === "tag" ? tags : tasteTab === "cv" ? vas : circles
  const slices = donutSlices(tasteBuckets, 5)
  const sliceColor = (s: DonutSlice): Color => {
    if (s.isOther) return T.rowBgHi
    const tone = tasteTab === "tag" ? tagTone(s.name) : tasteTab === "cv" ? cvTone(s.name) : circleTone(s.name)
    return toneColors(tone, dark).fg
  }

  const maxVa = Math.max(1, vas.length > 0 ? vas[0].seconds : 1)
  const maxCircle = Math.max(1, circles.length > 0 ? circles[0].seconds : 1)
  const tagTotal = Math.max(
    1,
    tags.reduce((acc, b) => acc + Math.max(0, b.seconds), 0),
  )

  const activeHourInfo =
    selectedHour != null
      ? `${hourLabel(selectedHour)}:00–${hourLabel((selectedHour + 1) % 24)}:00 · ${fmtHM(t.hours[selectedHour] ?? 0)} (${Math.round(((t.hours[selectedHour] ?? 0) / Math.max(1, t.seconds)) * 100)}%)`
      : `高峰 ${hourLabel(t.peakHour)}:00 · ${fmtCompact(t.peakSeconds)}`

  const shareTrailing =
    t.seconds > 0 ? (
      <ZStack
        frame={{ width: 36, height: 36 }}
        glassEffect={glass(18)}
        background={T.glassTint}
        overlay={glassRim("circle", T, 0.85)}
        mask={<Rectangle fill="#FFFFFF" clipShape={shape(18)} />}
        clipShape="circle"
        shadow={LIFT}
        contentShape="circle"
        onTapGesture={() => present({ element: <StatsShareSheet /> })}
      >
        <Image systemName="square.and.arrow.up" font="callout" fontWeight="semibold" foregroundStyle={T.text} />
      </ZStack>
    ) : undefined

  return (
    <ScrollView navigationBarVisibility="hidden" background={<AmbientBackdrop />}>
      <SettingsColumn padBottom={60} spacing={12}>
        <PageHeader title="收听报告" back trailing={shareTrailing} />

        {t.seconds <= 0 ? (
          <EmptyState icon="waveform" text="还没有收听记录。放一轨，这里就有了。" />
        ) : (
          <>
            {/* 1. 听觉画像 Hero 卡 */}
            <VStack
              alignment="leading"
              spacing={12}
              padding={16}
              frame={{ maxWidth: Infinity }}
              background={{
                colors: [T.accentSoft, T.card],
                startPoint: "topLeading",
                endPoint: "bottomTrailing",
              }}
              overlay={glassRim(20, T, 0.85)}
              clipShape={shape(20)}
            >
              <HStack spacing={12} alignment="center" frame={{ maxWidth: Infinity }}>
                <ZStack
                  frame={{ width: 44, height: 44 }}
                  background={T.accent}
                  clipShape={shape(13)}
                >
                  <Image
                    systemName={persona.icon}
                    font="title3"
                    fontWeight="semibold"
                    foregroundStyle={T.onAccent}
                  />
                </ZStack>
                <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity, alignment: "leading" }}>
                  <Text font="title2" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                    {persona.title}
                  </Text>
                  <Text
                    font="caption2"
                    fontWeight="semibold"
                    foregroundStyle={T.accentText}
                    padding={{ horizontal: 8, vertical: 2.5 }}
                    background={T.accentSoft}
                    clipShape="capsule"
                    lineLimit={1}
                  >
                    {persona.badge}
                  </Text>
                </VStack>
              </HStack>

              <Text
                font="subheadline"
                foregroundStyle={T.subText}
                multilineTextAlignment="leading"
                frame={{ maxWidth: Infinity, alignment: "leading" }}
              >
                {persona.summary}
              </Text>

              {persona.highlights.length > 0 ? (
                <ScrollView axes="horizontal" scrollIndicator="hidden">
                  <HStack spacing={6}>
                    {persona.highlights.map((chip) => (
                      <Text
                        key={chip}
                        font="caption2"
                        fontWeight="medium"
                        foregroundStyle={T.subText}
                        padding={{ horizontal: 10, vertical: 5 }}
                        background={T.rowBg}
                        overlay={ringStroke("capsule", T.border, 0.5)}
                        clipShape="capsule"
                        lineLimit={1}
                      >
                        {chip}
                      </Text>
                    ))}
                  </HStack>
                </ScrollView>
              ) : null}

              <LazyVGrid
                columns={[
                  { size: { type: "flexible" }, spacing: 8 },
                  { size: { type: "flexible" }, spacing: 8 },
                ]}
                spacing={8}
              >
                <KpiTile label="累计收听" value={fmtCompact(t.seconds)} sub={fmtHM(t.seconds)} />
                <KpiTile
                  label="听过作品"
                  value={`${t.workCount} 部`}
                  sub={`最爱社团 ${circles[0]?.name ?? "—"}`}
                />
                <KpiTile
                  label="播放单集"
                  value={`${t.trackCount} 轨`}
                  sub={`平均每部 ${(t.trackCount / Math.max(1, t.workCount)).toFixed(1)} 轨`}
                />
                <KpiTile
                  label="累计播放"
                  value={`${t.playCount} 次`}
                  sub={`深夜占比 ${Math.round(t.nightRatio * 100)}%`}
                />
              </LazyVGrid>
            </VStack>

            {/* 2. 可交互 24 小时节律 & 四时段分布 */}
            <VStack
              alignment="leading"
              spacing={12}
              padding={16}
              frame={{ maxWidth: Infinity }}
              background={T.card}
              overlay={glassRim(18, T, 0.85)}
              clipShape={shape(18)}
            >
              <HStack spacing={8} alignment="center" frame={{ maxWidth: Infinity }}>
                <Text font="headline" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                  24 小时节律
                </Text>
                <Spacer />
                <Text
                  font="caption2"
                  fontWeight="semibold"
                  foregroundStyle={selectedHour != null ? T.accentText : T.sub}
                  padding={{ horizontal: 8, vertical: 3.5 }}
                  background={selectedHour != null ? T.accentSoft : T.rowBg}
                  clipShape="capsule"
                  lineLimit={1}
                >
                  {activeHourInfo}
                </Text>
              </HStack>

              <HourBars
                hours={t.hours}
                selectedHour={selectedHour}
                peakHour={t.peakHour}
                onSelect={(h) => setSelectedHour((prev) => (prev === h ? null : h))}
              />

              <VStack spacing={4} frame={{ maxWidth: Infinity }}>
                <HStack spacing={0} frame={{ maxWidth: Infinity }}>
                  <Text font="caption2" foregroundStyle={T.faint}>{"00"}</Text>
                  <Spacer />
                  <Text font="caption2" foregroundStyle={T.faint}>{"06"}</Text>
                  <Spacer />
                  <Text font="caption2" foregroundStyle={T.faint}>{"12"}</Text>
                  <Spacer />
                  <Text font="caption2" foregroundStyle={T.faint}>{"18"}</Text>
                  <Spacer />
                  <Text font="caption2" foregroundStyle={T.faint}>{"23"}</Text>
                </HStack>
                <Text
                  font="caption2"
                  foregroundStyle={T.faint}
                  frame={{ maxWidth: Infinity, alignment: "leading" }}
                >
                  轻点柱状图可查看单小时收听明细
                </Text>
              </VStack>

              <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />

              <PeriodBar periods={periods} accent={T.accent} />

              <LazyVGrid
                columns={[
                  { size: { type: "flexible" }, spacing: 10 },
                  { size: { type: "flexible" }, spacing: 10 },
                ]}
                spacing={8}
              >
                {periods.map((p) => {
                  const color = periodColor(p.key, T.accent)
                  return (
                    <HStack key={p.key} spacing={6} alignment="center" frame={{ maxWidth: Infinity }}>
                      <Rectangle fill={color} frame={{ width: 8, height: 8 }} clipShape="circle" />
                      <Text font="caption" foregroundStyle={T.text} lineLimit={1}>
                        {`${p.label} ${p.range}`}
                      </Text>
                      <Spacer />
                      <Text font="caption2" fontWeight="semibold" foregroundStyle={T.sub} lineLimit={1}>
                        {`${Math.round(p.ratio * 100)}%`}
                      </Text>
                      <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                        {fmtCompact(p.seconds)}
                      </Text>
                    </HStack>
                  )
                })}
              </LazyVGrid>
            </VStack>

            {/* 3. 最常听 Top 3 封面榜单 */}
            {loops.length > 0 || works.length > 0 ? (
              <>
                <HStack spacing={8} padding={{ horizontal: 4, top: 6 }} alignment="center" frame={{ maxWidth: Infinity }}>
                  <Text font="footnote" fontWeight="semibold" foregroundStyle={T.sub}>
                    最常听
                  </Text>
                  <Spacer />
                  <VStack frame={{ width: 170 }}>
                    <SegmentedBar
                      compact
                      items={[
                        { key: "loops", label: "单曲循环" },
                        { key: "works", label: "作品时长" },
                      ]}
                      value={podiumTab}
                      onChange={(k) => setPodiumTab(k as PodiumTab)}
                    />
                  </VStack>
                </HStack>

                <VStack
                  spacing={0}
                  frame={{ maxWidth: Infinity }}
                  animation={{ animation: Animation.smooth({ duration: 0.24 }), value: podiumTab }}
                >
                <ListCard>
                  {podiumTab === "loops"
                    ? loops.map((rec, i) => (
                        <VStack key={rec.key} spacing={0} frame={{ maxWidth: Infinity }}>
                          <NavigationLink destination={<WorkDetail work={workOf(rec)} />} buttonStyle="plain">
                            <HStack
                              spacing={10}
                              padding={{ horizontal: 14, vertical: 11 }}
                              frame={{ maxWidth: Infinity }}
                              alignment="center"
                              contentShape="rect"
                            >
                              <ZStack
                                frame={{ width: 22, height: 22 }}
                                background={medalColor(i)}
                                clipShape="circle"
                              >
                                <Text font="caption2" fontWeight="bold" foregroundStyle="#FFFFFF">
                                  {String(i + 1)}
                                </Text>
                              </ZStack>
                              <Image
                                imageUrl={rec.cover}
                                resizable
                                scaleToFill
                                aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                                frame={{ width: 60, height: 45 }}
                                clipShape={shape(8)}
                                mask={<Rectangle fill="#FFFFFF" clipShape={shape(8)} />}
                                placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: 60, height: 45 }} />}
                              />
                              <VStack
                                alignment="leading"
                                spacing={3}
                                frame={{ maxWidth: Infinity, alignment: "leading" }}
                              >
                                <Text font="subheadline" fontWeight="semibold" lineLimit={1} foregroundStyle={T.text}>
                                  {rec.trackTitle}
                                </Text>
                                <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                                  {`${rec.workTitle} · 播放 ${rec.plays} 次`}
                                </Text>
                              </VStack>
                              <Text font="footnote" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                                {fmtCompact(rec.seconds)}
                              </Text>
                              <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
                            </HStack>
                          </NavigationLink>
                          {i === loops.length - 1 ? null : (
                            <Rectangle
                              fill={T.border}
                              frame={{ maxWidth: "infinity", height: 0.5 }}
                              padding={{ leading: 106 }}
                            />
                          )}
                        </VStack>
                      ))
                    : works.map((w, i) => (
                        <VStack key={w.workId} spacing={0} frame={{ maxWidth: Infinity }}>
                          <NavigationLink destination={<WorkDetail work={workOf(w.record)} />} buttonStyle="plain">
                            <HStack
                              spacing={10}
                              padding={{ horizontal: 14, vertical: 11 }}
                              frame={{ maxWidth: Infinity }}
                              alignment="center"
                              contentShape="rect"
                            >
                              <ZStack
                                frame={{ width: 22, height: 22 }}
                                background={medalColor(i)}
                                clipShape="circle"
                              >
                                <Text font="caption2" fontWeight="bold" foregroundStyle="#FFFFFF">
                                  {String(i + 1)}
                                </Text>
                              </ZStack>
                              <Image
                                imageUrl={w.cover}
                                resizable
                                scaleToFill
                                aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                                frame={{ width: 60, height: 45 }}
                                clipShape={shape(8)}
                                mask={<Rectangle fill="#FFFFFF" clipShape={shape(8)} />}
                                placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: 60, height: 45 }} />}
                              />
                              <VStack
                                alignment="leading"
                                spacing={3}
                                frame={{ maxWidth: Infinity, alignment: "leading" }}
                              >
                                <Text font="subheadline" fontWeight="semibold" lineLimit={1} foregroundStyle={T.text}>
                                  {w.workTitle}
                                </Text>
                                <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                                  {`${w.circle || "未知社团"} · ${w.tracks} 轨 · 播放 ${w.plays} 次`}
                                </Text>
                              </VStack>
                              <Text font="footnote" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                                {fmtCompact(w.seconds)}
                              </Text>
                              <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
                            </HStack>
                          </NavigationLink>
                          {i === works.length - 1 ? null : (
                            <Rectangle
                              fill={T.border}
                              frame={{ maxWidth: "infinity", height: 0.5 }}
                              padding={{ leading: 106 }}
                            />
                          )}
                        </VStack>
                      ))}
                </ListCard>
                </VStack>
              </>
            ) : null}

            {/* 4. 口味分布（分段切换 + 原生 DonutChart） */}
            {tags.length > 0 || vas.length > 0 || circles.length > 0 ? (
              <>
                <GroupLabel text="口味分布" />
                <SegmentedBar
                  items={[
                    { key: "tag", label: "标签" },
                    { key: "cv", label: "声优" },
                    { key: "circle", label: "社团" },
                  ]}
                  value={tasteTab}
                  onChange={(k) => setTasteTab(k as TasteTab)}
                />

                <VStack
                  alignment="leading"
                  spacing={14}
                  padding={14}
                  frame={{ maxWidth: Infinity }}
                  background={T.card}
                  overlay={glassRim(18, T, 0.85)}
                  clipShape={shape(18)}
                >
                  {slices.length > 0 ? (
                    <>
                      <HStack spacing={16} alignment="center" frame={{ maxWidth: Infinity }}>
                        <ZStack frame={{ width: 128, height: 128 }}>
                          <Chart chartLegend="hidden" frame={{ width: 128, height: 128 }}>
                            <DonutChart
                              marks={slices.map((s) => ({
                                category: s.name,
                                value: s.seconds,
                                innerRadius: { type: "ratio" as const, value: 0.62 },
                                angularInset: 2,
                                cornerRadius: 4,
                                foregroundStyle: sliceColor(s),
                              }))}
                            />
                          </Chart>
                          <VStack spacing={1} allowsHitTesting={false}>
                            <Text font="title3" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                              {`${slices[0].percent}%`}
                            </Text>
                            <Text
                              font="caption2"
                              foregroundStyle={T.faint}
                              lineLimit={1}
                              frame={{ maxWidth: 68 }}
                              multilineTextAlignment="center"
                            >
                              {slices[0].name}
                            </Text>
                          </VStack>
                        </ZStack>

                        <VStack alignment="leading" spacing={7} frame={{ maxWidth: Infinity }}>
                          {slices.map((s) => (
                            <HStack key={s.name} spacing={7} alignment="center" frame={{ maxWidth: Infinity }}>
                              <Rectangle fill={sliceColor(s)} frame={{ width: 8, height: 8 }} clipShape="circle" />
                              <Text
                                font="caption"
                                foregroundStyle={T.text}
                                lineLimit={1}
                                frame={{ maxWidth: Infinity, alignment: "leading" }}
                              >
                                {s.name}
                              </Text>
                              <Text font="footnote" fontWeight="semibold" foregroundStyle={T.sub} lineLimit={1}>
                                {`${s.percent}%`}
                              </Text>
                            </HStack>
                          ))}
                        </VStack>
                      </HStack>

                      <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
                    </>
                  ) : null}

                  <VStack
                    spacing={0}
                    frame={{ maxWidth: Infinity }}
                    animation={{ animation: Animation.smooth({ duration: 0.26 }), value: tasteTab }}
                  >
                  {tasteTab === "tag" ? (
                    tags.length > 0 ? (
                      <LazyVGrid
                        key="taste-tag"
                        transition={Transition.opacity()}
                        columns={[
                          { size: { type: "flexible" }, spacing: 8 },
                          { size: { type: "flexible" }, spacing: 8 },
                        ]}
                        spacing={8}
                      >
                        {tags.map((tag) => {
                          const c = toneColors(tagTone(tag.name), dark)
                          const pct = Math.round((tag.seconds / tagTotal) * 100)
                          return (
                            <NavigationLink
                              key={tag.name}
                              destination={<TagPage kind="tag" value={tag.name} />}
                              buttonStyle="plain"
                            >
                              <HStack
                                spacing={6}
                                padding={{ horizontal: 11, vertical: 10 }}
                                background={c.bg}
                                clipShape={shape(10)}
                                frame={{ maxWidth: Infinity }}
                                contentShape="rect"
                              >
                                <Text
                                  font="caption"
                                  fontWeight="semibold"
                                  lineLimit={1}
                                  foregroundStyle={c.fg}
                                  frame={{ maxWidth: Infinity, alignment: "leading" }}
                                >
                                  {tag.name}
                                </Text>
                                <Text font="caption2" foregroundStyle={c.fg} opacity={0.72} lineLimit={1}>
                                  {`${fmtCompact(tag.seconds)} · ${pct}%`}
                                </Text>
                              </HStack>
                            </NavigationLink>
                          )
                        })}
                      </LazyVGrid>
                    ) : (
                      <Text font="footnote" foregroundStyle={T.faint} frame={{ maxWidth: Infinity }}>
                        暂无标签数据
                      </Text>
                    )
                  ) : tasteTab === "cv" ? (
                    vas.length > 0 ? (
                      <VStack key="taste-cv" spacing={0} frame={{ maxWidth: Infinity }} transition={Transition.opacity()}>
                        {vas.map((v, i) => {
                          const c = toneColors(cvTone(v.name), dark)
                          return (
                            <VStack key={v.name} spacing={0} frame={{ maxWidth: Infinity }}>
                              <NavigationLink destination={<TagPage kind="cv" value={v.name} />} buttonStyle="plain">
                                <VStack spacing={7} padding={{ vertical: 9 }} frame={{ maxWidth: Infinity }} contentShape="rect">
                                  <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
                                    <ZStack frame={{ width: 32, height: 32 }} background={c.bg} clipShape="circle">
                                      <Text font="footnote" fontWeight="bold" foregroundStyle={c.fg}>
                                        {v.name.slice(0, 1)}
                                      </Text>
                                    </ZStack>
                                    <VStack
                                      alignment="leading"
                                      spacing={2}
                                      frame={{ maxWidth: Infinity, alignment: "leading" }}
                                    >
                                      <Text font="body" fontWeight="medium" lineLimit={1} foregroundStyle={T.text}>
                                        {v.name}
                                      </Text>
                                      <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                                        {`${v.works} 部作品`}
                                      </Text>
                                    </VStack>
                                    <Text font="footnote" foregroundStyle={T.sub} lineLimit={1}>
                                      {fmtHM(v.seconds)}
                                    </Text>
                                    <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
                                  </HStack>
                                  <RatioBar ratio={v.seconds / maxVa} color={c.fg} />
                                </VStack>
                              </NavigationLink>
                              {i === vas.length - 1 ? null : (
                                <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
                              )}
                            </VStack>
                          )
                        })}
                      </VStack>
                    ) : (
                      <Text font="footnote" foregroundStyle={T.faint} frame={{ maxWidth: Infinity }}>
                        暂无声优数据
                      </Text>
                    )
                  ) : circles.length > 0 ? (
                    <VStack key="taste-circle" spacing={0} frame={{ maxWidth: Infinity }} transition={Transition.opacity()}>
                      {circles.map((item, i) => {
                        const c = toneColors(circleTone(item.name), dark)
                        return (
                          <VStack key={item.name} spacing={0} frame={{ maxWidth: Infinity }}>
                            <NavigationLink destination={<TagPage kind="circle" value={item.name} />} buttonStyle="plain">
                              <VStack spacing={7} padding={{ vertical: 9 }} frame={{ maxWidth: Infinity }} contentShape="rect">
                                <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
                                  <ZStack frame={{ width: 28, height: 28 }} background={c.bg} clipShape={shape(8)}>
                                    <Text font="caption" fontWeight="bold" foregroundStyle={c.fg}>
                                      {String(i + 1)}
                                    </Text>
                                  </ZStack>
                                  <VStack
                                    alignment="leading"
                                    spacing={2}
                                    frame={{ maxWidth: Infinity, alignment: "leading" }}
                                  >
                                    <Text font="body" fontWeight="medium" lineLimit={1} foregroundStyle={T.text}>
                                      {item.name}
                                    </Text>
                                    <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                                      {`${item.works} 部作品`}
                                    </Text>
                                  </VStack>
                                  <Text font="footnote" foregroundStyle={T.sub} lineLimit={1}>
                                    {fmtHM(item.seconds)}
                                  </Text>
                                  <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
                                </HStack>
                                <RatioBar ratio={item.seconds / maxCircle} color={c.fg} />
                              </VStack>
                            </NavigationLink>
                            {i === circles.length - 1 ? null : (
                              <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
                            )}
                          </VStack>
                        )
                      })}
                    </VStack>
                  ) : (
                    <Text font="footnote" foregroundStyle={T.faint} frame={{ maxWidth: Infinity }}>
                      暂无社团数据
                    </Text>
                  )}
                  </VStack>
                </VStack>
              </>
            ) : null}
          </>
        )}
      </SettingsColumn>
    </ScrollView>
  )
}
