import { Group, HStack, Image, Navigation, Rectangle, ScrollView, Spacer, Text, VStack, ZStack, useEffect, useMemo, useState } from "scripting"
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
import { ConfirmLayer, GroupLabel, ListCard, ListRow, PageHeader } from "./parts"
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
      <VStack
        spacing={10}
        padding={{ horizontal: 16, top: 8, bottom: 60 }}
        frame={{ maxWidth: Infinity }}
      >
        <PageHeader title="存储" back />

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
                本机数据
              </Text>
              <Text font="largeTitle" fontWeight="bold" foregroundStyle={T.text}>
                {fmtBytes(size + offBytes)}
              </Text>
            </VStack>
            <ZStack
              frame={{ width: 46, height: 46 }}
              mask={<Rectangle fill="#FFFFFF" clipShape={shape(23)} />}
            >
              <Rectangle fill={T.accentSoft} frame={{ width: 46, height: 46 }} clipShape={shape(23)} />
              <Image systemName="internaldrive" font="title3" fontWeight="semibold" foregroundStyle={T.accent} />
            </ZStack>
          </HStack>
          <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
          <HStack spacing={14} frame={{ maxWidth: Infinity }}>
            <Text font="caption2" foregroundStyle={T.sub}>
              {`${t.workCount} 部作品 · ${recCount} 条记录`}
            </Text>
            <Spacer />
            <Text font="caption2" fontWeight="semibold" foregroundStyle={offWorks.length > 0 ? T.accentText : T.faint}>
              {offWorks.length > 0 ? `离线 ${fmtBytes(offBytes)}` : "无离线缓存"}
            </Text>
          </HStack>
        </VStack>

        <GroupLabel text="播放记录" />
        <ListCard>
          <ListRow
            icon="clock"
            title="最近播放"
            detail={lastSeen != null ? `上次 ${lastSeen}` : "还没有记录"}
            value={`${hisCount} 条`}
            chevron
            onTap={() => hisCount > 0 && setAsk("history")}
          />
          <ListRow
            icon="waveform"
            title="收听记录"
            detail={recCount > 0 ? `共 ${fmtHM(t.seconds)}` : "还没有记录"}
            value={`${recCount} 条`}
            chevron
            onTap={() => recCount > 0 && setAsk("stats")}
          />
          <ListRow
            icon="heart"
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
              padding={{ horizontal: 4 }}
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
            padding={{ horizontal: 4, vertical: 6 }}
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
          padding={{ horizontal: 4, top: 6 }}
          frame={{ maxWidth: Infinity, alignment: "leading" }}
        >
          离线音频存在脚本自己的缓存目录里，不进 iCloud，也不在「文件」App 里出现。作品页点「下载」才会占地方。
        </Text>
      </VStack>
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
