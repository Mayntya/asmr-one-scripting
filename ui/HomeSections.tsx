import { Device, HStack, Image, NavigationLink, Rectangle, ScrollView, Spacer, Text, VStack, ZStack, useEffect, useState } from "scripting"
import { formatDuration, searchWorks, type Work } from "../lib/api"
import { loadMesh, meshFor, type Mesh } from "../lib/artwork"
import { circleTone, cvTone, tagTone, toneColors } from "../lib/palette"
import { isMac } from "../lib/platform"
import { markSetting } from "../lib/syncstamp"
import { shape, usePalette } from "../lib/theme"
import { TagPage } from "./TagPage"
import { WorkDetail } from "./WorkDetail"
import { ringStroke } from "./parts"

/* ---------------- 横向作品卡（4:3 封面，一排横滑用） ---------------- */

export const LANE_W = 208
export const LANE_H = isMac ? 252 : 228

export function LaneCard({ work, width = LANE_W }: { work: Work; width?: number }) {
  const T = usePalette()
  const h = Math.round((width * 3) / 4)
  return (
    <NavigationLink destination={<WorkDetail work={work} />} buttonStyle="plain">
      <VStack alignment="leading" spacing={7} frame={{ width }}>
        <ZStack
          frame={{ width, height: h }}
          alignment="bottomTrailing"
          mask={<Rectangle fill="#FFFFFF" clipShape={shape(16)} />}
        >
          <Image
            imageUrl={work.cover || work.thumb}
            resizable
            scaleToFill
            aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
            frame={{ width, height: h }}
            placeholder={<Rectangle fill={T.rowBgHi} frame={{ width, height: h }} />}
          />
          {work.duration > 0 || work.rate > 0 ? (
            <HStack spacing={0} padding={{ trailing: 8, bottom: 8 }}>
              <HStack
                spacing={5}
                padding={{ horizontal: 7, vertical: 3 }}
                background="rgba(0,0,0,0.62)"
                clipShape="capsule"
              >
                {work.rate > 0 ? (
                  <Text font="caption2" fontWeight="semibold" foregroundStyle="#FFD166">
                    {`★ ${work.rate.toFixed(1)}`}
                  </Text>
                ) : null}
                {work.duration > 0 ? (
                  <Text font="caption2" fontWeight="medium" foregroundStyle="rgba(255,255,255,0.92)">
                    {formatDuration(work.duration)}
                  </Text>
                ) : null}
              </HStack>
            </HStack>
          ) : null}
        </ZStack>
        <Text
          font="subheadline"
          fontWeight="semibold"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="leading"
          frame={{ width, alignment: "leading" }}
        >
          {work.title}
        </Text>
        <Text
          font="caption2"
          foregroundStyle={T.faint}
          lineLimit={1}
          multilineTextAlignment="leading"
          frame={{ width, alignment: "leading" }}
        >
          {work.vas[0] ?? work.circle}
        </Text>
      </VStack>
    </NavigationLink>
  )
}

/* ---------------- 主题集合（大图 + 三张小图） ---------------- */

export interface ThemeDef {
  title: string
  sub: string
  query: string
}

