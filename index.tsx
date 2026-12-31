import { AppEvents, Button, HStack, Image, Label, Navigation, NavigationStack, Script, Spacer, Tab, TabView, Text, useEffect, useObservable, useState, VStack, ZStack } from "scripting"
import { player } from "./lib/player"
import { refreshAccount } from "./lib/api"
import { library } from "./lib/store"
import { ensureUpdateCheck } from "./lib/update"
import { usePalette, themeMode, glass, shape } from "./lib/theme"
import { isMac, MAC_WIN_W, MAC_WIN_H } from "./lib/platform"
import { initMacBridge, macTick } from "./lib/macbridge"
import { initWidgetBridge, syncWidgetState, widgetTick } from "./lib/widgetbridge"
import { markSetting } from "./lib/syncstamp"
import { autoSyncIfDue, onSidebarSync } from "./lib/webdav"
import type { ColorScheme } from "scripting"
import { DiscoverPage } from "./ui/DiscoverPage"
import { FavoritesPage, HistoryPage } from "./ui/LibraryPage"
import { MiniPlayer } from "./ui/PlayerView"
import { ProfilePage } from "./ui/ProfilePage"
import { AmbientBackdrop, GLASS_SHADOW, glassRim } from "./ui/parts"

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** App 重挂（modal 重建）时别把 tab 重置回首页。 */
let currentTab = 0

const TABS: { title: string; icon: string; render: (dismiss: () => void) => any }[] = [
  { title: "浏览", icon: "square.grid.2x2", render: (dismiss) => <DiscoverPage onClose={dismiss} /> },
  { title: "资料库", icon: "square.stack.fill", render: (dismiss) => <FavoritesPage onClose={dismiss} /> },
  { title: "最近播放", icon: "clock", render: (dismiss) => <HistoryPage onClose={dismiss} /> },
  { title: "我的", icon: "person.crop.circle", render: (dismiss) => <ProfilePage onClose={dismiss} /> },
]

/** Mac 侧栏收起状态，记上就不用在每次重开窗口时重收。 */
const SIDEBAR_KEY = "asmr.mac.sidebar.collapsed"

function loadCollapsed(): boolean {
  try {
    return Storage.get<boolean>(SIDEBAR_KEY) === true
  } catch {
    return false
  }
}

/** 侧栏一行：展开时图标+文字，收起后只剩图标（浏览器侧栏那套）。 */
function SideRow(props: { icon: string; title: string; selected: boolean; collapsed: boolean; onPick: () => void }) {
  const T = usePalette()
  const [hover, setHover] = useState(false)
  const fg = props.selected ? T.accentText : T.sub
  return (
    <Button
      action={props.onPick}
      buttonStyle="plain"
      accessibilityLabel={props.title}
      help={props.title}
      frame={{ maxWidth: Infinity }}
    >
      <HStack
        spacing={10}
        padding={{ horizontal: props.collapsed ? 0 : 10, vertical: 11 }}
        frame={{ maxWidth: Infinity, alignment: props.collapsed ? "center" : "leading" }}
        glassEffect={props.selected ? glass(12) : undefined}
        background={props.selected ? T.accentSoft : hover ? T.rowBg : undefined}
        overlay={props.selected ? glassRim(12, T, 0.75) : undefined}
        clipShape={shape(12)}
        onHover={setHover}
        animation={{ animation: Animation.smooth({ duration: 0.22 }), value: props.selected ? 2 : hover ? 1 : 0 }}
      >
        <Image systemName={props.icon} font="title3" foregroundStyle={fg} frame={{ width: 28 }} />
        {props.collapsed ? null : (
          <Text
            font="subheadline"
            fontWeight={props.selected ? "semibold" : "regular"}
            foregroundStyle={props.selected ? T.accentText : T.text}
            lineLimit={1}
          >
            {props.title}
          </Text>
        )}
      </HStack>
    </Button>
  )
}

