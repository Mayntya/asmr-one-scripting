import { HStack, Image, NavigationLink, Rectangle, ScrollView, Spacer, Text, VStack, ZStack, useEffect, useState } from "scripting"
import type { Work } from "../lib/api"
import { searchWorks } from "../lib/api"
import { isMac } from "../lib/platform"
import { fetchCollection, fetchCollections } from "../lib/wiki"
import type { WikiCollection, WikiCollectionDetail, WikiPick } from "../lib/wiki"
import { shape, usePalette } from "../lib/theme"
import { WorkDetail } from "./WorkDetail"
import { ringStroke } from "./parts"

const rjCache = new Map<string, Work | null>()

/** RJ → asmr.one 的作品对象（带内存缓存）。找不到就返回 null，行照样显示，只是点不进去。 */
async function resolve(rj: string): Promise<Work | null> {
  const key = rj.toUpperCase()
  if (rjCache.has(key)) return rjCache.get(key) ?? null
  const want = String(parseInt(key.replace(/^RJ/i, ""), 10))
  try {
    const r = await searchWorks(key, 1, "release", 8)
    const hit = r.works.find((w) => String(w.id) === want) ?? null
    rjCache.set(key, hit)
    if (rjCache.size > 200) {
      const first = rjCache.keys().next().value
      if (first != null) rjCache.delete(first)
    }
    return hit
  } catch {
    return null
  }
}

function Cover({ work, T }: { work: Work | null | undefined; T: ReturnType<typeof usePalette> }) {
  const src = work == null ? "" : work.thumb || work.samCover || work.cover
  if (src.length === 0) return <Rectangle fill={T.rowBgHi} frame={{ width: 58, height: 58 }} clipShape={shape(12)} />
  return (
    <Image
      imageUrl={src}
      resizable
      scaleToFill
      aspectRatio={{ value: 1, contentMode: "fill" }}
      frame={{ width: 58, height: 58 }}
      mask={<Rectangle fill="#FFFFFF" clipShape={shape(12)} />}
      placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: 58, height: 58 }} />}
    />
  )
}

function PickRow({ pick, work }: { pick: WikiPick; work: Work | null | undefined }) {
  const T = usePalette()
  const row = (
    <HStack spacing={12} padding={10} frame={{ maxWidth: Infinity }} background={T.rowBg} clipShape={shape(16)}>
      <Cover work={work} T={T} />
      <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity }}>
        <Text
          font="subheadline"
          fontWeight="semibold"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="leading"
          frame={{ maxWidth: Infinity, alignment: "leading" }}
        >
          {pick.title}
        </Text>
        {pick.why.length > 0 ? (
          <Text
            font="caption"
            foregroundStyle={T.sub}
            lineLimit={3}
            multilineTextAlignment="leading"
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            {pick.why}
          </Text>
        ) : null}
        {work === null ? (
          <Text font="caption2" foregroundStyle={T.faint}>
            站里没收录这部
          </Text>
        ) : null}
      </VStack>
    </HStack>
  )
  if (work == null) return row
  return (
    <NavigationLink destination={<WorkDetail work={work} />} buttonStyle="plain">
      {row}
    </NavigationLink>
  )
}