export const THEMES: ThemeDef[] = [
  { title: "女仆", sub: "メイド", query: "$tag:メイド$" },
  { title: "学生", sub: "学生", query: "$tag:学生$" },
  { title: "治愈", sub: "癒し", query: "$tag:癒し$" },
  { title: "掏耳", sub: "耳かき", query: "$tag:耳かき$" },
  { title: "舔耳", sub: "耳舐め", query: "$tag:耳舐め$" },
  { title: "姐姐", sub: "お姉さん", query: "$tag:お姉さん$" },
  { title: "妹妹", sub: "妹", query: "$tag:妹$" },
  { title: "病娇", sub: "ヤンデレ", query: "$tag:ヤンデレ$" },
  { title: "傲娇", sub: "ツンデレ", query: "$tag:ツンデレ$" },
  { title: "催眠", sub: "催眠", query: "$tag:催眠$" },
  { title: "护士", sub: "ナース", query: "$tag:ナース$" },
  { title: "巫女", sub: "巫女", query: "$tag:巫女$" },
  { title: "修女", sub: "シスター", query: "$tag:シスター$" },
  { title: "教师", sub: "女教師", query: "$tag:女教師$" },
  { title: "眼镜", sub: "メガネ", query: "$tag:メガネ$" },
  { title: "双马尾", sub: "ツインテール", query: "$tag:ツインテール$" },
  { title: "猫耳", sub: "猫耳", query: "$tag:猫耳$" },
  { title: "百合", sub: "百合", query: "$tag:百合$" },
  { title: "后宫", sub: "ハーレム", query: "$tag:ハーレム$" },
  { title: "亲吻", sub: "キス", query: "$tag:キス$" },
  { title: "逆推", sub: "逆レイプ", query: "$tag:逆レイプ$" },
  { title: "女装", sub: "女装", query: "$tag:女装$" },
  { title: "大小姐", sub: "お嬢様", query: "$tag:お嬢様$" },
  { title: "青梅", sub: "幼なじみ", query: "$tag:幼なじみ$" },
  { title: "方言", sub: "方言", query: "$tag:方言$" },
  { title: "人妻", sub: "人妻", query: "$tag:人妻$" },
  { title: "泳装", sub: "水着", query: "$tag:水着$" },
  { title: "责骂", sub: "言葉責め", query: "$tag:言葉責め$" },
  { title: "调教", sub: "調教", query: "$tag:調教$" },
  { title: "纯爱", sub: "純愛", query: "$tag:純愛$" },
  { title: "洗脑", sub: "洗脳", query: "$tag:洗脳$" },
  { title: "潮吹", sub: "潮吹き", query: "$tag:潮吹き$" },
  { title: "露出", sub: "露出", query: "$tag:露出$" },
  { title: "cosplay", sub: "コスプレ", query: "$tag:コスプレ$" },
  { title: "魔法少女", sub: "魔法少女", query: "$tag:魔法少女$" },
  { title: "中出", sub: "中出し", query: "$tag:中出し$" },
]

const RECENT_THEMES_KEY = "home.recentThemes"

function readRecentThemes(): string[] {
  try {
    return Storage.get<string[]>(RECENT_THEMES_KEY) ?? []
  } catch {
    return []
  }
}

/** 把刚用过的主题批量记到最前，下次先避开（单次写盘）。 */
function rememberThemes(titles: string[]) {
  if (titles.length === 0) return
  const uniq = Array.from(new Set(titles))
  const next = [...uniq, ...readRecentThemes().filter((x) => !uniq.includes(x))].slice(0, 10)
  try {
    Storage.set(RECENT_THEMES_KEY, next)
  } catch {}
  markSetting(RECENT_THEMES_KEY)
}

/** 洗牌整个主题池，凑够 count 组（各带主图 + 五张推荐）。 */
export interface ThemeSet {
  theme: ThemeDef
  works: Work[]
}

function shuffle<T>(list: T[]): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}

export async function pickThemes(
  count = 3,
  onProgress?: (partial: ThemeSet[]) => void,
  opts?: { fresh?: boolean }
): Promise<ThemeSet[]> {
  const recent = readRecentThemes()
  const freshList = THEMES.filter((t) => !recent.includes(t.title))
  const pool = shuffle(freshList.length >= count * 4 ? freshList : THEMES.slice())
  const picked: ThemeSet[] = []
  // 降低批并发到 2，并逐批回调 onProgress，避免抢占首屏并发且让专题卡渐进出现
  for (let i = 0; i < pool.length && picked.length < count; i += 2) {
    const batch = await Promise.all(
      pool.slice(i, i + 2).map(async (t) => {
        try {
          const r = await searchWorks(t.query, 1, "dl_count", 6, opts)
          return r.works.length >= 6 ? { theme: t, works: r.works } : null
        } catch {
          return null
        }
      })
    )
    let added = false
    for (const item of batch) {
      if (item != null && picked.length < count) {
        picked.push(item)
        added = true
      }
    }
    if (added && onProgress != null) {
      try {
        onProgress(picked.slice())
      } catch {}
    }
  }
  rememberThemes(picked.map((p) => p.theme.title))
  return picked
}

