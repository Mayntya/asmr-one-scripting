import { HStack, Image, Text, VStack, useEffect, useState } from "scripting"
import { glass, shape, usePalette } from "../lib/theme"
import { checkUpdate, openUpdate, skipVersion, subscribeUpdate, updateState } from "../lib/update"
import { GLASS_SHADOW, glassRim } from "./parts"

/** 订阅一次，状态一变就重绘。 */
export function useUpdate() {
  const [, bump] = useState(0)
  useEffect(() => {
    const unsub = subscribeUpdate(() => bump((n) => n + 1))
    checkUpdate()
    return () => unsub()
  }, [])
  return updateState()
}

/**
 * 发现新版本时挂在浏览页顶部的提示条。
 * 只提示、不安装——装走的是 Scripting 自己的导入流程（会弹系统确认）。
 */
export function UpdateBanner() {
  const T = usePalette()
  const s = useUpdate()
  if (s.latest == null || !s.fresh || s.skipped) return null
  return (
    <HStack
      spacing={10}
      padding={{ horizontal: 14, vertical: 11 }}
      frame={{ maxWidth: Infinity }}
      alignment="center"
      glassEffect={glass(18)}
      background={T.glassTint}
      overlay={glassRim(18, T, 0.85)}
      clipShape={shape(18)}
      shadow={GLASS_SHADOW}
    >
      <Image systemName="arrow.down.circle.fill" font="title3" foregroundStyle={T.accent} />
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
        <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
          {`发现新版本 v${s.latest.version}`}
        </Text>
        <Text font="caption2" foregroundStyle={T.sub} lineLimit={2} multilineTextAlignment="leading">
          {s.latest.notes.length > 0 ? s.latest.notes : "点右侧更新到最新版。"}
        </Text>
      </VStack>
      <Text
        font="subheadline"
        fontWeight="semibold"
        foregroundStyle={T.onAccent}
        padding={{ horizontal: 12, vertical: 6 }}
        background={T.accent}
        clipShape={shape(11)}
        contentShape="rect"
        onTapGesture={() => openUpdate()}
      >
        更新
      </Text>
      <Image
        systemName="xmark"
        font="footnote"
        fontWeight="semibold"
        foregroundStyle={T.faint}
        frame={{ width: 22, height: 22 }}
        contentShape="rect"
        onTapGesture={() => skipVersion()}
      />
    </HStack>
  )
}
