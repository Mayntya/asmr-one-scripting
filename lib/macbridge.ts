import { player } from "./player"
import { isMac } from "./platform"

/** 共享域里跟菜单栏小脚本（mac_menu_bar_status.tsx）交换的两个键。 */
export const MAC_NOW_KEY = "asmr.mac.now"
export const MAC_CMD_KEY = "asmr.mac.cmd"

export type MacNow = {
  title: string
  sub: string
  playing: boolean
  time: number
  duration: number
  ts: number
}

/** 上次看到的命令原文；启动时先读一次，免得把历史命令当成新命令执行。 */
let lastCmd: string | null = null

export function macTick() {
  if (!isMac) return
  try {
    const s = player.state
    const w = s.work
    if (w == null) return
    const tr = s.tracks[s.index]
    const now: MacNow = {
      title: tr?.title ?? w.title,
      sub: w.circle,
      playing: s.playing,
      time: s.time,
      duration: s.duration,
      ts: Date.now(),
    }
    Storage.set(MAC_NOW_KEY, JSON.stringify(now), { shared: true })
  } catch {}
  try {
    const raw = Storage.get<string>(MAC_CMD_KEY)
    if (typeof raw !== "string" || raw.length === 0) return
    if (lastCmd == null) {
      lastCmd = raw
      return
    }
    if (raw === lastCmd) return
    lastCmd = raw
    const cmd = JSON.parse(raw)?.cmd
    if (cmd === "toggle") player.toggle()
    else if (cmd === "next") player.next()
    else if (cmd === "prev") player.prev()
  } catch {}
}