const BANNER_H = 178

export function ThemeBanner({ theme, works, width }: { theme: ThemeDef; works: Work[]; width?: number }) {
  const T = usePalette()
  const inner = width ?? Math.min(Device.screen.width, 560) - 32
  const pad = 10
  const railW = inner - pad * 2
  const cardW = Math.floor(railW * 0.38)
  const cardH = Math.round((cardW * 3) / 4)
  const hero = works[0]
  const heroUrl = hero == null ? "" : hero.cover || hero.thumb
  const meshUrl = hero == null ? "" : hero.thumb || hero.cover
  const [mesh, setMesh] = useState<Mesh>(() => meshFor(meshUrl))

  useEffect(() => {
    let alive = true
    setMesh(meshFor(meshUrl))
    loadMesh(meshUrl).then((m) => {
      if (alive) setMesh(m)
    })
    return () => {
      alive = false
    }
  }, [meshUrl])

  return (
    <ZStack
      frame={{ width: inner }}
      background={T.card}
      mask={<Rectangle fill="#FFFFFF" clipShape={shape(22)} />}
      alignment="top"
    >
      <Rectangle
        fill={mesh[0] as `#${string}`}
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
      />

      <VStack spacing={0} frame={{ width: inner, alignment: "top" }}>
        <NavigationLink destination={<TagPage kind="tag" value={theme.sub} />} buttonStyle="plain">
          <VStack frame={{ width: inner, height: BANNER_H }} spacing={0}>
            <ZStack
              frame={{ width: inner, height: BANNER_H }}
              mask={<Rectangle fill="#FFFFFF" />}
              alignment="bottomLeading"
            >
              {heroUrl.length > 0 ? (
                <Image
                  imageUrl={heroUrl}
                  resizable
                  scaleToFill
                  aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                  frame={{ width: inner, height: BANNER_H }}
                  placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: inner, height: BANNER_H }} />}
                />
              ) : (
                <Rectangle fill={T.rowBgHi} frame={{ width: inner, height: BANNER_H }} />
              )}
              <Rectangle
                fill={{
                  colors: ["rgba(0,0,0,0.10)", "rgba(0,0,0,0.52)", "rgba(0,0,0,0.94)"],
                  startPoint: "top",
                  endPoint: "bottom",
                }}
              />
              <VStack
                alignment="leading"
                spacing={3}
                padding={{ horizontal: 16, bottom: 15 }}
                frame={{ width: inner, alignment: "leading" }}
              >
                <Text font="caption2" fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.85)">
                  {`主题 · ${theme.sub}`}
                </Text>
                <Text font="title2" fontWeight="bold" foregroundStyle="#FFFFFF">
                  {`${theme.title}特集`}
                </Text>
              </VStack>
            </ZStack>
          </VStack>
        </NavigationLink>

        <VStack spacing={0} padding={{ horizontal: pad, top: pad, bottom: pad }} frame={{ width: inner, alignment: "leading" }}>
          <ScrollView axes="horizontal" frame={{ height: cardH + 26 }} mask={<Rectangle fill="#FFFFFF" />}>
            <HStack spacing={8} frame={{ alignment: "leading" }}>
              {works.slice(1, 6).map((w) => (
                <NavigationLink key={w.id} destination={<WorkDetail work={w} />} buttonStyle="plain">
                  <VStack alignment="leading" spacing={5} frame={{ width: cardW }}>
                    <Image
                      imageUrl={w.samCover || w.thumb || w.cover}
                      resizable
                      scaleToFill
                      aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                      frame={{ width: cardW, height: cardH }}
                      clipShape={shape(10)}
                      mask={<Rectangle fill="#FFFFFF" clipShape={shape(10)} />}
                      placeholder={<Rectangle fill="rgba(0,0,0,0.28)" frame={{ width: cardW, height: cardH }} />}
                    />
                    <Text
                      font="caption2"
                      foregroundStyle="rgba(255,255,255,0.9)"
                      lineLimit={1}
                      multilineTextAlignment="leading"
                      frame={{ width: cardW, alignment: "leading" }}
                    >
                      {w.vas[0] ?? w.circle}
                    </Text>
                  </VStack>
                </NavigationLink>
              ))}
            </HStack>
          </ScrollView>
        </VStack>
      </VStack>
    </ZStack>
  )
}

