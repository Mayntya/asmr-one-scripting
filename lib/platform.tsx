import { Device, Navigation, VStack } from "scripting"

/** 在原生 Mac App 里运行为 true；iPhone / iPad 上为 false。 */
export const isMac: boolean = (() => {
  try {
    return (Device as any).isMac === true
  } catch {
    return false
  }
})()

/** Mac 主窗口的默认内容尺寸（点）。 */
export const MAC_WIN_W = 1180
export const MAC_WIN_H = 820

/** 兜底宽度：优先窗口（scene）宽度，拿不到再用屏幕宽度。 */
export function sceneWidth(): number {
  try {
    const b: any = (Device as any).sceneBounds
    if (b != null && b.width > 0) return b.width
  } catch {}
  try {
    return Device.screen.width
  } catch {
    return 390
  }
}

/**
 * 打开一个模态页。
 *
 * Mac 上 `Navigation.present` 的 `newWindow` 默认是 true——不传的话每开一个页
 * （播放页、详情、队列…）都会弹出一个新窗口。这里统一改成开在当前窗口里，
 * 并给一个合适的默认尺寸，省得每个调用点都写一遍。iPhone 上原样转发。
 */
export function present(options: any): Promise<any> {
  if (!isMac || options == null || typeof options !== "object") return Navigation.present(options)
  const next: any = { ...options }
  if (next.newWindow == null) next.newWindow = false
  if (next.width == null) next.width = 640
  if (next.height == null) next.height = 780
  // 模态页是独立窗口里的新根视图，继承不到主界面的字号放大，这里补上
  if (next.element != null) {
    const inner = next.element
    next.element = (
      <VStack spacing={0} frame={{ maxWidth: Infinity, maxHeight: Infinity }} dynamicTypeSize="xxLarge">
        {inner}
      </VStack>
    )
  }
  return Navigation.present(next)
}
