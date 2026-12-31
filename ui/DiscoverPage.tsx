import {
  Button,
  GeometryReader,
  GlassEffectContainer,
  HStack,
  Image,
  LazyVGrid,
  ProgressView,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { SortKey, Work } from "../lib/api"
import { searchWorks } from "../lib/api"
import { HOME_FRESH_MS, loadHomeCache, saveHomeCache } from "../lib/homecache"
import { glassCapsule, shape, usePalette } from "../lib/theme"
import { isMac } from "../lib/platform"
import {
  CIRCLE_H,
  CV_H,
  LANE_H,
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
import { WorkRowBig } from "./WorkRowBig"
import { AmbientBackdrop, EmptyState, GLASS_SHADOW, GlassPill, SectionLabel, SegmentedBar, glassRim, ringStroke } from "./parts"
import { UpdateBanner } from "./UpdateBanner"
import { WikiShelf } from "./WikiPages"

type DiscoverTab = "featured" | "browse" | "all"

const DISCOVER_TABS: { key: DiscoverTab; label: string }[] = [
  { key: "featured", label: "精选" },
  { key: "browse", label: "分类" },
  { key: "all", label: "全部" },
]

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

export function DiscoverPage({ onClose }: { onClose: () => void }) {
  const T = usePalette()
  const [initSnap] = useState(() => loadHomeCache())
  const [input, setInput] = useState("")
  const [keyword, setKeyword] = useState("")
  const [order, setOrder] = useState<SortKey>("new")
  const [works, setWorks] = useState<Work[]>(() => (initSnap != null ? initSnap.pool.slice(0, PAGE_SIZE) : []))
  const [total, setTotal] = useState(() => initSnap?.total ?? 0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const searchSeqRef = useRef(0)
  const homeSeqRef = useRef(0)
  const debounceRef = useRef<any>(null)
  const orderRef = useRef<SortKey>("new")
  const keywordRef = useRef("")
  const mountedRef = useRef(true)
  orderRef.current = order
  keywordRef.current = keyword

  /** 每次打开换一批：分类页标签支持手动重洗。 */
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1000000))
  const [channel, setChannel] = useState<DiscoverTab>("featured")
  const [pickMode, setPickMode] = useState<"weekly" | "best">("weekly")
  const [pool, setPool] = useState<Work[]>(() => initSnap?.pool ?? [])
  const [best, setBest] = useState<Work[]>(() => initSnap?.best ?? [])
  const [themes, setThemes] = useState<ThemeSet[]>(() => initSnap?.themes ?? [])
  const [homeFail, setHomeFail] = useState(false)

  const load = async (kw: string, o: SortKey, p: number, fresh = false) => {
    const mine = ++searchSeqRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await searchWorks(kw, p, o, PAGE_SIZE, fresh ? { fresh: true } : undefined)
      if (!mountedRef.current || mine !== searchSeqRef.current) return
      setWorks((prev) => {
        if (p === 1) return res.works
        const seen = new Set(prev.map((w) => w.id))
        return [...prev, ...res.works.filter((w) => !seen.has(w.id))]
      })
      setTotal(res.total)
      setPage(p)
    } catch (e: any) {
      if (!mountedRef.current || mine !== searchSeqRef.current) return
      setError(String(e?.message ?? e))
    } finally {
      if (mountedRef.current && mine === searchSeqRef.current) setLoading(false)
    }
  }

  const loadHome = async (seedList = false, fresh = false) => {
    const mine = ++homeSeqRef.current
    setHomeFail(false)
    if (seedList && pool.length === 0) setLoading(true)
    try {
      // 先拉首屏关键的「最新」与「评分」，落地后再渐进拉取主题特集，避免冷启动争抢并发
      const [rel, rt] = await Promise.all([
        searchWorks("", 1, "new", 100, fresh ? { fresh: true } : undefined),
        searchWorks("", 1, "rating", 30, fresh ? { fresh: true } : undefined),
      ])
      if (!mountedRef.current || mine !== homeSeqRef.current) return
      const nextBest = topRated(rt.works)
      setPool(rel.works)
      setBest(nextBest)
      if (seedList && keywordRef.current.length === 0 && orderRef.current === "new" && searchSeqRef.current === 0) {
        setWorks(rel.works.slice(0, PAGE_SIZE))
        setTotal(rel.total)
        setPage(1)
        setLoading(false)
      }
      const picked = await pickThemes(
        isMac ? 5 : 3,
        (partial) => {
          if (!mountedRef.current || mine !== homeSeqRef.current) return
          if (partial.length > 0) setThemes(partial)
        },
        fresh ? { fresh: true } : undefined
      )
      if (!mountedRef.current || mine !== homeSeqRef.current) return
      const finalThemes = picked.length > 0 ? picked : themes
      if (picked.length > 0) setThemes(picked)
      saveHomeCache({
        total: rel.total,
        pool: rel.works,
        best: nextBest,
        themes: finalThemes,
      })
    } catch {
      if (!mountedRef.current || mine !== homeSeqRef.current) return
      setHomeFail(true)
      if (seedList && pool.length === 0 && keywordRef.current.length === 0 && searchSeqRef.current === 0) {
        load("", orderRef.current, 1, fresh)
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true
    const snapFresh = initSnap != null && Date.now() - initSnap.savedAt < HOME_FRESH_MS
    if (!snapFresh) {
      loadHome(true, false)
    }
    return () => {
      mountedRef.current = false
      if (debounceRef.current != null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
      }
    }
  }, [])

  const submit = (kw: string, o = orderRef.current) => {
    if (debounceRef.current != null) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    setKeyword(kw)
    load(kw, o, 1)
  }

  const onType = (v: string) => {
    setInput(v)
    if (debounceRef.current != null) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      submit(v.trim(), orderRef.current)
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
  const circles = useMemo(() => rankNames(pool, "circle", 12), [pool])
  const tags = useMemo(() => seededSample(rankNames(pool, "tags", 40), 18, seed), [pool, seed])
  const weekly = useMemo(() => newBest(fresh, best), [fresh, best])
  const pickList = pickMode === "weekly" ? weekly : best

  const row = (title: string, right: string | undefined, h: number, children: any) => (
    <VStack spacing={10} frame={{ maxWidth: Infinity }}>
      <SectionLabel text={title} right={right} />
      <ScrollView axes="horizontal" frame={{ height: h }}>
        <HStack spacing={12}>{children}</HStack>
      </ScrollView>
    </VStack>
  )

  const renderWorksFeed = () => (
    <VStack spacing={12} frame={{ maxWidth: Infinity }}>
      <HStack spacing={8} frame={{ maxWidth: Infinity }} alignment="center">
        <GlassEffectContainer spacing={8}>
          <HStack spacing={8}>
            {ORDERS.map((o) => (
              <GlassPill
                key={o.key}
                label={o.label}
                active={order === o.key}
                onTap={() => {
                  if (debounceRef.current != null) {
                    clearTimeout(debounceRef.current)
                    debounceRef.current = null
                  }
                  if (o.key === order) return
                  setOrder(o.key)
                  load(keyword, o.key, 1)
                }}
              />
            ))}
          </HStack>
        </GlassEffectContainer>
        <Spacer />
        <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
          {keyword.length > 0 ? `“${keyword}” · ${total}` : `${total.toLocaleString()} 部`}
        </Text>
      </HStack>

      <VStack spacing={8} frame={{ maxWidth: Infinity }}>
        {isMac ? (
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
          glassEffect={glassCapsule()}
          background={T.accent}
          overlay={ringStroke("capsule", "rgba(255,255,255,0.3)", 0.8)}
          clipShape="capsule"
          shadow={{ color: T.accentSoft, radius: 10, y: 4 }}
          contentShape="capsule"
          onTapGesture={() => load(keyword, order, page + 1)}
        >
          加载更多
        </Text>
      ) : null}
    </VStack>
  )

  return (
    <GeometryReader frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {(proxy) => {
        const pageW = Math.max(320, proxy.size.width)
        const pageH = Math.max(240, proxy.size.height)
        return (
    <ZStack frame={{ width: pageW, height: pageH }} background={T.bg}>
      <AmbientBackdrop />
      <ScrollView
        navigationBarVisibility="hidden"
        refreshable={async () => {
          await Promise.all([loadHome(false, true), load(keywordRef.current, orderRef.current, 1, true)])
        }}
      >
        <VStack spacing={16} padding={{ horizontal: 16, top: 8, bottom: 150 }} frame={{ maxWidth: Infinity }}>
        <HStack frame={{ maxWidth: Infinity, minHeight: 46 }} alignment="center">
          <Text font="largeTitle" fontWeight="bold" foregroundStyle={T.text}>
            浏览
          </Text>
          <Spacer />
          {!isMac ? (
            <Text
              font="body"
              fontWeight="semibold"
              foregroundStyle={T.accentText}
              contentShape="rect"
              onTapGesture={() => onClose()}
            >
              完成
            </Text>
          ) : null}
        </HStack>

        <UpdateBanner />

        <HStack
          spacing={8}
          padding={{ horizontal: 14, vertical: 10 }}
          glassEffect={glassCapsule()}
          background={T.glassTint}
          overlay={glassRim("capsule", T, 0.85)}
          clipShape="capsule"
          shadow={GLASS_SHADOW}
          frame={{ maxWidth: Infinity }}
        >
          <Image systemName="magnifyingglass" font="subheadline" foregroundStyle={T.sub} />
          <ZStack frame={{ maxWidth: Infinity, minHeight: isMac ? 28 : 22 }} alignment="leading">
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

        {keyword.length > 0 ? (
          renderWorksFeed()
        ) : (
          <VStack spacing={20} frame={{ maxWidth: Infinity }}>
            <SegmentedBar items={DISCOVER_TABS} value={channel} onChange={(k) => setChannel(k as DiscoverTab)} />

            {homeFail && channel !== "all" ? (
              <HStack
                spacing={8}
                padding={{ horizontal: 12, vertical: 10 }}
                frame={{ maxWidth: Infinity }}
                background={T.card}
                overlay={ringStroke(14, T.border, 0.75)}
                clipShape={shape(14)}
                contentShape="rect"
                onTapGesture={() => loadHome(false)}
              >
                <Image systemName="arrow.clockwise" font="caption" foregroundStyle={T.accentText} />
                <Text font="caption" foregroundStyle={T.sub} lineLimit={1}>
                  首页推荐没拉到，点这里重试
                </Text>
                <Spacer />
              </HStack>
            ) : null}

            <VStack
              spacing={20}
              frame={{ maxWidth: Infinity }}
              animation={{ animation: Animation.smooth({ duration: 0.28 }), value: channel }}
            >
            {channel === "featured" ? (
              <VStack
                key="ch-featured"
                spacing={24}
                frame={{ maxWidth: Infinity }}
                transition={Transition.opacity().combined(Transition.scale(0.985))}
              >
                {themes.length > 0 ? <ThemeRail sets={themes} maxWidth={pageW - 32} /> : null}

                {hot.length > 0
                  ? row("近期热门", "近期按下载量", LANE_H, hot.map((w) => <LaneCard key={w.id} work={w} />))
                  : null}

                <WikiShelf />

                {weekly.length > 0 || best.length > 0 ? (
                  <VStack spacing={10} frame={{ maxWidth: Infinity }}>
                    <HStack frame={{ maxWidth: Infinity }} padding={{ top: 4 }} alignment="center" spacing={8}>
                      <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
                        佳作精选
                      </Text>
                      <Spacer />
                      <VStack frame={{ width: isMac ? 186 : 162 }}>
                        <SegmentedBar
                          compact
                          items={[
                            { key: "weekly", label: "新作速递" },
                            { key: "best", label: "高分口碑" },
                          ]}
                          value={pickMode}
                          onChange={(k) => setPickMode(k as "weekly" | "best")}
                        />
                      </VStack>
                    </HStack>
                    {pickList.length > 0 ? (
                      <VStack
                        frame={{ maxWidth: Infinity }}
                        animation={{ animation: Animation.smooth({ duration: 0.24 }), value: pickMode }}
                      >
                        <ScrollView
                          key={pickMode}
                          axes="horizontal"
                          frame={{ height: LANE_H }}
                          transition={Transition.opacity()}
                        >
                          <HStack spacing={12}>
                            {pickList.map((w) => (
                              <LaneCard key={w.id} work={w} />
                            ))}
                          </HStack>
                        </ScrollView>
                      </VStack>
                    ) : null}
                  </VStack>
                ) : null}

                <HStack
                  spacing={12}
                  padding={{ horizontal: 16, vertical: 14 }}
                  frame={{ maxWidth: Infinity }}
                  background={T.card}
                  overlay={glassRim(16, T, 0.8)}
                  clipShape={shape(16)}
                  alignment="center"
                  contentShape="rect"
                  onTapGesture={() => setChannel("all")}
                >
                  <ZStack frame={{ width: 38, height: 38 }} background={T.accentSoft} clipShape={shape(10)}>
                    <Image systemName="square.grid.2x2.fill" font="subheadline" foregroundStyle={T.accent} />
                  </ZStack>
                  <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity }}>
                    <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text}>
                      全部作品
                    </Text>
                    <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                      {total > 0 ? `共 ${total.toLocaleString()} 部 · 按最新、热门或评分浏览` : "按最新、热门或评分浏览完整曲库"}
                    </Text>
                  </VStack>
                  <HStack spacing={3} alignment="center">
                    <Text font="caption" fontWeight="semibold" foregroundStyle={T.accentText}>
                      进入全部
                    </Text>
                    <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.accentText} />
                  </HStack>
                </HStack>
              </VStack>
            ) : null}

            {channel === "browse" ? (
              <VStack
                key="ch-browse"
                spacing={24}
                frame={{ maxWidth: Infinity }}
                transition={Transition.opacity().combined(Transition.scale(0.985))}
              >
                {cvs.length > 0
                  ? row("热门 CV", "点进去看全部", CV_H, cvs.map((c) => <CvBubble key={c.name} name={c.name} count={c.count} />))
                  : null}

                {tags.length > 0 ? (
                  <VStack spacing={10} frame={{ maxWidth: Infinity }}>
                    <HStack frame={{ maxWidth: Infinity }} padding={{ top: 4 }} alignment="center">
                      <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
                        精选标签
                      </Text>
                      <Spacer />
                      <GlassPill
                        icon="arrow.clockwise"
                        label="换一批"
                        compact
                        onTap={() => setSeed((s) => s + 137)}
                      />
                    </HStack>
                    <LazyVGrid columns={[{ size: { type: "adaptive", min: isMac ? 118 : 94 }, spacing: 8 }]} spacing={8}>
                      {tags.map((t) => (
                        <BigTag key={t.name} name={t.name} />
                      ))}
                    </LazyVGrid>
                  </VStack>
                ) : null}

                {circles.length > 0 ? (
                  <VStack spacing={10} frame={{ maxWidth: Infinity }}>
                    <SectionLabel text="热门社团" right="按近期作品数" />
                    <LazyVGrid columns={[{ size: { type: "adaptive", min: isMac ? 200 : 156 }, spacing: 10 }]} spacing={10}>
                      {circles.map((c) => (
                        <CircleTile key={c.name} name={c.name} count={c.count} />
                      ))}
                    </LazyVGrid>
                  </VStack>
                ) : null}

                <WikiShelf />
              </VStack>
            ) : null}

            {channel === "all" ? (
              <VStack
                key="ch-all"
                spacing={0}
                frame={{ maxWidth: Infinity }}
                transition={Transition.opacity().combined(Transition.scale(0.985))}
              >
                {renderWorksFeed()}
              </VStack>
            ) : null}
            </VStack>
          </VStack>
        )}
        </VStack>
      </ScrollView>
    </ZStack>
        )
      }}
    </GeometryReader>
  )
}