/** 侧栏底部的收起/展开按钮。 */
function SidebarToggle(props: { collapsed: boolean; onToggle: () => void }) {
  const T = usePalette()
  const [hover, setHover] = useState(false)
  const label = props.collapsed ? "展开侧栏" : "收起侧栏"
  return (
    <Button action={props.onToggle} buttonStyle="plain" accessibilityLabel={label} help={label} frame={{ maxWidth: Infinity }}>
      <HStack
        spacing={9}
        padding={{ horizontal: props.collapsed ? 0 : 10, vertical: 10 }}
        frame={{ maxWidth: Infinity, alignment: props.collapsed ? "center" : "leading" }}
        background={hover ? T.rowBg : undefined}
        clipShape={shape(10)}
        onHover={setHover}
      >
        <Image systemName="sidebar.left" font="title3" foregroundStyle={T.sub} frame={{ width: 28 }} />
        {props.collapsed ? null : (
          <Text font="footnote" foregroundStyle={T.sub}>
            {label}
          </Text>
        )}
      </HStack>
    </Button>
  )
}

function App() {
  const T = usePalette()
  const [tab, setTab] = useState(currentTab)
  const [collapsed, setCollapsed] = useState(loadCollapsed)
  const sel = useObservable<number>(currentTab)
  const dismiss = Navigation.useDismiss()
  const forced = themeMode() === "system" ? undefined : (themeMode() as ColorScheme)

  useEffect(() => {
    currentTab = sel.value
  }, [sel.value])

  useEffect(() => {
    // 配了 WebDAV 且开了自动同步的话，进来就顺手同步一次
    autoSyncIfDue()
    if (!isMac) return
    return onSidebarSync((next) => setCollapsed(next))
  }, [])

  useEffect(() => {
    // Mac 上没有后台保活这回事（BackgroundKeeper 恒为 idle），监听也白搭
    if (isMac) return
    const onPhase = (phase: string) => {
      if (phase === "background") {
        library.flush()
        player.keepAlive()
      } else if (phase === "active") {
        player.releaseKeepAlive()
        autoSyncIfDue()
      }
    }
    try {
      AppEvents.scenePhase.addListener(onPhase)
    } catch {}
    return () => {
      try {
        AppEvents.scenePhase.removeListener(onPhase)
      } catch {}
    }
  }, [])

  if (isMac) {
    // Mac 侧栏自己画：原生 sidebarAdaptable 只能整列图标+文字，收不成只剩图标的轨道
    // dynamicTypeSize 整体放大一级：桌面窗口离眼睛远，字号/图标小一号都嫌小
    return (
      <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} dynamicTypeSize="xxLarge">
        <AmbientBackdrop />
        <HStack spacing={0} frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
          <VStack padding={{ leading: 10, top: 10, bottom: 10, trailing: 4 }} frame={{ maxHeight: Infinity }}>
            <VStack
              alignment="leading"
              spacing={4}
              padding={{ top: 14, horizontal: 10, bottom: 12 }}
              frame={{ width: collapsed ? 64 : 196, maxHeight: Infinity }}
              glassEffect={glass(22)}
              background={T.glassTint}
              overlay={glassRim(22, T, 0.85)}
              clipShape={shape(22)}
              shadow={GLASS_SHADOW}
              animation={{ animation: Animation.spring({ duration: 0.36, bounce: 0.12 }), value: collapsed ? 1 : 0 }}
            >
              {TABS.map((t, i) => (
                <SideRow
                  key={i}
                  icon={t.icon}
                  title={t.title}
                  selected={sel.value === i}
                  collapsed={collapsed}
                  onPick={() => sel.setValue(i)}
                />
              ))}
              <Spacer />
              <SidebarToggle
                collapsed={collapsed}
                onToggle={() => {
                  const next = !collapsed
                  setCollapsed(next)
                  try {
                    Storage.set(SIDEBAR_KEY, next)
                  } catch {}
                  markSetting(SIDEBAR_KEY)
                }}
              />
            </VStack>
          </VStack>
          <TabView
            selection={sel}
            preferredColorScheme={forced}
            tint={T.accent}
            frame={{ maxWidth: Infinity, maxHeight: Infinity }}
          >
            {TABS.map((t, i) => (
              <Tab key={i} title={t.title} systemImage={t.icon} value={i}>
                <NavigationStack safeAreaInset={{ bottom: { content: <MiniPlayer active={sel.value === i} /> } }}>
                  {t.render(dismiss)}
                </NavigationStack>
              </Tab>
            ))}
          </TabView>
        </HStack>
      </ZStack>
    )
  }

  return (
    <TabView
      tabIndex={tab}
      preferredColorScheme={forced}
      onTabIndexChanged={(i: number) => {
        currentTab = i
        setTab(i)
      }}
      tint={T.accent}
    >
      {TABS.map((t, i) => (
        <NavigationStack
          key={i}
          tabItem={<Label title={t.title} systemImage={t.icon} />}
          safeAreaInset={{ bottom: { content: <MiniPlayer active={tab === i} /> } }}
        >
          {t.render(dismiss)}
        </NavigationStack>
      ))}
    </TabView>
  )
}

