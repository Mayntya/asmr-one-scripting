import { Capsule, Circle, HStack, Image, Navigation, Rectangle, RoundedRectangle, Spacer, Text, VStack, ZStack } from "scripting"
import type { Color } from "scripting"
import { isMac } from "../lib/platform"
import { glass, shape, usePalette } from "../lib/theme"

/** 沿圆角 / 胶囊 / 圆形曲线描边的 overlay，替代直角 border，彻底消除圆角裁切毛刺。 */
export function ringStroke(radius: number | "capsule" | "circle", color: Color, width = 1) {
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
  const sidePad = back === true || (right != null && right.length > 0) || trailing != null ? 56 : 0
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
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(18)} />}
            shadow={LIFT}
            contentShape="circle"
            onTapGesture={() => dismiss()}
          >
            <Rectangle fill={T.veil} frame={{ width: 36, height: 36 }} clipShape={shape(18)} />
            <Image systemName="chevron.left" font="callout" fontWeight="semibold" foregroundStyle={T.text} />
          </ZStack>
        ) : null}
        <Spacer />
        {right != null ? (
          <Text
            font="body"
            fontWeight="semibold"
            foregroundStyle={T.accentText}
            contentShape="rect"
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

/** 分段切换条（发现页三频道等使用）。 */
export function SegmentedBar<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: T; label: string }[]
  value: T
  onChange: (key: T) => void
}) {
  const T = usePalette()
  return (
    <HStack
      spacing={4}
      padding={3}
      background={T.card}
      overlay={ringStroke(14, T.border, 0.75)}
      clipShape={shape(14)}
      frame={{ maxWidth: Infinity }}
    >
      {items.map((it) => {
        const active = it.key === value
        return (
          <HStack
            key={it.key}
            spacing={0}
            padding={{ vertical: isMac ? 8 : 7 }}
            frame={{ maxWidth: Infinity }}
            background={active ? T.accent : undefined}
            clipShape={shape(11)}
            contentShape="rect"
            onTapGesture={() => {
              if (!active) onChange(it.key)
            }}
          >
            <Text
              font="subheadline"
              fontWeight={active ? "semibold" : "medium"}
              foregroundStyle={active ? T.onAccent : T.sub}
              lineLimit={1}
            >
              {it.label}
            </Text>
          </HStack>
        )
      })}
    </HStack>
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
      overlay={ringStroke(18, T.border, 0.75)}
      clipShape={shape(18)}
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
      contentShape="rect"
      onTapGesture={fn}
      background={veil}
      clipShape={shape(25)}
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
          background={veil}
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
