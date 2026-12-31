import {
  HStack,
  Image,
  Navigation,
  NavigationStack,
  ProgressView,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import type { TrackNode } from "../lib/api"
import { assetUrl, fetchText } from "../lib/api"
import { shape, usePalette } from "../lib/theme"
import { ringStroke } from "./parts"

/** 图片预览弹层：支持多图上下张切换。 */
export function ImagePreviewSheet({ images, initialIndex }: { images: TrackNode[]; initialIndex: number }) {
  const T = usePalette()
  const dismiss = Navigation.useDismiss()
  const safeInit = Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1))
  const [idx, setIdx] = useState(safeInit)
  const cur = images[idx]
  const src = cur?.url != null ? assetUrl(cur.url) : ""

  return (
    <NavigationStack navigationBarVisibility="hidden" navigationBarBackButtonHidden>
      <VStack
        spacing={0}
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
        background={T.bg}
        safeAreaPadding={{ top: true, bottom: true }}
      >
        <HStack spacing={10} padding={{ horizontal: 16, vertical: 10 }} frame={{ maxWidth: Infinity }} alignment="center">
          <ZStack
            frame={{ width: 34, height: 34 }}
            background={T.veil}
            clipShape="circle"
            contentShape="circle"
            onTapGesture={() => dismiss()}
          >
            <Image systemName="xmark" font="footnote" fontWeight="bold" foregroundStyle={T.text} />
          </ZStack>
          <Spacer />
          <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
            {cur?.title ?? "图片预览"}
          </Text>
          <Spacer />
          {images.length > 1 ? (
            <Text
              font="caption2"
              fontWeight="semibold"
              foregroundStyle={T.sub}
              padding={{ horizontal: 10, vertical: 5 }}
              background={T.card}
              overlay={ringStroke("capsule", T.border, 0.75)}
              clipShape="capsule"
              monospacedDigit
            >
              {`${idx + 1} / ${images.length}`}
            </Text>
          ) : (
            <ZStack frame={{ width: 34, height: 34 }} />
          )}
        </HStack>

        <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} padding={{ horizontal: 12, vertical: 8 }}>
          {src.length > 0 ? (
            <Image
              key={cur.key}
              imageUrl={src}
              resizable
              scaleToFit
              frame={{ maxWidth: Infinity, maxHeight: Infinity }}
              placeholder={
                <VStack spacing={8}>
                  <ProgressView />
                  <Text font="caption" foregroundStyle={T.sub}>
                    加载图片中…
                  </Text>
                </VStack>
              }
            />
          ) : (
            <Text font="footnote" foregroundStyle={T.sub}>
              没有可预览的图片地址
            </Text>
          )}
        </ZStack>

        {images.length > 1 ? (
          <HStack spacing={12} padding={{ horizontal: 20, top: 8, bottom: 14 }} frame={{ maxWidth: Infinity }} alignment="center">
            <Spacer />
            <HStack
              spacing={6}
              padding={{ horizontal: 16, vertical: 9 }}
              background={T.card}
              overlay={ringStroke("capsule", T.border, 0.75)}
              clipShape="capsule"
              opacity={idx > 0 ? 1 : 0.4}
              contentShape="rect"
              onTapGesture={() => {
                if (idx > 0) setIdx(idx - 1)
              }}
            >
              <Image systemName="chevron.left" font="caption" fontWeight="semibold" foregroundStyle={T.text} />
              <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                上一张
              </Text>
            </HStack>
            <HStack
              spacing={6}
              padding={{ horizontal: 16, vertical: 9 }}
              background={T.card}
              overlay={ringStroke("capsule", T.border, 0.75)}
              clipShape="capsule"
              opacity={idx < images.length - 1 ? 1 : 0.4}
              contentShape="rect"
              onTapGesture={() => {
                if (idx < images.length - 1) setIdx(idx + 1)
              }}
            >
              <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                下一张
              </Text>
              <Image systemName="chevron.right" font="caption" fontWeight="semibold" foregroundStyle={T.text} />
            </HStack>
            <Spacer />
          </HStack>
        ) : null}
      </VStack>
    </NavigationStack>
  )
}

/** 文本 / 台本 / 字幕文件预览弹层。 */
export function TextPreviewSheet({ node }: { node: TrackNode }) {
  const T = usePalette()
  const dismiss = Navigation.useDismiss()
  const [text, setText] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    if (node.url == null || node.url.length === 0) {
      setError("没有可读取的文件地址")
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    fetchText(node.url)
      .then((content) => {
        if (!alive) return
        setText(content)
        setLoading(false)
      })
      .catch((e: any) => {
        if (!alive) return
        setError(String(e?.message ?? e))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [node.url, reload])

  return (
    <NavigationStack navigationBarVisibility="hidden" navigationBarBackButtonHidden>
      <VStack
        spacing={0}
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
        background={T.bg}
        safeAreaPadding={{ top: true, bottom: true }}
      >
        <HStack spacing={10} padding={{ horizontal: 16, vertical: 10 }} frame={{ maxWidth: Infinity }} alignment="center">
          <ZStack
            frame={{ width: 34, height: 34 }}
            background={T.veil}
            clipShape="circle"
            contentShape="circle"
            onTapGesture={() => dismiss()}
          >
            <Image systemName="xmark" font="footnote" fontWeight="bold" foregroundStyle={T.text} />
          </ZStack>
          <Spacer />
          <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
            {node.title}
          </Text>
          <Spacer />
          <ZStack frame={{ width: 34, height: 34 }} />
        </HStack>

        <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />

        <ScrollView frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
          <VStack alignment="leading" spacing={10} padding={{ horizontal: 16, vertical: 14 }} frame={{ maxWidth: Infinity, alignment: "leading" }}>
            {loading ? (
              <HStack spacing={8} padding={{ vertical: 20 }}>
                <ProgressView />
                <Text font="caption" foregroundStyle={T.sub}>
                  正在读取文件…
                </Text>
              </HStack>
            ) : error != null ? (
              <VStack alignment="leading" spacing={10} padding={{ vertical: 16 }}>
                <Text font="footnote" foregroundStyle={T.accentText}>
                  {error}
                </Text>
                <Text
                  font="footnote"
                  fontWeight="semibold"
                  foregroundStyle={T.text}
                  padding={{ horizontal: 14, vertical: 8 }}
                  background={T.card}
                  overlay={ringStroke(12, T.border, 0.75)}
                  clipShape={shape(12)}
                  contentShape="rect"
                  onTapGesture={() => setReload((n) => n + 1)}
                >
                  重试
                </Text>
              </VStack>
            ) : text.trim().length === 0 ? (
              <Text font="footnote" foregroundStyle={T.sub}>
                文件内容为空
              </Text>
            ) : (
              <Text
                font="footnote"
                foregroundStyle={T.text}
                multilineTextAlignment="leading"
                frame={{ maxWidth: Infinity, alignment: "leading" }}
              >
                {text}
              </Text>
            )}
          </VStack>
        </ScrollView>
      </VStack>
    </NavigationStack>
  )
}
