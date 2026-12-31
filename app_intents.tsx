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
    // 仅在主脚本心跳尚活跃时做乐观更新，避免主程序已挂起时小组件显示假播放态
    if (cur != null && (cur.playing || now - cur.ts < 45000)) {
      if (action === "toggle") {
        cur.playing = !cur.playing
      } else if (action === "next" && cur.count > 0) {
        cur.index = (cur.index + 1) % cur.count
        if (typeof cur.nextTitle === "string" && cur.nextTitle.length > 0) cur.title = cur.nextTitle
        cur.time = 0
        cur.playing = true
      } else if (action === "prev" && cur.count > 0) {
        cur.index = (cur.index - 1 + cur.count) % cur.count
        if (typeof cur.prevTitle === "string" && cur.prevTitle.length > 0) cur.title = cur.prevTitle
        cur.time = 0
        cur.playing = true
      }
      cur.ts = now
      writeWidgetState(cur)
    }

    Widget.reloadAll()
  },
})