/* ---------------- 主题轮播（一排三组） ---------------- */

const RAIL_GAP = 12

/* Mac 上屏幕太宽，手机那张 528 宽的卡片两边会空一大片：改成按宽度平铺的多个主题方块。 */
export const MAC_TILE_H = 282
const MAC_HERO_H = 160
const MAC_MINI_H = 72
const MAC_MINI_GAP = 8

export function MacThemeTile({ set, width }: { set: ThemeSet; width: number }) {
  const T = usePalette()
  const { theme, works } = set
  const hero = works[0]
  const heroUrl = hero == null ? "" : hero.cover || hero.thumb
  const meshUrl = hero == null ? "" : hero.thumb || hero.cover
  const [mesh, setMesh] = useState<Mesh>(() => meshFor(meshUrl))

  useEffect(() => {
    let alive = true
    setMesh(meshFor(meshUrl))
    loadMesh(meshUrl).then((m) => {
      if (alive) setMesh(m)
    })
    return () => {
      alive = false
    }
  }, [meshUrl])

  // 小图按可用宽度排满：宽度够就多摆几张，不够就缩宽（高度固定）
  const inner = Math.max(120, width - 20)
  const maxCount = Math.max(1, works.length - 1)
  const want = Math.floor((inner + MAC_MINI_GAP) / 96)
  const count = Math.max(1, Math.min(maxCount, Math.max(3, want)))
  const shown = works.slice(1, 1 + count)
  const miniW = Math.floor((inner - (count - 1) * MAC_MINI_GAP) / count)

  return (
    <ZStack
      frame={{ width, height: MAC_TILE_H }}
      background={T.card}
      mask={<Rectangle fill="#FFFFFF" clipShape={shape(22)} />}
      alignment="top"
    >
      <Rectangle fill={mesh[0] as `#${string}`} frame={{ maxWidth: Infinity, maxHeight: Infinity }} />
      <VStack spacing={0} frame={{ width, height: MAC_TILE_H, alignment: "top" }}>
        <NavigationLink destination={<TagPage kind="tag" value={theme.sub} />} buttonStyle="plain">
          <ZStack
            frame={{ width, height: MAC_HERO_H }}
            mask={<Rectangle fill="#FFFFFF" />}
            alignment="bottomLeading"
          >
            {heroUrl.length > 0 ? (
              <Image
                imageUrl={heroUrl}
                resizable
                scaleToFill
                aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                frame={{ width, height: MAC_HERO_H }}
                placeholder={<Rectangle fill={T.rowBgHi} frame={{ width, height: MAC_HERO_H }} />}
              />
            ) : (
              <Rectangle fill={T.rowBgHi} frame={{ width, height: MAC_HERO_H }} />
            )}
            <Rectangle
              fill={{
                colors: ["rgba(0,0,0,0.08)", "rgba(0,0,0,0.46)", "rgba(0,0,0,0.92)"],
                startPoint: "top",
                endPoint: "bottom",
              }}
            />
            <VStack
              alignment="leading"
              spacing={2}
              padding={{ horizontal: 14, bottom: 11 }}
              frame={{ width, alignment: "leading" }}
            >
              <Text font="caption2" fontWeight="semibold" foregroundStyle="rgba(255,255,255,0.85)">
                {`主题 · ${theme.sub}`}
              </Text>
              <Text font="title3" fontWeight="bold" foregroundStyle="#FFFFFF">
                {`${theme.title}特集`}
              </Text>
            </VStack>
          </ZStack>
        </NavigationLink>

        <VStack spacing={0} padding={{ horizontal: 10, top: 10, bottom: 0 }} frame={{ width, alignment: "leading" }}>
          <ScrollView axes="horizontal" frame={{ height: MAC_MINI_H + 32 }} mask={<Rectangle fill="#FFFFFF" />}>
            <HStack spacing={MAC_MINI_GAP} frame={{ alignment: "leading" }}>
              {shown.map((w) => (
                <NavigationLink key={w.id} destination={<WorkDetail work={w} />} buttonStyle="plain">
                  <VStack alignment="leading" spacing={4} frame={{ width: miniW }}>
                    <Image
                      imageUrl={w.samCover || w.thumb || w.cover}
                      resizable
                      scaleToFill
                      aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                      frame={{ width: miniW, height: MAC_MINI_H }}
                      clipShape={shape(8)}
                      mask={<Rectangle fill="#FFFFFF" clipShape={shape(8)} />}
                      placeholder={<Rectangle fill="rgba(0,0,0,0.28)" frame={{ width: miniW, height: MAC_MINI_H }} />}
                    />
                    <Text
                      font="caption2"
                      foregroundStyle="rgba(255,255,255,0.9)"
                      lineLimit={1}
                      multilineTextAlignment="leading"
                      frame={{ width: miniW, alignment: "leading" }}
                    >
                      {w.vas[0] ?? w.circle}
                    </Text>
                  </VStack>
                </NavigationLink>
              ))}
            </HStack>
          </ScrollView>
        </VStack>
      </VStack>
    </ZStack>
  )
}

