import { HStack, Image, ProgressView, Rectangle, ScrollView, Spacer, Text, VStack, ZStack, useEffect, useRef, useState } from "scripting"
import type { SortKey, Work } from "../lib/api"
import { searchWorks } from "../lib/api"
import { circleTone, cvTone, tagTone, toneColors } from "../lib/palette"
import { library } from "../lib/store"
import { shape, usePalette } from "../lib/theme"
import { EmptyState, PageHeader, ringStroke } from "./parts"
import { WorkCard } from "./WorkCard"

const PAGE_SIZE = 20

const ORDERS: { key: SortKey; label: string }[] = [
  { key: "new", label: "最新" },
  { key: "dl_count", label: "最热" },
  { key: "rating", label: "评分" },
]

export type TagKind = "tag" | "cv" | "circle"

/** 页面右上角的心形收藏按钮。标签 / CV 页共用。 */
function LikeButton({ kind, value }: { kind: TagKind; value: string }) {
  const T = usePalette()
  const [on, setOn] = useState(library.isLiked(kind, value))
  return (
    <HStack
      frame={{ width: 36, height: 36 }}
      contentShape="rect"
      onTapGesture={() => setOn(library.toggleLike(kind, value))}
    >
      <Image
        systemName={on ? "heart.fill" : "heart"}
        font="title3"
        foregroundStyle={on ? T.accent : T.sub}
      />
    </HStack>
  )
}

export function TagPage({ kind, value }: { kind: TagKind; value: string }) {
  const T = usePalette()
  const [order, setOrder] = useState<SortKey>("new")
  const [works, setWorks] = useState<Work[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 请求序号：慢的旧请求不许盖掉新结果。每份页面各算各的，互相不干扰
  const seqRef = useRef(0)
  const mountedRef = useRef(true)

  const tone = kind === "tag" ? tagTone(value) : kind === "cv" ? cvTone(value) : circleTone(value)
  const query = kind === "tag" ? `$tag:${value}$` : kind === "cv" ? `$va:${value}$` : `$circle:${value}$`

  const load = async (p: number, o: SortKey, fresh = false) => {
    const mine = ++seqRef.current
    setLoading(true)
    setError(null)
    try {
      const res = await searchWorks(query, p, o, PAGE_SIZE, fresh ? { fresh: true } : undefined)
      if (!mountedRef.current || mine !== seqRef.current) return
      setWorks((prev) => {
        if (p === 1) return res.works
        const seen = new Set(prev.map((w) => w.id))
        return [...prev, ...res.works.filter((w) => !seen.has(w.id))]
      })
      setTotal(res.total)
      setPage(p)
    } catch (e: any) {
      if (!mountedRef.current || mine !== seqRef.current) return
      setError(String(e?.message ?? e))
    } finally {
      if (mountedRef.current && mine === seqRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    mountedRef.current = true
    setOrder("new")
    load(1, "new")
    return () => {
      mountedRef.current = false
    }
  }, [kind, value])

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} background={T.bg}>
      <Rectangle fill={T.bg} ignoresSafeArea />
      <ScrollView
        navigationBarVisibility="hidden"
        refreshable={async () => {
          await load(1, order, true)
        }}
      >
      <VStack spacing={10} padding={{ horizontal: 16, top: 8, bottom: 150 }} frame={{ maxWidth: Infinity }}>
        <PageHeader
          title={value}
          back
          trailing={kind === "circle" ? undefined : <LikeButton kind={kind} value={value} />}
        />

        <HStack spacing={8}>
          <Text
            font="caption2"
            fontWeight="semibold"
            foregroundStyle={toneColors(tone, T.scheme === "dark").fg}
            padding={{ horizontal: 8, vertical: 3 }}
            background={toneColors(tone, T.scheme === "dark").bg}
            clipShape={{ type: "rect", cornerRadius: 6 }}
          >
            {kind === "tag" ? "标签" : kind === "cv" ? "CV" : "社团"}
          </Text>
          <Text font="caption2" foregroundStyle={T.faint}>
            {total > 0 ? `共 ${total} 部` : loading ? "查询中…" : ""}
          </Text>
          <Spacer />
        </HStack>

        <HStack spacing={8} padding={{ top: 2 }}>
          {ORDERS.map((o) => {
            const on = o.key === order
            return (
              <Text
                key={o.key}
                font="caption"
                fontWeight={on ? "semibold" : "regular"}
                foregroundStyle={on ? T.onAccent : T.sub}
                padding={{ horizontal: 13, vertical: 6 }}
                background={on ? T.accent : T.card}
                overlay={on ? undefined : ringStroke("capsule", T.border, 0.75)}
                clipShape="capsule"
                contentShape="rect"
                onTapGesture={() => {
                  if (on) return
                  setOrder(o.key)
                  load(1, o.key)
                }}
              >
                {o.label}
              </Text>
            )
          })}
          <Spacer />
        </HStack>

        {error != null ? (
          <VStack spacing={8} frame={{ maxWidth: Infinity }}>
            <Text font="footnote" foregroundStyle={T.accentText} multilineTextAlignment="center">
              {error}
            </Text>
            <Text
              font="footnote"
              fontWeight="semibold"
              foregroundStyle={T.text}
              padding={{ horizontal: 14, vertical: 8 }}
              background={T.card}
              clipShape={shape(12)}
              contentShape="rect"
              onTapGesture={() => load(1, order)}
            >
              重试
            </Text>
          </VStack>
        ) : null}

        {!loading && works.length === 0 && error == null ? (
          <EmptyState
            icon={kind === "tag" ? "tag.slash" : kind === "cv" ? "person.crop.circle.badge.questionmark" : "building.2"}
            text="没有找到作品。"
          />
        ) : (
          <VStack spacing={8} frame={{ maxWidth: Infinity }}>
            {works.map((w) => (
              <WorkCard key={w.id} work={w} />
            ))}
          </VStack>
        )}

        {loading && works.length === 0 ? (
          <HStack spacing={8} alignment="center" padding={{ vertical: 10 }}>
            <ProgressView />
            <Text font="caption" foregroundStyle={T.sub}>
              加载中…
            </Text>
          </HStack>
        ) : null}

        {!loading && works.length > 0 && works.length < total ? (
          <Text
            font="footnote"
            fontWeight="semibold"
            foregroundStyle={T.onAccent}
            padding={{ vertical: 12 }}
            frame={{ maxWidth: Infinity }}
            background={T.accentText}
            clipShape={shape(16)}
            contentShape="rect"
            onTapGesture={() => load(page + 1, order)}
          >
            加载更多
          </Text>
        ) : null}
      </VStack>
      </ScrollView>
    </ZStack>
  )
}
