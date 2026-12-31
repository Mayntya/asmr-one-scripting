import {
  Capsule,
  Circle,
  GeometryReader,
  HStack,
  Image,
  Navigation,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import type { Color, ShapeStyle } from "scripting"
import { isMac } from "../lib/platform"
import { glass, glassCapsule, shape, usePalette } from "../lib/theme"
import type { Palette } from "../lib/theme"

/** 沿圆角 / 胶囊 / 圆形曲线描边的 overlay，替代直角 border，彻底消除圆角裁切毛刺。 */
export function ringStroke(radius: number | "capsule" | "circle", color: ShapeStyle, width = 1) {
  const inset = width / 2
  const stroke = { shapeStyle: color, strokeStyle: { lineWidth: width } }
  if (radius === "circle") {
    return <Circle stroke={stroke} padding={inset} allowsHitTesting={false} />
  }
  if (radius === "capsule") {
    return <Capsule stroke={stroke} padding={inset} allowsHitTesting={false} />
  }
  return (
    <RoundedRectangle
      cornerRadius={Math.max(0, radius - inset)}
      style="continuous"
      stroke={stroke}
      padding={inset}
      allowsHitTesting={false}
    />
  )
}

/** 顶部受光的 Liquid Glass 高光边缘描边。 */
export function glassRim(radius: number | "capsule" | "circle", T: Palette, width = 0.85) {
  return ringStroke(
    radius,
    {
      colors: [T.glassEdge, T.border, "rgba(255, 255, 255, 0.03)"],
      startPoint: "top",
      endPoint: "bottom",
    },
    width
  )
}

/** 玻璃控件的通用投影。 */
export const GLASS_SHADOW = { color: "rgba(0, 0, 0, 0.22)" as Color, radius: 16, y: 6 }

/** 页面柔光底景：在顶部铺一层随主题色变化的克制渐变晕染，让液态玻璃有色彩可折射。 */
export function AmbientBackdrop() {
  const T = usePalette()
  return (
    <ZStack
      frame={{ maxWidth: Infinity, maxHeight: Infinity }}
      alignment="top"
      allowsHitTesting={false}
    >
      <Rectangle fill={T.bg} ignoresSafeArea />
      <Rectangle
        fill={{
          colors: [T.ambientGlow, "rgba(0, 0, 0, 0)"],
          startPoint: "top",
          endPoint: "bottom",
        }}
        frame={{ maxWidth: Infinity, height: 340 }}
        ignoresSafeArea
      />
    </ZStack>
  )
}

/** 交互式 Liquid Glass 胶囊按钮/标签。 */
export function GlassPill({
  label,
  icon,
  active = false,
  compact = false,
  onTap,
}: {
  label: string
  icon?: string
  active?: boolean
  compact?: boolean
  onTap: () => void
}) {
  const T = usePalette()
  return (
    <HStack
      spacing={compact ? 4 : 5}
      padding={{ horizontal: compact ? 10 : 14, vertical: compact ? 5 : 7 }}
      glassEffect={glassCapsule()}
      background={active ? T.accent : T.glassTint}
      overlay={active ? ringStroke("capsule", "rgba(255, 255, 255, 0.32)", 0.8) : glassRim("capsule", T, 0.8)}
      clipShape="capsule"
      shadow={active ? { color: T.accentSoft, radius: 8, y: 3 } : undefined}
      alignment="center"
      contentShape="capsule"
      onTapGesture={onTap}
      animation={{ animation: Animation.spring({ duration: 0.32, bounce: 0.14 }), value: active ? 1 : 0 }}
    >
      {icon != null ? (
        <Image
          systemName={icon}
          font={compact ? "caption2" : "caption"}
          fontWeight="semibold"
          foregroundStyle={active ? T.onAccent : T.accentText}
        />
      ) : null}
      <Text
        font={compact ? "caption2" : "subheadline"}
        fontWeight="semibold"
        foregroundStyle={active ? T.onAccent : T.sub}
        lineLimit={1}
      >
        {label}
      </Text>
    </HStack>
  )
}

export function PageHeader({
  title,
  right,
  onRight,
  back,
  trailing,
}: {
  title: string
  right?: string
  onRight?: () => void
  back?: boolean
  /** 右侧额外控件（圆形按钮之类），排在 right 文字后面。 */
  trailing?: any
}) {
  const T = usePalette()
  const dismiss = Navigation.useDismiss()
  const sidePad = back === true || (right != null && right.length > 0) || trailing != null ? 68 : 0
  return (
    <ZStack frame={{ maxWidth: Infinity, minHeight: 40 }}>
      <Text
        font="title3"
        fontWeight="bold"
        foregroundStyle={T.text}
        lineLimit={1}
        padding={{ horizontal: sidePad }}
      >
        {title}
      </Text>
      <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
        {back === true ? (
          <ZStack
            frame={{ width: 36, height: 36 }}
            glassEffect={glass(18)}
            background={T.glassTint}
            overlay={glassRim("circle", T, 0.85)}
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(18)} />}
            clipShape="circle"
            shadow={LIFT}
            contentShape="circle"
            onTapGesture={() => dismiss()}
          >
            <Image systemName="chevron.left" font="callout" fontWeight="semibold" foregroundStyle={T.text} />
          </ZStack>
        ) : null}
        <Spacer />
        {right != null ? (
          <Text
            font="subheadline"
            fontWeight="semibold"
            foregroundStyle={T.accentText}
            padding={{ horizontal: 13, vertical: 7 }}
            glassEffect={glassCapsule()}
            background={T.glassTint}
            overlay={glassRim("capsule", T, 0.8)}
            clipShape="capsule"
            contentShape="capsule"
            onTapGesture={() => onRight?.()}
          >
            {right}
          </Text>
        ) : null}
        {trailing ?? null}
      </HStack>
    </ZStack>
  )
}

