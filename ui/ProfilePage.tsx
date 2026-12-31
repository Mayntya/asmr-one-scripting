import {
  HStack,
  Image,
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
import { isMac, present } from "../lib/platform"
import { library } from "../lib/store"
import { apiHostLabel, authUser, onAuthChange, onHostChange } from "../lib/api"
import { fmtBytes, offlineBytes, offlineList, subscribeOffline } from "../lib/downloads"
import { fmtHM, totals } from "../lib/stats"
import { shape, themeMode, usePalette } from "../lib/theme"
import { GroupLabel, ListCard, ListRow, PageHeader, SettingsColumn, ringStroke } from "./parts"
import { StatsPage } from "./StatsPage"
import { StoragePage } from "./StoragePage"
import { LoginPage } from "./LoginPage"
import { AppearanceSheet } from "./AppearancePage"
import { checkUpdate, openReleasePage, openUpdate } from "../lib/update"
import { useUpdate } from "./UpdateBanner"
import { WebdavSheet } from "./WebdavPage"
import { GatewaySheet } from "./GatewayPage"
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

function StatTile({ label, value }: { label: string; value: string }) {
  const T = usePalette()
  return (
    <VStack
      alignment="leading"
      spacing={4}
      padding={{ horizontal: 12, vertical: 10 }}
      frame={{ maxWidth: Infinity, alignment: "leading" }}
      background={T.rowBg}
      clipShape={shape(14)}
    >
      <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
        {label}
      </Text>
      <Text font="headline" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
        {value}
      </Text>
    </VStack>
  )
}

export function ProfilePage({ onClose }: { onClose: () => void }) {
  const T = usePalette()
  useVersion()
  useDavVersion()
  const [offVer, setOffVer] = useState(0)
  useEffect(() => subscribeOffline(() => setOffVer((x) => x + 1)), [])
  const t = totals()
  const size = library.rawSize
  const offCount = offVer >= 0 ? offlineList().length : 0
  const offBytes = offVer >= 0 ? offlineBytes() : 0
  const [user, setUser] = useState<string | null>(authUser())
  const [hostLabel, setHostLabel] = useState<string>(() => apiHostLabel())
  useEffect(() => onAuthChange(() => setUser(authUser())), [])
  useEffect(() => onHostChange(() => setHostLabel(apiHostLabel())), [])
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

  const modeText = themeMode() === "system" ? "跟随系统" : themeMode() === "light" ? "浅色" : "深色"
  const avatarLabel = user != null && user.trim().length > 0 ? user.trim().slice(0, 1).toUpperCase() : ""

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} background={T.bg}>
      <Rectangle fill={T.bg} ignoresSafeArea />
      <ScrollView navigationBarVisibility="hidden">
        <SettingsColumn padBottom={150}>
          <PageHeader
            title="我的"
            right={isMac ? undefined : "完成"}
            onRight={isMac ? undefined : onClose}
          />

          {/* 顶部融合卡片：账号身份 + 收听数据瓷砖 */}
          <ZStack
            frame={{ maxWidth: Infinity }}
            clipShape={shape(22)}
            overlay={ringStroke(22, T.border, 0.75)}
          >
            <Rectangle
              fill={{
                colors: T.scheme === "dark" ? [T.cardHi, T.card] : [T.card, T.cardLo],
                startPoint: "topLeading",
                endPoint: "bottomTrailing",
              }}
              frame={{ maxWidth: Infinity, maxHeight: Infinity }}
            />
            <VStack spacing={0} frame={{ maxWidth: Infinity }}>
              <NavigationLink destination={<LoginPage />} buttonStyle="plain">
                <HStack spacing={12} padding={{ horizontal: 16, vertical: 16 }} frame={{ maxWidth: Infinity }} alignment="center">
                  <ZStack frame={{ width: 48, height: 48 }} background={T.accentSoft} clipShape="circle">
                    {user != null && avatarLabel.length > 0 ? (
                      <Text font="title3" fontWeight="bold" foregroundStyle={T.accent}>
                        {avatarLabel}
                      </Text>
                    ) : (
                      <Image systemName="headphones" font="title3" fontWeight="semibold" foregroundStyle={T.accent} />
                    )}
                  </ZStack>
                  <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity, alignment: "leading" }}>
                    <Text font="headline" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                      {user != null ? user : "登录 asmr.one 账号"}
                    </Text>
                    <Text font="caption" foregroundStyle={T.sub} lineLimit={1}>
                      {user != null ? "asmr.one · 云端收藏已连接" : "同步云端收藏夹与歌单"}
                    </Text>
                  </VStack>
                  {user != null ? (
                    <Text
                      font="caption2"
                      fontWeight="semibold"
                      foregroundStyle={T.scheme === "dark" ? "#4ADE80" : "#15803D"}
                      padding={{ horizontal: 9, vertical: 4 }}
                      background="rgba(34, 197, 94, 0.16)"
                      clipShape="capsule"
                    >
                      已登录
                    </Text>
                  ) : (
                    <HStack
                      spacing={2}
                      padding={{ horizontal: 11, vertical: 6 }}
                      background={T.accent}
                      clipShape="capsule"
                      alignment="center"
                    >
                      <Text font="caption2" fontWeight="semibold" foregroundStyle={T.onAccent}>
                        去登录
                      </Text>
                      <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.onAccent} />
                    </HStack>
                  )}
                </HStack>
              </NavigationLink>

              <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} padding={{ horizontal: 16 }} />

              <NavigationLink destination={<StatsPage />} buttonStyle="plain">
                <VStack spacing={10} padding={14} frame={{ maxWidth: Infinity }}>
                  <HStack spacing={8} frame={{ maxWidth: Infinity }}>
                    <StatTile label="累计收听" value={t.seconds > 0 ? fmtHM(t.seconds) : "0 分钟"} />
                    <StatTile label="听过作品" value={`${t.workCount} 部`} />
                    <StatTile label="我的收藏" value={`${library.favorites.length} 部`} />
                  </HStack>
                  <HStack spacing={4} padding={{ horizontal: 2 }} frame={{ maxWidth: Infinity }} alignment="center">
                    <Image systemName="waveform" font="caption2" foregroundStyle={T.accentText} />
                    <Text font="caption" fontWeight="medium" foregroundStyle={T.accentText}>
                      查看收听口味与时段报告
                    </Text>
                    <Spacer />
                    <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.accentText} />
                  </HStack>
                </VStack>
              </NavigationLink>
            </VStack>
          </ZStack>

          <GroupLabel text="偏好与数据" />
          <ListCard>
            <ListRow
              icon="paintbrush.pointed"
              iconBg="#8B5CF6"
              title="外观"
              detail="明暗模式与主题色调"
              dot={T.accent}
              value={modeText}
              chevron
              onTap={() =>
                present({ element: <AppearanceSheet />, modalPresentationStyle: "pageSheet" })
              }
            />
            <ListRow
              icon="arrow.triangle.2.circlepath"
              iconBg="#0EA5E9"
              title="WebDAV 同步"
              detail={davDetail}
              dot={dav == null ? undefined : davLast?.ok === false ? "#F59E0B" : "#22C55E"}
              value={dav != null ? "已开启" : "未配置"}
              chevron
              onTap={() =>
                present({ element: <WebdavSheet />, modalPresentationStyle: "pageSheet" })
              }
            />
            <ListRow
              icon="network"
              iconBg="#10B981"
              title="线路网关"
              detail="自动容灾切换与测速择优"
              value={hostLabel}
              chevron
              onTap={() =>
                present({ element: <GatewaySheet />, modalPresentationStyle: "pageSheet" })
              }
            />
            <Link
              to={<StoragePage />}
              row={
                <ListRow
                  icon="internaldrive"
                  iconBg="#F59E0B"
                  title="存储与离线"
                  detail={offCount > 0 ? `${offCount} 部离线缓存 · ${library.history.length} 条记录` : "播放记录与本机数据"}
                  value={fmtBytes(size + offBytes)}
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
              iconBg="#6366F1"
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
              badge={up.fresh && up.latest != null ? `v${up.latest.version}` : undefined}
              badgeBg={T.accent}
              badgeFg={T.onAccent}
              chevron
              onTap={async () => {
                const rel = await checkUpdate(true)
                if (rel != null) openUpdate()
              }}
            />
            <ListRow
              icon="safari"
              iconBg="#14B8A6"
              title="GitHub 发布页"
              detail="更新日志与历史版本"
              chevron
              last
              onTap={() => openReleasePage()}
            />
          </ListCard>

          {fileAccessDenied() ? (
            <HStack
              spacing={10}
              padding={12}
              frame={{ maxWidth: Infinity }}
              background="rgba(245, 158, 11, 0.12)"
              overlay={ringStroke(14, "rgba(245, 158, 11, 0.35)", 0.75)}
              clipShape={shape(14)}
              alignment="top"
            >
              <Image systemName="exclamationmark.triangle.fill" font="subheadline" foregroundStyle="#F59E0B" />
              <Text font="caption2" foregroundStyle={T.text} multilineTextAlignment="leading">
                文件权限未开启：收藏 / 历史 / 断点已改存本地存储；离线下载和缓存需在 设置 → 脚本权限 里允许 ASMR One。
              </Text>
            </HStack>
          ) : null}

          <VStack spacing={4} padding={{ top: 14 }} frame={{ maxWidth: Infinity }} alignment="center">
            <HStack spacing={5} alignment="center">
              <Image systemName="headphones" font="caption2" foregroundStyle={T.faint} />
              <Text font="caption" fontWeight="medium" foregroundStyle={T.sub}>
                {`ASMR One v${up.current}`}
              </Text>
            </HStack>
            <Text font="caption2" foregroundStyle={T.faint} multilineTextAlignment="center">
              音频与封面在线播放，按需下载离线缓存
            </Text>
          </VStack>
        </SettingsColumn>
      </ScrollView>
    </ZStack>
  )
}
