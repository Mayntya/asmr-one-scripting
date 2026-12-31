import {
  GeometryReader,
  Group,
  HStack,
  Image,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import { present } from "../lib/platform"
import { library } from "../lib/store"
import { fmtHM, totals } from "../lib/stats"
import { shape, usePalette } from "../lib/theme"
import {
  activeJobs,
  cancelWork,
  fmtBytes,
  offlineBytes,
  offlineList,
  removeAllOffline,
  subscribeOffline,
} from "../lib/downloads"
import type { OfflineWork, WorkProgress } from "../lib/downloads"
import { ConfirmLayer, GroupLabel, ListCard, ListRow, PageHeader, SettingsColumn, ringStroke } from "./parts"
import { OfflineWorkPage } from "./OfflineWorkPage"

function dayOf(at: number | undefined): string | null {
  if (at == null || at <= 0) return null
  const d = new Date(at)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

export function StoragePage() {
  const T = usePalette()
  const [libVer, setLibVer] = useState(0)
  const [ask, setAsk] = useState<string | null>(null)
  const [offWorks, setOffWorks] = useState<OfflineWork[]>(offlineList())
  const [jobs, setJobs] = useState<WorkProgress[]>(activeJobs())
  const offBytes = offlineBytes()

  useEffect(() => {
    return library.subscribe(() => setLibVer((v) => v + 1))
  }, [])

  const t = useMemo(() => totals(), [libVer])
  const size = useMemo(() => library.rawSize, [libVer])
  const hisCount = library.history.length
  const recCount = library.tracks.length
  const totalBytes = Math.max(1, size + offBytes)

  useEffect(() => {
    const up = () => {
      setOffWorks(offlineList())
      setJobs(activeJobs())
    }
    up()
    return subscribeOffline(up)
  }, [])

  const dialogTitle =
    ask === "history"
      ? "清除最近播放？"
      : ask === "stats"
      ? "清除收听记录？"
      : "清空离线缓存？"

  const dialogMessage =
    ask === "history"
      ? "列表会清空，收藏不受影响。"
      : ask === "stats"
      ? `会删掉 ${recCount} 条收听记录，累计时长一起归零。`
      : `会删掉 ${offWorks.length} 部作品的音频文件，释放 ${fmtBytes(offBytes)}。`

  const lastAt = library.history.reduce<number>((m, h) => (h.at > m ? h.at : m), 0)
  const lastSeen = dayOf(lastAt)

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <ScrollView
        navigationBarVisibility="hidden"
        background={<Rectangle fill={T.bg} ignoresSafeArea />}
      >
        <SettingsColumn padBottom={60}>
          <PageHeader title="存储与离线" back />

          <VStack
            alignment="leading"
            spacing={12}
            padding={{ horizontal: 18, vertical: 18 }}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
            background={T.card}
            overlay={ringStroke(18, T.border, 0.75)}
            clipShape={shape(18)}
          >
            <HStack frame={{ maxWidth: Infinity }} alignment="center">
              <VStack alignment="leading" spacing={4} frame={{ maxWidth: Infinity, alignment: "leading" }}>
                <Text font="caption" fontWeight="semibold" foregroundStyle={T.accentText}>
                  本机占用
                </Text>
                <Text font="largeTitle" fontWeight="bold" foregroundStyle={T.text}>
                  {fmtBytes(size + offBytes)}
                </Text>
              </VStack>
              <ZStack frame={{ width: 46, height: 46 }} background={T.accentSoft} clipShape={shape(23)}>
                <Image systemName="internaldrive" font="title3" fontWeight="semibold" foregroundStyle={T.accent} />
              </ZStack>
            </HStack>

            {/* 空间占比条 */}
            <VStack spacing={8} frame={{ maxWidth: Infinity }}>
              <VStack spacing={0} frame={{ maxWidth: Infinity, height: 8 }}>
                <GeometryReader>
                  {(proxy) => {
                    const barW = Math.max(40, proxy.size.width)
                    const offW = offBytes > 0 ? Math.max(6, Math.round((offBytes / totalBytes) * barW)) : 0
                    const metaW = size > 0 ? Math.max(6, Math.round((size / totalBytes) * barW)) : 0
                    return (
                      <HStack spacing={2} frame={{ width: barW, height: 8 }} background={T.rowBgHi} clipShape="capsule">
                        {offW > 0 ? <Rectangle fill={T.accent} frame={{ width: Math.min(barW, offW), height: 8 }} /> : null}
                        {metaW > 0 ? <Rectangle fill="#38BDF8" frame={{ width: Math.min(barW, metaW), height: 8 }} /> : null}
                        <Spacer />
                      </HStack>
                    )
                  }}
                </GeometryReader>
              </VStack>
              <HStack spacing={14} frame={{ maxWidth: Infinity }} alignment="center">
                <HStack spacing={5} alignment="center">
                  <Rectangle fill={T.accent} frame={{ width: 7, height: 7 }} clipShape="circle" />
                  <Text font="caption2" foregroundStyle={T.sub}>
                    {`离线音频 ${fmtBytes(offBytes)}`}
                  </Text>
                </HStack>
                <HStack spacing={5} alignment="center">
                  <Rectangle fill="#38BDF8" frame={{ width: 7, height: 7 }} clipShape="circle" />
                  <Text font="caption2" foregroundStyle={T.sub}>
                    {`本机数据 ${fmtBytes(size)}`}
                  </Text>
                </HStack>
                <Spacer />
              </HStack>
            </VStack>
          </VStack>

          <GroupLabel text="播放记录" />
          <ListCard>
            <ListRow
              icon="clock"
              iconBg="#8B5CF6"
              title="最近播放"
              detail={lastSeen != null ? `上次 ${lastSeen}` : "还没有记录"}
              value={`${hisCount} 条`}
              chevron
              onTap={() => hisCount > 0 && setAsk("history")}
            />
            <ListRow
              icon="waveform"
              iconBg="#EC4899"
              title="收听记录"
              detail={recCount > 0 ? `共 ${fmtHM(t.seconds)}` : "还没有记录"}
              value={`${recCount} 条`}
              chevron
              onTap={() => recCount > 0 && setAsk("stats")}
            />
            <ListRow
              icon="heart"
              iconBg="#F43F5E"
              title="收藏"
              detail="在作品页点心形图标记"
              value={`${library.favorites.length} 部`}
              last
            />
          </ListCard>

          {jobs.some((j) => j.running + j.queued > 0) ? (
            <Group>
              <GroupLabel text="正在下载" />
              <ListCard>
                {jobs
                  .filter((j) => j.running + j.queued > 0)
                  .map((j, i, arr) => (
                    <ListRow
                      key={`job-${j.workId}`}
                      icon="arrow.down.circle"
                      iconBg="#0EA5E9"
                      title={j.title}
                      detail={`${j.done}/${j.total} 轨 · 下载 ${j.running} · 排队 ${j.queued}`}
                      value={`${Math.min(99, Math.floor(j.ratio * 100))}%`}
                      last={i === arr.length - 1}
                      onTap={() => cancelWork(j.workId)}
                    />
                  ))}
              </ListCard>
              <Text
                font="caption2"
                foregroundStyle={T.faint}
                padding={{ horizontal: 6 }}
                frame={{ maxWidth: Infinity, alignment: "leading" }}
              >
                点一下就停下来，已经下完的会留着。
              </Text>
            </Group>
          ) : null}

          <GroupLabel text="离线缓存" />
          {offWorks.length === 0 ? (
            <Text
              font="footnote"
              foregroundStyle={T.faint}
              padding={{ horizontal: 6, vertical: 6 }}
              frame={{ maxWidth: Infinity, alignment: "leading" }}
            >
              在作品页点「下载」，自己挑要哪些；也行点单轨右边的下载图标。
            </Text>
          ) : (
            <ListCard>
              {offWorks.map((w, i) => (
                <ListRow
                  key={String(w.id)}
                  imageUrl={w.cover}
                  title={w.title}
                  detail={`${w.tracks.length} 轨${dayOf(w.at) != null ? " · " + dayOf(w.at) : ""}`}
                  value={fmtBytes(w.bytes)}
                  chevron
                  last={i === offWorks.length - 1}
                  onTap={() => present({ element: <OfflineWorkPage workId={w.id} /> })}
                />
              ))}
            </ListCard>
          )}

          {offWorks.length > 0 ? (
            <ListCard>
              <ListRow
                icon="trash"
                iconBg="#EF4444"
                title="清空离线缓存"
                detail={`释放 ${fmtBytes(offBytes)}`}
                danger
                last
                onTap={() => setAsk("all")}
              />
            </ListCard>
          ) : null}

          <Text
            font="caption2"
            foregroundStyle={T.faint}
            padding={{ horizontal: 6, top: 6 }}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            离线音频存在脚本自己的缓存目录里，不进 iCloud，也不在「文件」App 里出现。作品页点「下载」才会占地方。
          </Text>
        </SettingsColumn>
      </ScrollView>

      {ask != null ? (
        <ConfirmLayer
          title={dialogTitle}
          message={dialogMessage}
          action={ask === "history" || ask === "stats" ? "清除" : "删除"}
          onAction={() => {
            if (ask === "history") library.clearHistory()
            else if (ask === "stats") library.clearStats()
            else removeAllOffline()
            setAsk(null)
          }}
          onCancel={() => setAsk(null)}
        />
      ) : null}
    </ZStack>
  )
}