export function SectionLabel({ text, right }: { text: string; right?: string }) {
  const T = usePalette()
  return (
    <HStack frame={{ maxWidth: Infinity }} padding={{ top: 4 }} alignment="center">
      <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
        {text}
      </Text>
      <Spacer />
      {right != null ? (
        <Text font="footnote" foregroundStyle={T.faint}>
          {right}
        </Text>
      ) : null}
    </HStack>
  )
}

export function EmptyState({ icon, text }: { icon: string; text: string }) {
  const T = usePalette()
  return (
    <VStack spacing={10} padding={{ top: 80 }} frame={{ maxWidth: Infinity }}>
      <Image systemName={icon} font="largeTitle" foregroundStyle={T.cardHi} />
      <Text font="footnote" foregroundStyle={T.sub} multilineTextAlignment="center">
        {text}
      </Text>
    </VStack>
  )
}

/** 设置页居中列容器：Mac 上限宽 680pt 居中（对齐 macOS 系统设置），iOS 保持全宽边距。 */
export function SettingsColumn({
  children,
  padTop = 8,
  padBottom = 60,
  spacing = 12,
}: {
  children: any
  padTop?: number
  padBottom?: number
  spacing?: number
}) {
  if (isMac) {
    return (
      <HStack spacing={0} frame={{ maxWidth: Infinity }} alignment="top">
        <Spacer />
        <VStack
          spacing={spacing}
          padding={{ horizontal: 20, top: padTop, bottom: padBottom }}
          frame={{ maxWidth: 680 }}
        >
          {children}
        </VStack>
        <Spacer />
      </HStack>
    )
  }
  return (
    <VStack
      spacing={spacing}
      padding={{ horizontal: 16, top: padTop, bottom: padBottom }}
      frame={{ maxWidth: Infinity }}
    >
      {children}
    </VStack>
  )
}

