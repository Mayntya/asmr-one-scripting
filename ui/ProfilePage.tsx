import {
  HStack,
  Image,
  Navigation,
  NavigationLink,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { present } from "../lib/platform"
import { library } from "../lib/store"
import { authUser, onAuthChange } from "../lib/api"
import { fmtHM, totals } from "../lib/stats"
import { currentAccent, shape, themeMode, usePalette } from "../lib/theme"
import { GroupLabel, ListCard, ListRow, PageHeader } from "./parts"
import { StatsPage } from "./StatsPage"
import { StoragePage } from "./StoragePage"
import { LoginPage } from "./LoginPage"
import { AppearanceSheet } from "./AppearancePage"
import { checkUpdate, openReleasePage, openUpdate } from "../lib/update"
import { useUpdate } from "./UpdateBanner"
import { WebdavSheet } from "./WebdavPage"
import { davLastSync, loadDavConfig, onDavChange } from "../lib/webdav"
import { fileAccessDenied } from "../lib/filestore"

function useDavVersion() {
  const [v, setV] = useState(0)
  useEffect(() => onDavChange(() => setV((x) => x + 1)), [])
  return v
}

function dayTime(at: number): string {
  const d = new Date(at)
  const p = (n: number) => (n < 10 ? "0" + n : String(n))
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`
}
function useVersion() {
  const [v, setV] = useState(0)
  useEffect(() => {
    const unsub = library.subscribe(() => setV((x) => x + 1))
    return () => unsub()
  }, [])
  return v
}

/** 把一行列表包成可跳转的行。 */
function Link({ to, row }: { to: ReturnType<typeof StatsPage> | any; row: ReturnType<typeof ListRow> | any }) {
  return (
    <NavigationLink destination={to} buttonStyle="plain">
      {row}
    </NavigationLink>
  )
}

export function ProfilePage({ onClose }: { onClose: () => void }) {
  const T = usePalette()
  useVersion()
  useDavVersion()
  const t = totals()
  const size = library.rawSize
  const [user, setUser] = useState<string | null>(authUser())
  useEffect(() => onAuthChange(() => setUser(authUser())), [])
  const up = useUpdate()
  const dav = loadDavConfig()
  const davLast = davLastSync()
  const davDetail =
    dav == null
      ? "收藏、播放记录与个性化设置"
      : davLast == null
      ? "已配置，还没同步过"
      : davLast.ok
      ? `上次同步 ${dayTime(davLast.at)}`
      : `上次失败：${davLast.message}`

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} background={T.bg}>
      <Rectangle fill={T.bg} ignoresSafeArea />
      <ScrollView navigationBarVisibility="hidden">
        <VStack
          spacing={10}
          padding={{ horizontal: 16, top: 8, bottom: 150 }}
          frame={{ maxWidth: Infinity }}
        >
          <PageHeader title="我的" right="完成" onRight={onClose} />

          <VStack
            alignment="leading"
            spacing={12}
            padding={{ horizontal: 18, vertical: 18 }}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
            background={T.card}
            border={{ style: T.border, width: 0.6 }}
            clipShape={shape(18)}
          >
            <HStack frame={{ maxWidth: Infinity }} alignment="center">
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity, alignment: "leading" }}>
                <Text font="caption" fontWeight="semibold" foregroundStyle={T.accentText}>
                  累计收听
                </Text>
                <Text font="largeTitle" fontWeight="bold" foregroundStyle={T.text}>
                  {t.seconds > 0 ? fmtHM(t.seconds) : "0 分钟"}
                </Text>
              </VStack>
              <ZStack
                frame={{ width: 46, height: 46 }}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(23)} />}
              >
                <Rectangle fill={T.accentSoft} frame={{ width: 46, height: 46 }} clipShape={shape(23)} />
                <Image systemName="headphones" font="title3" fontWeight="semibold" foregroundStyle={T.accent} />
              </ZStack>
            </HStack>
            <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
            <HStack spacing={16} frame={{ maxWidth: Infinity }}>
              <HStack spacing={4}>
                <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                  {String(t.workCount)}
                </Text>
                <Text font="caption2" foregroundStyle={T.faint}>
                  部作品
                </Text>
              </HStack>
              <HStack spacing={4}>
                <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                  {String(t.trackCount)}
                </Text>
                <Text font="caption2" foregroundStyle={T.faint}>
                  个单集
                </Text>
              </HStack>
              <HStack spacing={4}>
                <Text font="footnote" fontWeight="semibold" foregroundStyle={T.text}>
                  {String(library.favorites.length)}
                </Text>
                <Text font="caption2" foregroundStyle={T.faint}>
                  部收藏
                </Text>
              </HStack>
              <Spacer />
            </HStack>
          </VStack>

          <GroupLabel text="收听" />
          <ListCard>
            <Link
              to={<StatsPage />}
              row={
                <ListRow
                  icon="waveform"
                  title="收听"
                  detail="时长、时段、最常听的社团与标签"
                  chevron
                  last
                />
              }
            />
          </ListCard>

          <GroupLabel text="外观" />
          <ListCard>
            <ListRow
              icon="paintbrush.pointed"
              title="外观"
              detail="明暗模式与主题色调"
              value={themeMode() === "system" ? "跟随系统" : themeMode() === "light" ? "浅色" : "深色"}
              chevron
              last
              onTap={() =>
                present({ element: <AppearanceSheet />, modalPresentationStyle: "pageSheet" })
              }
            />
          </ListCard>

          <GroupLabel text="同步" />
          <ListCard>
            <ListRow
              icon="arrow.triangle.2.circlepath"
              title="WebDAV 同步"
              detail={davDetail}
              value={dav != null ? "已开启" : undefined}
              chevron
              last
              onTap={() =>
                present({ element: <WebdavSheet />, modalPresentationStyle: "pageSheet" })
              }
            />
          </ListCard>

          <GroupLabel text="本机" />
          <ListCard>
            <Link
              to={<StoragePage />}
              row={
                <ListRow
                  icon="internaldrive"
                  title="存储"
                  detail="播放记录与本机数据"
                  value={size > 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : undefined}
                  chevron
                />
              }
            />
            <Link
              to={<LoginPage />}
              row={
                <ListRow
                  icon="person.crop.circle"
                  title="账号"
                  detail={user != null ? `${user} · asmr.one` : "未登录"}
                  chevron
                  last
                />
              }
            />
          </ListCard>

          <GroupLabel text="关于" />
          <ListCard>
            <ListRow
              icon="arrow.down.circle"
              title="检查更新"
              detail={
                up.checking
                  ? "正在检查…"
                  : up.fresh && up.latest != null
                  ? `点一下更新到 v${up.latest.version}`
                  : up.error != null
                  ? `上次检查失败：${up.error}`
                  : up.latest != null
                  ? "已经是最新版本"
                  : `当前版本 v${up.current}`
              }
              value={up.fresh && up.latest != null ? `v${up.latest.version}` : undefined}
              chevron
              onTap={async () => {
                const rel = await checkUpdate(true)
                if (rel != null) openUpdate()
              }}
            />
            <ListRow
              icon="safari"
              title="打开发布页"
              detail="GitHub · 更新日志与历史版本"
              chevron
              last
              onTap={() => openReleasePage()}
            />
          </ListCard>

          <HStack spacing={0} padding={{ horizontal: 4, top: 10 }} frame={{ maxWidth: Infinity }}>
            <VStack alignment="leading" spacing={3}>
              <Text font="caption2" foregroundStyle={T.faint}>
                {`ASMR One v${up.current}`}
              </Text>
              <Text font="caption2" foregroundStyle={T.faint}>
                音频与封面均在线播放，不占本机空间。
              </Text>
              {fileAccessDenied() ? (
                <Text font="caption2" foregroundStyle={T.accentText}>
                  文件权限未开启：收藏 / 历史 / 断点已改存本地存储；离线下载和缓存需在 设置 → 脚本权限 里允许 ASMR One。
                </Text>
              ) : null}
            </VStack>
            <Spacer />
          </HStack>
        </VStack>
      </ScrollView>
    </ZStack>
  )
}