/** 横向一排：完整显示一组，右侧露出下一组的边。 */
export function ThemeRail({ sets, maxWidth }: { sets: ThemeSet[]; maxWidth?: number }) {
  if (isMac && maxWidth != null) {
    // 宽度从页面几何拿（ScrollView 里的 GeometryReader 拿不到真宽度）
    const W = Math.max(300, maxWidth)
    const per = Math.max(1, Math.floor((W + RAIL_GAP) / (300 + RAIL_GAP)))
    const cols = Math.min(sets.length, per)
    // 比满铺略窄一点，右侧露下一张的边，提示还能横着滑（只扣一次 PEEK）
    const PEEK = sets.length > cols ? 42 : 0
    const tileW = Math.floor((W - PEEK - (cols - 1) * RAIL_GAP) / cols)
    return (
      <ScrollView axes="horizontal" frame={{ width: W, height: MAC_TILE_H }}>
        <HStack spacing={RAIL_GAP} frame={{ height: MAC_TILE_H, alignment: "topLeading" }}>
          {sets.map((s) => (
            <MacThemeTile key={s.theme.title} set={s} width={tileW} />
          ))}
        </HStack>
      </ScrollView>
    )
  }

  const full = maxWidth != null ? Math.min(maxWidth, 560) : Math.min(Device.screen.width, 560) - 32
  const cardW = full - 40
  const miniW = Math.floor((cardW - 20) * 0.38)
  const miniH = Math.round((miniW * 3) / 4)
  const totalH = BANNER_H + 20 + miniH + 26

  return (
    <ScrollView axes="horizontal" frame={{ width: full, height: totalH }}>
      <HStack spacing={RAIL_GAP} frame={{ alignment: "leading" }}>
        {sets.map((s) => (
          <ThemeBanner key={s.theme.title} theme={s.theme} works={s.works} width={cardW} />
        ))}
      </HStack>
    </ScrollView>
  )
}

/* ---------------- 热门 CV ---------------- */

export const CV_W = 78
export const CV_H = isMac ? 142 : 126

