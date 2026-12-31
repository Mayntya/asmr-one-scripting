import {
  HStack,
  Image,
  NavigationStack,
  Rectangle,
  ScrollView,
  Slider,
  Spacer,
  Text,
  VStack,
  ZStack,
  useState,
} from "scripting"
import {
  ACCENTS,
  CUSTOM_PREFIX,
  accentKey,
  currentAccent,
  palette,
  setAccent,
  setThemeMode,
  shape,
  themeMode,
  usePalette,
} from "../lib/theme"
import type { AccentPreset, ThemeMode } from "../lib/theme"
import { AmbientBackdrop, GroupLabel, ListCard, PageHeader, SettingsColumn, ringStroke } from "./parts"

const MODES: { key: ThemeMode; name: string }[] = [
  { key: "system", name: "跟随系统" },
  { key: "light", name: "浅色" },
  { key: "dark", name: "深色" },
]

function ModeMiniPreview({ mode, accent }: { mode: ThemeMode; accent: any }) {
  if (mode === "light") {
    return (
      <VStack
        alignment="leading"
        spacing={6}
        padding={8}
        frame={{ maxWidth: Infinity, height: 62 }}
        background="#F3F0F4"
        clipShape={shape(10)}
      >
        <Rectangle fill="#FFFFFF" frame={{ maxWidth: Infinity, height: 18 }} clipShape={shape(5)} />
        <HStack spacing={4}>
          <Rectangle fill={accent} frame={{ width: 26, height: 10 }} clipShape="capsule" />
          <Rectangle fill="#E2DCE4" frame={{ maxWidth: Infinity, height: 10 }} clipShape="capsule" />
        </HStack>
      </VStack>
    )
  }
  if (mode === "dark") {
    return (
      <VStack
        alignment="leading"
        spacing={6}
        padding={8}
        frame={{ maxWidth: Infinity, height: 62 }}
        background="#141016"
        clipShape={shape(10)}
      >
        <Rectangle fill="#232028" frame={{ maxWidth: Infinity, height: 18 }} clipShape={shape(5)} />
        <HStack spacing={4}>
          <Rectangle fill={accent} frame={{ width: 26, height: 10 }} clipShape="capsule" />
          <Rectangle fill="#2E2A35" frame={{ maxWidth: Infinity, height: 10 }} clipShape="capsule" />
        </HStack>
      </VStack>
    )
  }
  return (
    <ZStack frame={{ maxWidth: Infinity, height: 62 }} clipShape={shape(10)}>
      <HStack spacing={0} frame={{ maxWidth: Infinity, height: 62 }}>
        <Rectangle fill="#F3F0F4" frame={{ maxWidth: Infinity, height: 62 }} />
        <Rectangle fill="#141016" frame={{ maxWidth: Infinity, height: 62 }} />
      </HStack>
      <ZStack frame={{ width: 28, height: 28 }} background="rgba(0,0,0,0.28)" clipShape="circle">
        <Image systemName="circle.lefthalf.filled" font="subheadline" foregroundStyle="#FFFFFF" />
      </ZStack>
    </ZStack>
  )
}

