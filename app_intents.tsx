import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { WIDGET_CMD_KEY, readWidgetState, writeWidgetState } from "./lib/widgetbridge"

export type WidgetAction = "toggle" | "prev" | "next"

/**
 * 桌面小组件播放控制 Intent。
 *
 * 点击后：
 * 1. 把控制指令写入共享域（后台保活的主脚本 1 秒内消费并操作 AVPlayer）；
 * 2. 乐观更新共享状态并立刻 reloadAll，保证按钮视觉零延迟响应。
 */
export const WidgetPlayerIntent = AppIntentManager.register<WidgetAction>({
  name: "AsmrWidgetPlayerAction",
  protocol: AppIntentProtocol.AudioPlaybackIntent,
  perform: async (action: WidgetAction) => {
    const now = Date.now()
    try {
      Storage.set(
        WIDGET_CMD_KEY,
        JSON.stringify({ id: `${now}-${Math.random().toString(36).slice(2, 7)}`, cmd: action, ts: now }),
        { shared: true }
      )
    } catch {}

    const cur = readWidgetState()
    if (cur != null) {
      if (action === "toggle") {
        cur.playing = !cur.playing
      } else if (action === "next" && cur.count > 0) {
        cur.index = (cur.index + 1) % cur.count
        cur.time = 0
        cur.playing = true
      } else if (action === "prev" && cur.count > 0) {
        cur.index = (cur.index - 1 + cur.count) % cur.count
        cur.time = 0
        cur.playing = true
      }
      cur.ts = now
      writeWidgetState(cur)
    }

    Widget.reloadAll()
  },
})