export function CvBubble({ name, count }: { name: string; count: number }) {
  const T = usePalette()
  const c = toneColors(cvTone(name), T.scheme === "dark")
  return (
    <NavigationLink destination={<TagPage kind="cv" value={name} />} buttonStyle="plain">
      <VStack spacing={6} frame={{ width: CV_W }}>
        <ZStack
          frame={{ width: 64, height: 64 }}
          mask={<Rectangle fill="#FFFFFF" clipShape={shape(32)} />}
        >
          <Rectangle fill={c.bg} frame={{ width: 64, height: 64 }} clipShape={shape(32)} />
          <Text font="title2" fontWeight="bold" foregroundStyle={c.fg}>
            {name.slice(0, 1)}
          </Text>
        </ZStack>
        <Text
          font="caption2"
          fontWeight="medium"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="center"
          frame={{ width: CV_W }}
        >
          {name}
        </Text>
        <Text
          font="caption2"
          foregroundStyle={T.faint}
          lineLimit={1}
          multilineTextAlignment="center"
          frame={{ width: CV_W }}
        >
          {`${count} 部`}
        </Text>
      </VStack>
    </NavigationLink>
  )
}

/* ---------------- 社团 ---------------- */

export const CIRCLE_H = isMac ? 112 : 94
const CIRCLE_W = 158

export function CircleTile({ name, count, width }: { name: string; count: number; width?: number }) {
  const T = usePalette()
  const c = toneColors(circleTone(name), T.scheme === "dark")
  return (
    <NavigationLink destination={<TagPage kind="circle" value={name} />} buttonStyle="plain">
      <VStack
        alignment="leading"
        spacing={4}
        padding={12}
        frame={{ ...(width != null ? { width } : { maxWidth: Infinity }), height: CIRCLE_H }}
        background={c.bg}
        overlay={ringStroke(14, T.border, 0.75)}
        clipShape={shape(14)}
      >
        <HStack frame={{ maxWidth: Infinity }} alignment="center">
          <Image systemName="building.2.fill" font="caption" foregroundStyle={c.fg} />
          <Spacer />
          <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
        </HStack>
        <Spacer />
        <Text
          font="footnote"
          fontWeight="semibold"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="leading"
          frame={{ maxWidth: Infinity, alignment: "leading" }}
        >
          {name}
        </Text>
        <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
          {`${count} 部`}
        </Text>
      </VStack>
    </NavigationLink>
  )
}

/* ---------------- 分类标签 ---------------- */

export const TAG_H = isMac ? 46 : 38

export function BigTag({ name }: { name: string }) {
  const T = usePalette()
  const c = toneColors(tagTone(name), T.scheme === "dark")
  return (
    <NavigationLink destination={<TagPage kind="tag" value={name} />} buttonStyle="plain">
      <Text
        font="subheadline"
        fontWeight="medium"
        foregroundStyle={c.fg}
        padding={{ horizontal: 13, vertical: 7 }}
        background={c.bg}
        clipShape={{ type: "rect", cornerRadius: 10 }}
        lineLimit={1}
      >
        {name}
      </Text>
    </NavigationLink>
  )
}

/* ---------------- 聚合工具 ---------------- */

export interface Ranked {
  name: string
  count: number
}

/** 统计作品里某个字段出现频次，取前 n。 */
export function rankNames(list: Work[], field: "vas" | "tags" | "circle", n: number): Ranked[] {
  const m = new Map<string, number>()
  for (const w of list) {
    if (field === "circle") {
      if (w.circle.length > 0) m.set(w.circle, (m.get(w.circle) ?? 0) + 1)
      continue
    }
    for (const k of w[field]) {
      if (k.length === 0) continue
      m.set(k, (m.get(k) ?? 0) + 1)
    }
  }
  return Array.from(m.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([name, count]) => ({ name, count }))
}

/** 按种子洗牌（32 位 mulberry32，避免 JS 浮点乘法溢出），保证同一次打开内顺序稳定。 */
export function seededSample<T>(list: T[], n: number, seed: number): T[] {
  const a = list.slice()
  let s = seed | 0
  const nextRand = () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1))
    const tmp = a[i]
    a[i] = a[j]
    a[j] = tmp
  }
  return a.slice(0, n)
}