export function AppearancePage({ padTop = 8 }: { padTop?: number } = {}) {
  const T = usePalette()
  const [, bump] = useState(0)
  const active = accentKey()
  const cur = currentAccent()
  const isCustom = cur.key.startsWith(CUSTOM_PREFIX)
  const [hue, setHue] = useState(cur.hue)

  const refresh = () => bump((n) => n + 1)
  const pick = (key: string) => {
    setAccent(key)
    const hit = ACCENTS.find((a) => a.key === key)
    if (hit != null) setHue(hit.hue)
    refresh()
  }

  /** 色块用同一套派生规则算色，跟实际界面完全一致。 */
  const swatchColor = (a: AccentPreset) => palette(T.scheme, a).accent

  const dot = (a: AccentPreset) => {
    const on = active === a.key
    const color = swatchColor(a)
    return (
      <VStack key={a.key} spacing={5} contentShape="rect" onTapGesture={() => pick(a.key)}>
        <ZStack
          frame={{ width: 44, height: 44 }}
          overlay={on ? ringStroke("circle", color, 2) : undefined}
          clipShape="circle"
        >
          <Rectangle fill={color} frame={{ width: 34, height: 34 }} clipShape="circle" />
          {on ? <Image systemName="checkmark" font="caption" fontWeight="bold" foregroundStyle="#FFFFFF" /> : null}
        </ZStack>
        <Text font="caption2" fontWeight={on ? "semibold" : "regular"} foregroundStyle={on ? T.accentText : T.faint} lineLimit={1}>
          {a.name}
        </Text>
      </VStack>
    )
  }

  const customOn = isCustom
  const customColor = palette(T.scheme, { key: "live", name: "自定义", hue, sat: 0.74 }).accent
  const activeMode = themeMode()

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <ScrollView
        navigationBarVisibility="hidden"
        background={<AmbientBackdrop />}
      >
        <SettingsColumn padTop={padTop} padBottom={60}>
          <PageHeader title="外观" back />

          <GroupLabel text="外观模式" />
          <HStack
            spacing={10}
            frame={{ maxWidth: Infinity }}
            animation={{ animation: Animation.spring({ duration: 0.3, bounce: 0.16 }), value: activeMode }}
          >
            {MODES.map((m) => {
              const sel = activeMode === m.key
              return (
                <VStack
                  key={m.key}
                  spacing={8}
                  padding={10}
                  frame={{ maxWidth: Infinity }}
                  background={T.card}
                  overlay={ringStroke(18, sel ? T.accent : T.border, sel ? 2 : 0.75)}
                  clipShape={shape(18)}
                  contentShape="rect"
                  onTapGesture={() => {
                    setThemeMode(m.key)
                    refresh()
                  }}
                >
                  <ModeMiniPreview mode={m.key} accent={T.accent} />
                  <HStack spacing={4} frame={{ maxWidth: Infinity }} alignment="center">
                    <Text
                      font="caption"
                      fontWeight={sel ? "semibold" : "medium"}
                      foregroundStyle={sel ? T.text : T.sub}
                      lineLimit={1}
                    >
                      {m.name}
                    </Text>
                    <Spacer />
                    <Image
                      systemName={sel ? "checkmark.circle.fill" : "circle"}
                      font="caption"
                      foregroundStyle={sel ? T.accent : T.faint}
                    />
                  </HStack>
                </VStack>
              )
            })}
          </HStack>

          <GroupLabel text="主题色调" />
          <ListCard>
            <VStack
              spacing={10}
              padding={{ horizontal: 14, top: 14, bottom: 14 }}
              frame={{ maxWidth: Infinity }}
              animation={{ animation: Animation.spring({ duration: 0.3, bounce: 0.18 }), value: active }}
            >
              {[ACCENTS.slice(0, 6), ACCENTS.slice(6)].map((row, i) => (
                <HStack key={i} spacing={10} frame={{ maxWidth: Infinity }}>
                  {row.map(dot)}
                  <Spacer />
                </HStack>
              ))}
            </VStack>
          </ListCard>

          <GroupLabel text="自定义色调" />
          <ListCard>
            <VStack spacing={10} padding={{ horizontal: 14, vertical: 14 }} frame={{ maxWidth: Infinity }}>
              <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
                <Rectangle fill={customColor} frame={{ width: 24, height: 24 }} clipShape="circle" />
                <Text font="body" foregroundStyle={T.text}>
                  色相
                </Text>
                <Spacer />
                <Text font="footnote" foregroundStyle={T.faint} monospacedDigit>
                  {`${Math.round(hue)}°`}
                </Text>
                {customOn ? (
                  <Text
                    font="caption2"
                    fontWeight="semibold"
                    foregroundStyle={T.accentText}
                    padding={{ horizontal: 8, vertical: 3 }}
                    background={T.accentSoft}
                    clipShape="capsule"
                  >
                    使用中
                  </Text>
                ) : null}
              </HStack>
              <Rectangle
                fill={{
                  colors: ["#FF3B30", "#FF9500", "#FFCC00", "#34C759", "#00C7BE", "#007AFF", "#AF52DE", "#FF2D55", "#FF3B30"],
                  startPoint: "leading",
                  endPoint: "trailing",
                }}
                frame={{ maxWidth: Infinity, height: 6 }}
                clipShape="capsule"
              />
              <Slider
                min={0}
                max={360}
                step={1}
                value={hue}
                tint={customColor}
                onChanged={(v: number) => setHue(v)}
                onEditingChanged={(editing: boolean) => {
                  if (!editing) pick(CUSTOM_PREFIX + Math.round(hue))
                }}
              />
            </VStack>
          </ListCard>

          <GroupLabel text="实时预览" />
          <VStack
            spacing={0}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
            background={T.card}
            overlay={ringStroke(18, T.border, 0.75)}
            clipShape={shape(18)}
          >
            <VStack spacing={12} padding={14} frame={{ maxWidth: Infinity }}>
              <HStack spacing={12} frame={{ maxWidth: Infinity }} alignment="center">
                <ZStack frame={{ width: 64, height: 48 }} background={T.accentSoft} clipShape={shape(10)}>
                  <Image systemName="headphones" font="title3" foregroundStyle={T.accent} />
                </ZStack>
                <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity }}>
                  <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
                    示例作品标题
                  </Text>
                  <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
                    社团名 · 42:18 · ★ 4.90
                  </Text>
                </VStack>
              </HStack>
              <HStack spacing={8} frame={{ maxWidth: Infinity }} alignment="center">
                <HStack
                  spacing={5}
                  padding={{ horizontal: 14, vertical: 7 }}
                  background={T.accent}
                  clipShape="capsule"
                  alignment="center"
                >
                  <Image systemName="play.fill" font="caption2" foregroundStyle={T.onAccent} />
                  <Text font="footnote" fontWeight="semibold" foregroundStyle={T.onAccent}>
                    播放
                  </Text>
                </HStack>
                <HStack
                  spacing={5}
                  padding={{ horizontal: 14, vertical: 7 }}
                  background={T.rowBg}
                  clipShape="capsule"
                  alignment="center"
                >
                  <Image systemName="heart" font="caption2" foregroundStyle={T.text} />
                  <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                    收藏
                  </Text>
                </HStack>
                <Spacer />
                <Text font="caption2" foregroundStyle={T.faint}>
                  {activeMode === "system" ? "跟随系统" : activeMode === "light" ? "浅色" : "深色"}
                </Text>
              </HStack>
            </VStack>
            <HStack spacing={0} frame={{ maxWidth: Infinity, height: 3 }} background={T.rowBgHi}>
              <Rectangle fill={T.accent} frame={{ width: 120, height: 3 }} />
              <Spacer />
            </HStack>
          </VStack>
        </SettingsColumn>
      </ScrollView>
    </ZStack>
  )
}

/** 外观设置必须放在独立 sheet 里。改色会让所有页面重绘，push 页的导航栈
 * 会被顶回根页——用户看到的就是「一换色就跳回首页」。sheet 是独立宿主，
 * 重绘只会画在它自己身上。 */
export function AppearanceSheet() {
  return (
    <NavigationStack>
      <AppearancePage padTop={12} />
    </NavigationStack>
  )
}