/** Liquid Glass 滑动分段切换条：单枚持久化玻璃胶囊随弹簧平滑滑移。 */
export function SegmentedBar<T extends string>({
  items,
  value,
  onChange,
  compact = false,
}: {
  items: { key: T; label: string }[]
  value: T
  onChange: (key: T) => void
  compact?: boolean
}) {
  const T = usePalette()
  const trackH = compact ? (isMac ? 32 : 30) : isMac ? 42 : 38
  const pad = compact ? 3 : 4
  const thumbH = trackH - pad * 2
  const activeIdx = Math.max(
    0,
    items.findIndex((it) => it.key === value)
  )

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: Infinity, height: trackH }}
      glassEffect={glassCapsule()}
      background={T.glassTint}
      overlay={glassRim("capsule", T, 0.85)}
      clipShape="capsule"
      shadow={compact ? undefined : GLASS_SHADOW}
    >
      <GeometryReader>
        {(proxy) => {
          const innerW = Math.max(0, proxy.size.width - pad * 2)
          const segW = items.length > 0 ? innerW / items.length : innerW
          return (
            <ZStack frame={{ width: proxy.size.width, height: trackH }} alignment="leading">
              <ZStack
                frame={{ width: Math.max(0, segW), height: thumbH }}
                glassEffect={glassCapsule()}
                background={T.accent}
                overlay={ringStroke("capsule", "rgba(255, 255, 255, 0.32)", 0.8)}
                clipShape="capsule"
                shadow={{ color: T.accentSoft, radius: 10, y: 3 }}
                offset={{ x: pad + activeIdx * segW, y: 0 }}
                animation={{ animation: Animation.spring({ duration: 0.38, bounce: 0.16 }), value: activeIdx }}
                allowsHitTesting={false}
              />
              <HStack spacing={0} padding={{ horizontal: pad }} frame={{ width: proxy.size.width, height: trackH }}>
                {items.map((it) => {
                  const active = it.key === value
                  return (
                    <HStack
                      key={it.key}
                      spacing={0}
                      frame={{ width: Math.max(0, segW), height: thumbH }}
                      contentShape="capsule"
                      onTapGesture={() => {
                        if (!active) onChange(it.key)
                      }}
                    >
                      <Text
                        font={compact ? "caption2" : "subheadline"}
                        fontWeight={active ? "semibold" : "medium"}
                        foregroundStyle={active ? T.onAccent : T.sub}
                        lineLimit={1}
                        animation={{ animation: Animation.smooth({ duration: 0.22 }), value: active ? 1 : 0 }}
                      >
                        {it.label}
                      </Text>
                    </HStack>
                  )
                })}
              </HStack>
            </ZStack>
          )
        }}
      </GeometryReader>
    </VStack>
  )
}

/** 分组小标题：Apple 设置页那种清晰分组标题。 */
export function GroupLabel({ text }: { text: string }) {
  const T = usePalette()
  return (
    <Text
      font="footnote"
      fontWeight="semibold"
      foregroundStyle={T.sub}
      padding={{ horizontal: 6, top: 8, bottom: 2 }}
      frame={{ maxWidth: Infinity, alignment: "leading" }}
    >
      {text}
    </Text>
  )
}

/** 一组圆角列表。行间分隔线由 ListRow 自己画。 */
export function ListCard({ children }: { children: any }) {
  const T = usePalette()
  return (
    <VStack
      spacing={0}
      background={T.card}
      overlay={glassRim(18, T, 0.8)}
      clipShape={shape(18)}
      shadow={{
        color: (T.scheme === "dark" ? "rgba(0,0,0,0.22)" : "rgba(18,16,24,0.06)") as Color,
        radius: 14,
        y: 4,
      }}
      frame={{ maxWidth: Infinity }}
    >
      {children}
    </VStack>
  )
}

