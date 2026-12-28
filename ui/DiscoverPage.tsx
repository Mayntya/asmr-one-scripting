import {
  Button,
  GeometryReader,
  HStack,
  Image,
  LazyVGrid,
  ProgressView,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import type { SortKey, Work } from "../lib/api"
import { searchWorks } from "../lib/api"
import { glass, shape, usePalette } from "../lib/theme"
import { isMac } from "../lib/platform"
import {
  CIRCLE_H,
  CV_H,
  LANE_H,
  TAG_H,
  BigTag,
  CircleTile,
  CvBubble,
  LaneCard,
  ThemeRail,
  pickThemes,
  rankNames,
  seededSample,
} from "./HomeSections"
import type { ThemeSet } from "./HomeSections"
import { PosterCard } from "./Poster"
import { WorkRowBig } from "./WorkRowBig"
import { EmptyState, SectionLabel } from "./parts"
import { UpdateBanner } from "./UpdateBanner"
import { WikiShelf } from "./WikiPages"

const PAGE_SIZE = 20
/** 评分要扣样本：1 条 5 分不算神作，100 条 4.8 才算。 */
const rateScore = (w: Work) => w.rate - 4 / (w.rateCount + 4)

/** 「新作速递」：最新收录那批里评分最高的（站方不一定真有本周的货，不按绝对日期卡）。 */
function newBest(recent: Work[], fallback: Work[]): Work[] {
  const cand = recent
    .slice()
    .sort((a, b) => rateScore(b) - rateScore(a))
    .slice(0, 10)
  return cand.length >= 5 ? cand : fallback.slice(0, 10)
}

/** 全站评分榜：同样扣样本，筛掉只有一两条评价的。 */
function topRated(list: Work[]): Work[] {
  const solid = list.filter((w) => w.rateCount >= 10)
  const pool = solid.length >= 8 ? solid : list
  return pool.slice().sort((a, b) => rateScore(b) - rateScore(a)).slice(0, 12)
}

const ORDERS: { key: SortKey; label: string }[] = [
  { key: "new", label: "最新" },
  { key: "dl_count", label: "热门" },
  { key: "rating", label: "评分" },
]

/** 请求序号，防止慢的旧请求盖掉新结果。 */
let searchSeq = 0
let debounceId: any = null

export function DiscoverPage({ onClose }: { onClose: () => void }) {
  const T = usePalette()
  const [input, setInput] = useState("")
  const [keyword, setKeyword] = useState("")
  const [order, setOrder] = useState<SortKey>("new")
  const [works, setWorks] = useState<Work[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** 每次打开换一批：主题和标签都按这个种子挑。 */
  const [seed] = useState(() => Math.floor(Math.random() * 1000000))
  const [pool, setPool] = useState<Work[]>([])
  const [best, setBest] = useState<Work[]>([])
  const [themes, setThemes] = useState<ThemeSet[]>([])
  const [homeFail, setHomeFail] = useState(false)

  const load = async (kw: string, o: SortKey, p: number) => {
    const mine = ++searchSeq
    setLoading(true)
    setError(null)
    try {
      const res = await searchWorks(kw, p, o, PAGE_SIZE)
      if (mine !== searchSeq) return
      setWorks((prev) => (p === 1 ? res.works : [...prev, ...res.works]))
      setTotal(res.total)
      setPage(p)
    } catch (e: any) {
      if (mine !== searchSeq) return
      setError(String(e?.message ?? e))
    } finally {
      if (mine === searchSeq) setLoading(false)
    }
  }

  const loadHome = async () => {
    // Mac 大屏一排摆得好几张卡，3 个主题看着太空，多拿两组
    const themeP = pickThemes(isMac ? 5 : 3)
    setHomeFail(false)
    try {
      // 首页的池子跟站方默认的「最新」一致：按收录日 create_date 取最新 100 部。
      // 以前用 release（发售日）排，新上架的作品要等发售日才排到前面，新作速递就一直卡在同一批。
      const [rel, rt] = await Promise.all([
        searchWorks("", 1, "new", 100),
        searchWorks("", 1, "rating", 30),
      ])
      setPool(rel.works)
      setBest(topRated(rt.works))
      const picked = await themeP
      if (picked.length > 0) setThemes(picked)
    } catch {
      setHomeFail(true)
    }
  }

  useEffect(() => {
    loadHome()
    load("", "new", 1)
    return () => {
      if (debounceId != null) {
        clearTimeout(debounceId)
        debounceId = null
      }
    }
  }, [])

  const submit = (kw: string) => {
    if (debounceId != null) {
      clearTimeout(debounceId)
      debounceId = null
    }
    setKeyword(kw)
    load(kw, order, 1)
  }

  const onType = (v: string) => {
    setInput(v)
    if (debounceId != null) clearTimeout(debounceId)
    debounceId = setTimeout(() => {
      debounceId = null
      submit(v.trim())
    }, 420)
  }

  const fresh = useMemo(() => pool.slice(0, 40), [pool])
  const hot = useMemo(
    () =>
      pool
        .slice()
        .sort((a, b) => b.dlCount - a.dlCount)
        .slice(0, 12),
    [pool]
  )
  const cvs = useMemo(() => rankNames(pool, "vas", 14), [pool])
  const circles = useMemo(() => rankNames(pool, "circle", 10), [pool])
  const tags = useMemo(() => seededSample(rankNames(pool, "tags", 40), 16, seed), [pool, seed])
  const shelves = useMemo(
    () =>
      [
        { title: "最新上架", works: fresh.slice(0, 12) },
        { title: "评分最高", works: best },
      ].filter((s) => s.works.length > 0),
    [fresh, best]
  )

  const weekly = useMemo(() => newBest(fresh, best), [fresh, best])

  const row = (title: string, right: string | undefined, h: number, children: any) => (
    <VStack spacing={10} frame={{ maxWidth: Infinity }}>
      <SectionLabel text={title} right={right} />
      <ScrollView axes="horizontal" frame={{ height: h }}>
        <HStack spacing={12}>{children}</HStack>
      </ScrollView>
    </VStack>
  )

  return (
    <GeometryReader frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {(proxy) => {
        const pageW = Math.max(320, proxy.size.width)
        const pageH = Math.max(240, proxy.size.height)
        return (
    <ZStack frame={{ width: pageW, height: pageH }} background={T.bg}>
      <Rectangle fill={T.bg} ignoresSafeArea />
      <ScrollView navigationBarVisibility="hidden">
        <VStack spacing={16} padding={{ horizontal: 16, top: 8, bottom: 150 }} frame={{ maxWidth: Infinity }}>
        <HStack frame={{ maxWidth: Infinity, minHeight: 46 }} alignment="center">
          <Text font="largeTitle" fontWeight="bold" foregroundStyle={T.text}>
            浏览
          </Text>
          <Spacer />
          <Text
            font="body"
            fontWeight="semibold"
            foregroundStyle={T.accentText}
            contentShape="rect"
            onTapGesture={() => onClose()}
          >
            完成
          </Text>
        </HStack>

        <UpdateBanner />

        <HStack
          spacing={8}
          padding={{ horizontal: 12, vertical: 10 }}
          glassEffect={glass(16)}
          background={T.card}
          border={{ style: T.border, width: 0.6 }}
          clipShape={shape(16)}
          frame={{ maxWidth: Infinity }}
        >
          <Image systemName="magnifyingglass" font="subheadline" foregroundStyle={T.sub} />
          <ZStack frame={{ maxWidth: Infinity, height: 22 }} alignment="leading">
            {input.length === 0 ? (
              <Text font="subheadline" foregroundStyle={T.sub} lineLimit={1}>
                标题 / 社团 / 声优，或 $tag:耳かき$
              </Text>
            ) : null}
            <TextField
              title=""
              value={input}
              onChanged={(v: string) => onType(v)}
              onSubmit={() => submit(input.trim())}
              submitLabel="search"
              foregroundStyle={T.text}
              frame={{ maxWidth: Infinity }}
            />
          </ZStack>
          {input.length > 0 ? (
            <Image
              systemName="xmark.circle.fill"
              font="subheadline"
              foregroundStyle={T.faint}
              onTapGesture={() => {
                setInput("")
                submit("")
              }}
            />
          ) : null}
        </HStack>

        {keyword.length === 0 ? (
          <VStack spacing={24} frame={{ maxWidth: Infinity }}>
            {hot.length > 0 ? row("近期热门", "近期里按下载量", LANE_H, hot.map((w) => <LaneCard key={w.id} work={w} />)) : null}

            {themes.length > 0 ? <ThemeRail sets={themes} maxWidth={pageW - 32} /> : null}

            <WikiShelf />

            {weekly.length > 0 ? row("新作速递", "新上架里评分最高", LANE_H, weekly.map((w) => <LaneCard key={w.id} work={w} />)) : null}

            {cvs.length > 0
              ? row("热门 CV", "点进去看全部", CV_H, cvs.map((c) => <CvBubble key={c.name} name={c.name} count={c.count} />))
              : null}

            {circles.length > 0
              ? row("社团", undefined, CIRCLE_H, circles.map((c) => <CircleTile key={c.name} name={c.name} count={c.count} />))
              : null}

            {tags.length > 0
              ? row("分类浏览", "随手点一个", TAG_H, tags.map((t) => <BigTag key={t.name} name={t.name} />))
              : null}

            <VStack spacing={22} frame={{ maxWidth: Infinity }}>
              {shelves.map((sec) => (
                <VStack key={sec.title} spacing={12} frame={{ maxWidth: Infinity }}>
                  <SectionLabel text={sec.title} />
                  <ScrollView axes="horizontal" frame={{ height: 212 }}>
                    <HStack spacing={12}>
                      {sec.works.map((w) => (
                        <PosterCard key={w.id} work={w} />
                      ))}
                    </HStack>
                  </ScrollView>
                </VStack>
              ))}
            </VStack>
          </VStack>
        ) : null}

        {homeFail ? (
          <HStack
            spacing={8}
            padding={{ horizontal: 12, vertical: 9 }}
            frame={{ maxWidth: Infinity }}
            background={T.card}
            clipShape={shape(12)}
            contentShape="rect"
            onTapGesture={() => loadHome()}
          >
            <Image systemName="arrow.clockwise" font="caption" foregroundStyle={T.sub} />
            <Text font="caption" foregroundStyle={T.sub} lineLimit={1}>
              首页推荐没拉到，点这里重试
            </Text>
            <Spacer />
          </HStack>
        ) : null}

        <HStack spacing={8} frame={{ maxWidth: Infinity }}>
          {ORDERS.map((o) => (
            <Text
              key={o.key}
              font="subheadline"
              fontWeight="semibold"
              foregroundStyle={order === o.key ? T.onAccent : T.sub}
              padding={{ horizontal: 14, vertical: 7 }}
              background={order === o.key ? T.accent : T.card}
              border={order === o.key ? undefined : { style: T.border, width: 0.5 }}
              clipShape="capsule"
              contentShape="rect"
              onTapGesture={() => {
                if (o.key === order) return
                setOrder(o.key)
                load(keyword, o.key, 1)
              }}
            >
              {o.label}
            </Text>
          ))}
          <Spacer />
          <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
            {keyword.length > 0 ? `“${keyword}” · ${total}` : `${total.toLocaleString()} 部`}
          </Text>
        </HStack>

        <VStack spacing={8} frame={{ maxWidth: Infinity }}>
          {isMac ? (
            // 宽屏：自适应列数，iPhone 上不会走到这里
            <LazyVGrid columns={[{ size: { type: "adaptive", min: 360 }, spacing: 8 }]} spacing={8}>
              {works.map((w) => (
                <WorkRowBig key={w.id} work={w} />
              ))}
            </LazyVGrid>
          ) : (
            works.map((w) => <WorkRowBig key={w.id} work={w} />)
          )}
        </VStack>

        {!loading && works.length === 0 && error == null ? (
          <EmptyState
            icon="magnifyingglass"
            text={keyword.length > 0 ? `没搜到“${keyword}”，换个词或去掉符号试试。` : "暂时没拉到作品，下拉再试一次。"}
          />
        ) : null}

        {loading ? (
          <HStack spacing={8} alignment="center" padding={{ vertical: 10 }}>
            <ProgressView />
            <Text font="caption" foregroundStyle={T.sub}>
              加载中…
            </Text>
          </HStack>
        ) : null}

        {error != null ? (
          <VStack spacing={8}>
            <Text font="footnote" foregroundStyle={T.accentText} multilineTextAlignment="center">
              {error}
            </Text>
            <Button title="重试" action={() => load(keyword, order, 1)} />
          </VStack>
        ) : null}

        {!loading && works.length > 0 && works.length < total ? (
          <Text
            font="footnote"
            fontWeight="semibold"
            foregroundStyle={T.onAccent}
            padding={{ vertical: 12 }}
            frame={{ maxWidth: Infinity }}
            background={T.accent}
            clipShape={shape(16)}
            contentShape="rect"
            onTapGesture={() => load(keyword, order, page + 1)}
          >
            加载更多
          </Text>
        ) : null}
        </VStack>
      </ScrollView>
    </ZStack>
        )
      }}
    </GeometryReader>
  )
}