export function WikiCollectionPage({ slug }: { slug: string }) {
  const T = usePalette()
  const [detail, setDetail] = useState<WikiCollectionDetail | null>(null)
  const [works, setWorks] = useState<Record<string, Work | null>>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    fetchCollection(slug)
      .then((d) => {
        if (!live) return
        if (d == null) {
          setFailed(true)
          return
        }
        setDetail(d)
        // 控制 3 路并发，避免一次轰炸过多搜索请求
        ;(async () => {
          const queue = d.picks.slice()
          const worker = async () => {
            while (live && queue.length > 0) {
              const p = queue.shift()
              if (p == null) break
              const w = await resolve(p.rj)
              if (live) setWorks((prev) => ({ ...prev, [p.rj]: w }))
            }
          }
          await Promise.all([worker(), worker(), worker()])
        })()
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [slug])

  return (
    <ScrollView navigationTitle={detail?.title ?? "专题"} navigationBarTitleDisplayMode="inline">
      <VStack spacing={14} padding={{ horizontal: 16, top: 12, bottom: 40 }} frame={{ maxWidth: Infinity }}>
        {detail == null ? (
          <Text font="subheadline" foregroundStyle={T.sub}>
            {failed ? "这篇没抓到，换个专题看。" : "正在读……"}
          </Text>
        ) : null}

        {detail != null && detail.title.length > 0 ? (
          <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
            {detail.title}
          </Text>
        ) : null}

        {detail != null && detail.intro.length > 0 ? (
          <Text font="subheadline" foregroundStyle={T.sub}>
            {detail.intro}
          </Text>
        ) : null}

        {detail != null ? (
          <VStack spacing={10} frame={{ maxWidth: Infinity }}>
            {detail.picks.map((p) => (
              <PickRow key={p.rj} pick={p} work={works[p.rj]} />
            ))}
          </VStack>
        ) : null}

        {detail != null ? (
          <Text font="caption2" foregroundStyle={T.faint}>
            简介与推荐语来自 J-ASMR Wiki
          </Text>
        ) : null}
      </VStack>
    </ScrollView>
  )
}

function CollectionRow({ item }: { item: WikiCollection }) {
  const T = usePalette()
  return (
    <NavigationLink destination={<WikiCollectionPage slug={item.slug} />} buttonStyle="plain">
      <VStack
        alignment="leading"
        spacing={6}
        padding={14}
        frame={{ maxWidth: Infinity }}
        background={T.rowBg}
        clipShape={shape(16)}
      >
        <Text
          font="subheadline"
          fontWeight="semibold"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="leading"
          frame={{ maxWidth: Infinity, alignment: "leading" }}
        >
          {item.title}
        </Text>
        {item.blurb.length > 0 ? (
          <Text
            font="caption"
            foregroundStyle={T.sub}
            lineLimit={2}
            multilineTextAlignment="leading"
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            {item.blurb}
          </Text>
        ) : null}
        <HStack spacing={6} frame={{ maxWidth: Infinity }}>
          <Text font="caption2" fontWeight="semibold" foregroundStyle={T.accent}>
            {`${item.count} 部`}
          </Text>
          <Spacer />
          <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
        </HStack>
      </VStack>
    </NavigationLink>
  )
}

export function WikiCollectionsPage() {
  const T = usePalette()
  const [items, setItems] = useState<WikiCollection[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    fetchCollections()
      .then((list) => {
        if (!live) return
        setItems(list)
        setLoading(false)
      })
      .catch(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [])

  return (
    <ScrollView navigationTitle="专题" navigationBarTitleDisplayMode="inline">
      <VStack spacing={12} padding={{ horizontal: 16, top: 12, bottom: 40 }} frame={{ maxWidth: Infinity }}>
        {loading ? (
          <Text font="subheadline" foregroundStyle={T.sub}>
            正在拉清单……
          </Text>
        ) : null}
        {!loading && items.length === 0 ? (
          <Text font="subheadline" foregroundStyle={T.sub}>
            没拉到，检查下网络。
          </Text>
        ) : null}
        {items.map((it) => (
          <CollectionRow key={it.slug} item={it} />
        ))}
        {items.length > 0 ? (
          <Text font="caption2" foregroundStyle={T.faint}>
            标题、简介与推荐语来自 J-ASMR Wiki
          </Text>
        ) : null}
      </VStack>
    </ScrollView>
  )
}

function EditorialCard({ item }: { item: WikiCollection }) {
  const T = usePalette()
  const w = isMac ? 272 : 244
  const h = isMac ? 148 : 130
  return (
    <NavigationLink destination={<WikiCollectionPage slug={item.slug} />} buttonStyle="plain">
      <ZStack
        frame={{ width: w, height: h }}
        clipShape={shape(18)}
        overlay={ringStroke(18, T.border, 0.75)}
        alignment="topLeading"
      >
        <Rectangle
          fill={{
            colors: [T.card, T.cardHi],
            startPoint: "topLeading",
            endPoint: "bottomTrailing",
          }}
          frame={{ width: w, height: h }}
        />
        <VStack alignment="leading" spacing={8} padding={14} frame={{ width: w, height: h, alignment: "topLeading" }}>
          <HStack spacing={6} frame={{ maxWidth: Infinity }} alignment="center">
            <Text
              font="caption2"
              fontWeight="bold"
              foregroundStyle={T.accentText}
              padding={{ horizontal: 8, vertical: 3 }}
              background={T.accentSoft}
              clipShape="capsule"
            >
              WIKI 专题
            </Text>
            <Spacer />
            <Text font="caption2" fontWeight="semibold" foregroundStyle={T.faint}>
              {`${item.count} 部`}
            </Text>
          </HStack>
          <Text
            font="subheadline"
            fontWeight="bold"
            foregroundStyle={T.text}
            lineLimit={2}
            multilineTextAlignment="leading"
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            {item.title}
          </Text>
          <Spacer />
          {item.blurb.length > 0 ? (
            <Text
              font="caption"
              foregroundStyle={T.sub}
              lineLimit={2}
              multilineTextAlignment="leading"
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              {item.blurb}
            </Text>
          ) : null}
        </VStack>
      </ZStack>
    </NavigationLink>
  )
}

/** 发现页上的横向编辑专题卡片栏。 */
export function WikiShelf() {
  const T = usePalette()
  const [items, setItems] = useState<WikiCollection[]>([])

  useEffect(() => {
    let live = true
    fetchCollections()
      .then((list) => {
        if (live) setItems(list.slice(0, 6))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  if (items.length === 0) return null

  return (
    <VStack spacing={10} frame={{ maxWidth: Infinity }}>
      <HStack spacing={6} frame={{ maxWidth: Infinity }} alignment="center">
        <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
          编辑专题
        </Text>
        <Spacer />
        <NavigationLink destination={<WikiCollectionsPage />} buttonStyle="plain">
          <HStack spacing={3} alignment="center">
            <Text font="footnote" fontWeight="semibold" foregroundStyle={T.accentText}>
              全部
            </Text>
            <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.accentText} />
          </HStack>
        </NavigationLink>
      </HStack>
      <ScrollView axes="horizontal" frame={{ height: isMac ? 156 : 138 }}>
        <HStack spacing={12}>
          {items.map((it) => (
            <EditorialCard key={it.slug} item={it} />
          ))}
        </HStack>
      </ScrollView>
    </VStack>
  )
}