export function ListRow({
  icon,
  iconBg,
  iconFg,
  imageUrl,
  title,
  detail,
  value,
  dot,
  badge,
  badgeBg,
  badgeFg,
  chevron,
  checked,
  last,
  danger,
  onTap,
}: {
  icon?: string
  /** 语义彩色图标底色；不传则用主题淡底。 */
  iconBg?: Color
  /** 显式图标前景色；传了 iconBg 时默认白色。 */
  iconFg?: Color
  /** 左侧改用封面缩略图（横图比例，不用方块）。 */
  imageUrl?: string
  title: string
  detail?: string
  value?: string
  /** 右侧 value 前的小状态圆点。 */
  dot?: Color
  /** 右侧胶囊角标。 */
  badge?: string
  badgeBg?: Color
  badgeFg?: Color
  chevron?: boolean
  checked?: boolean
  last?: boolean
  danger?: boolean
  onTap?: () => void
}) {
  const T = usePalette()
  const resolvedIconFg: Color =
    iconFg ?? (iconBg != null ? "#FFFFFF" : danger === true ? T.accent : T.accentText)
  const resolvedIconBg: Color = iconBg ?? T.accentSoft
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity }}>
      <HStack
        spacing={12}
        padding={{ horizontal: 14, vertical: 12 }}
        frame={{ maxWidth: Infinity }}
        alignment="center"
        contentShape="rect"
        onTapGesture={onTap}
      >
        {imageUrl != null ? (
          <Image
            imageUrl={imageUrl}
            resizable
            scaleToFill
            aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
            frame={{ width: 44, height: 33 }}
            clipShape={shape(8)}
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(8)} />}
            placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: 44, height: 33 }} />}
          />
        ) : icon != null ? (
          <ZStack
            frame={{ width: 30, height: 30 }}
            background={resolvedIconBg}
            clipShape={shape(8)}
          >
            <Image
              systemName={icon}
              font="footnote"
              fontWeight="semibold"
              foregroundStyle={resolvedIconFg}
            />
          </ZStack>
        ) : null}
        <VStack alignment="leading" spacing={2}>
          <Text font="body" foregroundStyle={danger === true ? T.accent : T.text} lineLimit={1}>
            {title}
          </Text>
          {detail != null ? (
            <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
              {detail}
            </Text>
          ) : null}
        </VStack>
        <Spacer />
        {dot != null ? (
          <Rectangle fill={dot} frame={{ width: 10, height: 10 }} clipShape="circle" />
        ) : null}
        {badge != null ? (
          <Text
            font="caption2"
            fontWeight="semibold"
            foregroundStyle={badgeFg ?? T.onAccent}
            padding={{ horizontal: 8, vertical: 3 }}
            background={badgeBg ?? T.accent}
            clipShape="capsule"
            lineLimit={1}
          >
            {badge}
          </Text>
        ) : null}
        {value != null ? (
          <Text font="subheadline" foregroundStyle={T.faint} lineLimit={1}>
            {value}
          </Text>
        ) : null}
        {checked === true ? (
          <Image systemName="checkmark" font="body" fontWeight="semibold" foregroundStyle={T.accentText} />
        ) : null}
        {chevron === true ? (
          <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.faint} />
        ) : null}
      </HStack>
      {last === true ? null : (
        <Rectangle
          fill={T.border}
          frame={{ maxWidth: "infinity", height: 0.5 }}
          padding={{ leading: imageUrl != null || icon != null ? 56 : 14 }}
        />
      )}
    </VStack>
  )
}

const SHADE: Color = "rgba(0, 0, 0, 0.28)"
/** 玻璃控件的投影，弹层和胶囊共用。 */
export const LIFT = { color: "rgba(0, 0, 0, 0.38)" as Color, radius: 26, y: 9 }

/** 自绘确认弹层。系统 confirmationDialog 在这个 App 里会把导航栈顶掉，
 *  还会被渲染到屏幕最底部，所以自己画。父视图必须是 ZStack。
 *  造型跟 iOS 26 对齐：一块玻璃卡片 + 两个独立胶囊玻璃按钮。 */
export function ConfirmLayer({
  title,
  message,
  action = "删除",
  danger = true,
  onAction,
  onCancel,
}: {
  title: string
  message: string
  action?: string
  danger?: boolean
  onAction: () => void
  onCancel: () => void
}) {
  const T = usePalette()
  const veil: Color = T.veil
  const lift = LIFT
  const pill = (label: string, color: Color, fn: () => void) => (
    <HStack
      frame={{ maxWidth: Infinity, minHeight: 50 }}
      contentShape="capsule"
      onTapGesture={fn}
      glassEffect={glassCapsule()}
      background={veil}
      overlay={glassRim("capsule", T, 0.85)}
      clipShape="capsule"
      shadow={lift}
    >
      <Text font="body" fontWeight="semibold" foregroundStyle={color}>
        {label}
      </Text>
    </HStack>
  )
  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <Rectangle
        fill={SHADE}
        ignoresSafeArea
        frame={{ maxWidth: Infinity, maxHeight: Infinity }}
        onTapGesture={onCancel}
      />
      <VStack spacing={10} frame={{ maxWidth: 296 }}>
        <VStack
          alignment="leading"
          spacing={7}
          padding={{ horizontal: 22, vertical: 20 }}
          frame={{ maxWidth: Infinity }}
          glassEffect={glass(28)}
          background={veil}
          overlay={glassRim(28, T, 0.85)}
          clipShape={shape(28)}
          shadow={lift}
        >
          <Text
            font="headline"
            fontWeight="semibold"
            foregroundStyle={T.text}
            multilineTextAlignment="leading"
          >
            {title}
          </Text>
          <Text font="subheadline" foregroundStyle={T.subText} multilineTextAlignment="leading">
            {message}
          </Text>
        </VStack>
        {pill(action, danger ? T.accent : T.accentText, onAction)}
        {pill("取消", T.text, onCancel)}
      </VStack>
    </ZStack>
  )
}
