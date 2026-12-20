// Mac 菜单栏小控制条：跟着 ASMR One 主脚本的心跳走。
// 数据走 Storage 共享域（asmr.mac.now / asmr.mac.cmd），见 lib/macbridge.ts。
// 用法：Mac App → 工具 → 脚本集成 → 菜单栏脚本，把这个项目放进一个槽位。
// @ts-ignore MacMenuBar / MacMenuBarStatus 只在 Mac 版的 scripting 模块里有导出，iPhone 上的 dts 会报导不存；运行时只在 Mac 菜单栏脚本里跑
import { Button, HStack, MacMenuBar, MacMenuBarStatus, Text, VStack, useEffect, useState } from "scripting"

type Now = {
  title: string
  sub: string
  playing: boolean
  time: number
  duration: number
  ts: number
}

const NOW_KEY = "asmr.mac.now"
const CMD_KEY = "asmr.mac.cmd"

function readNow(): Now | null {
  try {
    const raw = Storage.get<string>(NOW_KEY)
    if (typeof raw !== "string" || raw.length === 0) return null
    return JSON.parse(raw) as Now
  } catch {
    return null
  }
}

function send(cmd: string) {
  try {
    Storage.set(CMD_KEY, JSON.stringify({ id: Date.now(), cmd }), { shared: true })
  } catch {}
}

function mmss(sec: number) {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, "0")}`
}

function cut(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + "…" : s
}

function Panel({ now }: { now: Now }) {
  return (
    <VStack spacing={8} padding={14} alignment="leading" frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <Text font="headline" fontWeight="semibold" lineLimit={2}>
        {now.title}
      </Text>
      {now.sub.length > 0 ? (
        <Text font="caption" lineLimit={1}>
          {now.sub}
        </Text>
      ) : null}
      <Text font="caption">{`${mmss(now.time)} / ${mmss(now.duration)}`}</Text>
      <HStack spacing={10}>
        <Button title="上一首" systemImage="backward.fill" action={() => send("prev")} />
        <Button
          title={now.playing ? "暂停" : "播放"}
          systemImage={now.playing ? "pause.fill" : "play.fill"}
          action={() => send("toggle")}
        />
        <Button title="下一首" systemImage="forward.fill" action={() => send("next")} />
      </HStack>
    </VStack>
  )
}

function Status() {
  const [now, setNow] = useState<Now | null>(() => readNow())

  useEffect(() => {
    let alive = true
    const tick = () => {
      if (!alive) return
      setNow(readNow())
      setTimeout(tick, 1000)
    }
    const id = setTimeout(tick, 1000)
    return () => {
      alive = false
      clearTimeout(id)
    }
  }, [])

  // 主脚本没跑、或者心跳断了：只挂个图标，点了没反应也无所谓
  if (now == null || Date.now() - now.ts > 10000) {
    return <Button title="ASMR One" systemImage="headphones" buttonStyle="plain" accessibilityLabel="ASMR One" action={() => {}} />
  }

  return (
    <HStack spacing={2} alignment="center">
      <Button
        title=""
        systemImage="backward.fill"
        buttonStyle="plain"
        accessibilityLabel="上一首"
        action={() => send("prev")}
      />
      <Button
        title=""
        systemImage={now.playing ? "pause.fill" : "play.fill"}
        buttonStyle="plain"
        accessibilityLabel={now.playing ? "暂停" : "播放"}
        action={() => send("toggle")}
      />
      <Button
        title=""
        systemImage="forward.fill"
        buttonStyle="plain"
        accessibilityLabel="下一首"
        action={() => send("next")}
      />
      <Button
        title={cut(now.title, 14)}
        buttonStyle="plain"
        accessibilityLabel="打开播放控制"
        action={() => {
          MacMenuBar.present(<Panel now={now} />, { width: 340, height: 200 }).catch(() => {})
        }}
      />
    </HStack>
  )
}

MacMenuBarStatus.present(<Status />).catch(() => {})