let uiOpen = false
let uiToken = 0
let ticking = false

/** 全局 1 秒心跳。界面关掉（最小化）后 App 会卸载，记账不能只活在 App 里。 */
function startTicker() {
  if (ticking) return
  ticking = true
  const loop = async () => {
    while (true) {
      await sleep(1000)
      try {
        player.tick()
      } catch {}
      try {
        macTick()
      } catch {}
      try {
        widgetTick()
      } catch {}
    }
  }
  loop()
}

/** 启动轨迹落盘，出问题直接读这个文件，别猜。 */
function log(msg: string) {
  try {
    const f = FileManager.appGroupDocumentsDirectory + "/asmr-launch.log"
    const prev = FileManager.existsSync(f) ? FileManager.readAsStringSync(f) : ""
    FileManager.writeAsStringSync(f, (prev + new Date().toISOString() + " " + msg + "\n").slice(-4000))
  } catch {}
}

function openUI(why: string, attempt = 0) {
  if (uiOpen) {
    log(why + ": skipped, already open")
    return
  }
  uiOpen = true
  const token = ++uiToken
  log(why + ": present #" + attempt)
  // 根窗口走原生的 present（Mac 上就是开一个独立窗口，刚好能最小化）
  Navigation.present({
    element: <App />,
    modalPresentationStyle: "fullScreen",
    ...(isMac ? { width: MAC_WIN_W, height: MAC_WIN_H } : {}),
  })
    .then(() => {
      log(why + ": dismissed")
      if (token === uiToken) uiOpen = false
      // 关界面前先把未落盘的收听记录和进度刷盘
      library.flush()
      // 关界面的时候还在放 -> 变成后台常驻；否则真的结束
      if (player.state.playing) {
        Script.minimize()
      } else {
        Script.exit()
      }
    })
    .catch((e: any) => {
      log(why + ": present failed " + String(e?.message ?? e))
      if (token === uiToken) uiOpen = false
      // 宿主没立好时第一次 present 会被吃掉，稍后退一点再来
      if (attempt < 2) sleep(250).then(() => openUI(why, attempt + 1))
    })
}

async function run() {
  log("run: start")
  // Mac：红叉 / ⌘W 只最小化窗口，脚本继续挂着放歌
  if (isMac) {
    try {
      Script.enableMinimize()
    } catch {}
  }
  initMacBridge()
  startTicker()
  initWidgetBridge()
  refreshAccount()
  player.restore()
  syncWidgetState(false)
  // 错峰拉取云端收藏与更新检查，避免冷启动时抢占首页首屏并发
  setTimeout(() => {
    library.syncCloud()
  }, 1200)
  setTimeout(() => {
    ensureUpdateCheck()
  }, 2000)
  // 刚进脚本时宿主还没把 scene 立起来，present 太早会被静默吞掉——只留个后台图标
  await sleep(120)
  openUI("run")
  log("run: openUI returned")
  // 让入口保持挂起，实例不因 run 返回而被回收
  return new Promise<void>(() => {})
}

Script.onResume(() => {
  log("resume")
  // 被唤回时本来就没有可见界面；标志位归零，否则一次没 resolve 的 present 就再也不弹了
  uiOpen = false
  openUI("resume")
})

run()
