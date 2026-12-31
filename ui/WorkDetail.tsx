import {
  GlassEffectContainer,
  HStack,
  Image,
  LazyVStack,
  NavigationLink,
  NavigationStack,
  ProgressView,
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
import { isMac, present } from "../lib/platform"
import type { TrackNode, Work } from "../lib/api"
import { assetUrl, flattenAudio, formatDuration, getTracks } from "../lib/api"
import { library } from "../lib/store"
import { player } from "../lib/player"
import {
  audioExt,
  cancelTrack,
  cancelWork,
  enqueueTrack,
  fmtBytes,
  lastDownloadError,
  offlineKeySet,
  offlineNodes,
  offlineOf,
  removeTrack,
  subscribeOffline,
  taskOf,
  workProgress,
} from "../lib/downloads"
import type { OfflineWork, WorkProgress } from "../lib/downloads"
import {
  extractAudioVersions,
  folderSummary,
  hasExtraFilesOrFolders,
  isImageNode,
  isPlayableAudio,
  isTextNode,
  nodesAtPath,
  pickDefaultVersion,
} from "../lib/tracktree"
import { glass, glassCapsule, rjCode, shape, usePalette } from "../lib/theme"
import { tagTone } from "../lib/palette"
import { TagLink } from "./TagChip"
import { TagPage } from "./TagPage"
import type { TagKind } from "./TagPage"
import { PlayerPage } from "./PlayerView"
import { ShareCardSheet } from "./ShareCardSheet"
import { DownloadSheet } from "./DownloadSheet"
import { TrackBadge } from "./TrackBadge"
import { AmbientBackdrop, ConfirmLayer, GLASS_SHADOW, ListCard, ListRow, glassRim, ringStroke } from "./parts"
import { WikiCard } from "./WikiCard"
import { ImagePreviewSheet, TextPreviewSheet } from "./FilePreviewSheet"

const AUDIO_EXT_SUFFIX_RE = /\.(mp3|wav|flac|m4a|ogg|opus|aac|ape)$/i

function cleanTitle(t: string): string {
  return t.replace(AUDIO_EXT_SUFFIX_RE, "")
}

function summarizeFolder(folder: TrackNode): string {
  const s = folderSummary(folder)
  const parts: string[] = []
  if (s.audio > 0) parts.push(`${s.audio} 轨`)
  if (s.images > 0) parts.push(`${s.images} 张图`)
  if (s.other > 0) parts.push(`${s.other} 个文件`)
  if (parts.length === 0 && s.folders > 0) parts.push(`${s.folders} 个子目录`)
  return parts.length > 0 ? parts.join(" · ") : "空文件夹"
}

/** 统一的面包屑路径栏：版本视图、ROOT、多级子目录三种状态共用同一条胶囊轨道与柔和强调色。 */
function PathBar({
  segments,
  onNavigate,
  trailing,
}: {
  segments: string[]
  onNavigate: (path: string[]) => void
  trailing?: any
}) {
  const T = usePalette()
  const atRoot = segments.length === 0
  return (
    <HStack spacing={8} frame={{ maxWidth: Infinity }} alignment="center">
      <ScrollView axes="horizontal" frame={{ height: isMac ? 38 : 34 }}>
        <GlassEffectContainer spacing={6}>
          <HStack spacing={6} alignment="center">
            <HStack
              spacing={4}
              padding={{ horizontal: atRoot ? 10 : 9, vertical: 5 }}
              glassEffect={glassCapsule()}
              background={atRoot ? T.accent : T.glassTint}
              overlay={atRoot ? ringStroke("capsule", "rgba(255,255,255,0.3)", 0.8) : glassRim("capsule", T, 0.75)}
              clipShape="capsule"
              alignment="center"
              contentShape="capsule"
              onTapGesture={() => onNavigate([])}
            >
              <Image systemName="folder.fill" font="caption2" foregroundStyle={atRoot ? T.onAccent : T.accentText} />
              <Text
                font="caption2"
                fontWeight={atRoot ? "semibold" : "medium"}
                foregroundStyle={atRoot ? T.onAccent : T.sub}
              >
                ROOT
              </Text>
            </HStack>
            {segments.map((seg, i) => {
              const last = i === segments.length - 1
              return (
                <HStack key={`${i}-${seg}`} spacing={4} alignment="center">
                  <Image systemName="chevron.right" font="caption2" foregroundStyle={T.faint} />
                  <Text
                    font="caption2"
                    fontWeight={last ? "semibold" : "medium"}
                    foregroundStyle={last ? T.onAccent : T.sub}
                    padding={{ horizontal: 10, vertical: 5 }}
                    glassEffect={glassCapsule()}
                    background={last ? T.accent : T.glassTint}
                    overlay={last ? ringStroke("capsule", "rgba(255,255,255,0.3)", 0.8) : glassRim("capsule", T, 0.75)}
                    clipShape="capsule"
                    lineLimit={1}
                    contentShape="capsule"
                    onTapGesture={() => onNavigate(segments.slice(0, i + 1))}
                  >
                    {seg}
                  </Text>
                </HStack>
              )
            })}
          </HStack>
        </GlassEffectContainer>
      </ScrollView>
      {trailing ?? null}
    </HStack>
  )
}

export function WorkDetail({ work }: { work: Work }) {
  const T = usePalette()
  const [tracks, setTracks] = useState<TrackNode[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [fav, setFav] = useState<boolean>(library.isFavorite(work.id))
  const [off, setOff] = useState<OfflineWork | null>(offlineOf(work.id))
  const [prog, setProg] = useState<WorkProgress | null>(workProgress(work.id))
  const [, setTick] = useState(0)
  const [ask, setAsk] = useState<{ kind: "cancel" } | { kind: "delTrack"; track: TrackNode } | null>(null)
  const [reload, setReload] = useState(0)
  const [nowKey, setNowKey] = useState<string>(() =>
    player.state.work?.id === work.id ? (player.current?.key ?? "") : ""
  )

  const [mode, setMode] = useState<"version" | "files">("version")
  const [versionIdx, setVersionIdx] = useState(0)
  const [browsePath, setBrowsePath] = useState<string[]>([])

  useEffect(() => {
    const sync = () => {
      const k = player.state.work?.id === work.id ? (player.current?.key ?? "") : ""
      setNowKey((prev) => (prev === k ? prev : k))
    }
    sync()
    return player.subscribe(sync)
  }, [work.id])

  useEffect(() => {
    const up = () => {
      setOff(offlineOf(work.id))
      setProg(workProgress(work.id))
      setTick((n) => n + 1)
    }
    up()
    return subscribeOffline(up)
  }, [work.id])

  // 别处取消收藏也要跟着变，不能只靠建页那一瞬间
  useEffect(() => {
    const up = () => setFav(library.isFavorite(work.id))
    up()
    return library.subscribe(up)
  }, [work.id])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    setMode("version")
    setBrowsePath([])
    setVersionIdx(0)
    getTracks(work.id, reload > 0 ? { fresh: true } : undefined)
      .then((list) => {
        if (!alive) return
        setTracks(list)
        setLoading(false)
      })
      .catch((e: any) => {
        if (!alive) return
        // 断网但下过：用缓存里的曲目表撑着
        const local = offlineNodes(work.id)
        if (local.length > 0) {
          setTracks(local)
          setLoading(false)
          return
        }
        setError(String(e?.message ?? e))
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [work.id, reload])

  const offKeys = useMemo(() => offlineKeySet(work.id), [work.id, off])
  const allAudio = useMemo(() => flattenAudio(tracks), [tracks])
  const versions = useMemo(() => extractAudioVersions(tracks), [tracks])
  const hasExtras = useMemo(() => hasExtraFilesOrFolders(tracks), [tracks])

  // 加载完曲目树后自动选中最合适的主版本（正在播 > 已离线 > MP3 正片 > 其他）
  useEffect(() => {
    if (versions.length === 0) return
    const curKey = player.state.work?.id === work.id ? (player.current?.key ?? "") : ""
    const picked = pickDefaultVersion(versions, { activeTrackKey: curKey, offlineKeys: offlineKeySet(work.id) })
    setVersionIdx(picked)
  }, [tracks, work.id])

  const safeVersionIdx = versions.length > 0 ? Math.min(Math.max(0, versionIdx), versions.length - 1) : 0
  const activeVersion = versions[safeVersionIdx] ?? null

  const dirNodes = useMemo(() => (mode === "files" ? nodesAtPath(tracks, browsePath) : []), [mode, tracks, browsePath])

  const sortedDirNodes = useMemo(() => {
    if (mode !== "files") return []
    const rank = (n: TrackNode) => {
      if (n.type === "folder") return 0
      if (isPlayableAudio(n)) return 1
      if (isImageNode(n)) return 2
      if (isTextNode(n)) return 3
      return 4
    }
    return dirNodes.slice().sort((a, b) => rank(a) - rank(b))
  }, [mode, dirNodes])

  const dirImages = useMemo(() => sortedDirNodes.filter(isImageNode), [sortedDirNodes])

  /** 当前视图真正用来播放 / 排队「播放全部」的音轨列表（传 tracks 全树给播放器以保持跨目录字幕查找）。 */
  const activeAudio = useMemo(() => {
    if (mode === "version") {
      return activeVersion != null ? activeVersion.tracks : allAudio
    }
    const direct = sortedDirNodes.filter(isPlayableAudio)
    if (direct.length > 0) return direct
    const nested = flattenAudio(dirNodes)
    if (nested.length > 0) return nested
    return allAudio
  }, [mode, activeVersion, sortedDirNodes, dirNodes, allAudio])

  /** 详情页只摆得下前几条，剩下的点 +N 开个单子看全。 */
  const openAll = (kind: TagKind, values: string[]) =>
    present({
      element: (
        <AllListSheet
          title={kind === "cv" ? "全部 CV" : "全部标签"}
          kind={kind}
          values={values}
        />
      ),
      modalPresentationStyle: "pageSheet",
    })

  const play = (track: TrackNode, queueOverride?: TrackNode[]) => {
    const queue = queueOverride ?? activeAudio
    const idx = queue.findIndex((a) => a.key === track.key)
    player.playList(work, queue, idx < 0 ? 0 : idx, tracks)
    present({ element: <PlayerPage /> })
  }

  const onTrackChip = (t: TrackNode) => {
    if (taskOf(work.id, t.key) != null) {
      cancelTrack(work.id, t.key)
      return
    }
    if (offKeys.has(t.key)) {
      setAsk({ kind: "delTrack", track: t })
      return
    }
    enqueueTrack(work, t)
  }

  /** 轨道右侧的下载状态徽章。 */
  const trackBadge = (key: string) => {
    const t = taskOf(work.id, key)
    if (t != null) return <TrackBadge state={t.state === "running" ? "running" : "queued"} ratio={t.ratio} />
    return <TrackBadge state={offKeys.has(key) ? "done" : "idle"} />
  }

  const renderAudioRow = (track: TrackNode, displayIdx: number) => {
    const active = nowKey.length > 0 && track.key === nowKey
    return (
      <HStack
        key={track.key}
        spacing={12}
        padding={{ horizontal: 12, vertical: 13 }}
        background={active ? T.accentSoft : T.rowBg}
        overlay={active ? ringStroke(16, T.accent, 1) : undefined}
        clipShape={shape(16)}
        frame={{ maxWidth: Infinity }}
        contentShape="rect"
        onTapGesture={() => play(track)}
      >
        {active ? (
          <Image
            systemName="waveform"
            font="caption"
            fontWeight="semibold"
            foregroundStyle={T.accentText}
            frame={{ width: 22 }}
          />
        ) : (
          <Text
            font="caption"
            fontWeight="medium"
            foregroundStyle={T.faint}
            multilineTextAlignment="center"
            frame={{ width: 22 }}
          >
            {displayIdx + 1}
          </Text>
        )}
        <Text
          font="subheadline"
          fontWeight={active ? "semibold" : "regular"}
          foregroundStyle={active ? T.accentText : T.subText}
          multilineTextAlignment="leading"
          lineLimit={2}
          frame={{ maxWidth: Infinity, alignment: "leading" }}
        >
          {cleanTitle(track.title)}
        </Text>
        <Text font="caption2" foregroundStyle={active ? T.accentText : T.faint}>
          {formatDuration(track.duration)}
        </Text>
        <HStack
          spacing={0}
          frame={{ width: 34, height: 34 }}
          contentShape="rect"
          onTapGesture={() => onTrackChip(track)}
        >
          {trackBadge(track.key)}
        </HStack>
      </HStack>
    )
  }

  const renderFolderRow = (folder: TrackNode) => (
    <HStack
      key={`dir-${folder.key}-${folder.title}`}
      spacing={12}
      padding={{ horizontal: 12, vertical: 12 }}
      background={T.card}
      overlay={ringStroke(16, T.border, 0.75)}
      clipShape={shape(16)}
      frame={{ maxWidth: Infinity }}
      alignment="center"
      contentShape="rect"
      onTapGesture={() => setBrowsePath((prev) => [...prev, folder.title])}
    >
      <ZStack frame={{ width: 34, height: 34 }} background="rgba(245, 158, 11, 0.16)" clipShape={shape(10)}>
        <Image systemName="folder.fill" font="subheadline" foregroundStyle="#F59E0B" />
      </ZStack>
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
        <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={2} multilineTextAlignment="leading">
          {folder.title}
        </Text>
        <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
          {summarizeFolder(folder)}
        </Text>
      </VStack>
      <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.faint} />
    </HStack>
  )

  const renderImageRow = (node: TrackNode) => {
    const imgIdx = dirImages.findIndex((x) => x.key === node.key)
    const src = node.url != null ? assetUrl(node.url) : ""
    return (
      <HStack
        key={`img-${node.key}`}
        spacing={12}
        padding={{ horizontal: 12, vertical: 10 }}
        background={T.rowBg}
        clipShape={shape(16)}
        frame={{ maxWidth: Infinity }}
        alignment="center"
        contentShape="rect"
        onTapGesture={() =>
          present({
            element: <ImagePreviewSheet images={dirImages} initialIndex={imgIdx < 0 ? 0 : imgIdx} />,
            modalPresentationStyle: "pageSheet",
          })
        }
      >
        {src.length > 0 ? (
          <Image
            imageUrl={src}
            resizable
            scaleToFill
            aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
            frame={{ width: 48, height: 36 }}
            clipShape={shape(8)}
            mask={<Rectangle fill="#FFFFFF" clipShape={shape(8)} />}
            placeholder={
              <ZStack frame={{ width: 48, height: 36 }} background={T.cardHi} clipShape={shape(8)}>
                <Image systemName="photo" font="caption" foregroundStyle={T.faint} />
              </ZStack>
            }
          />
        ) : (
          <ZStack frame={{ width: 48, height: 36 }} background={T.cardHi} clipShape={shape(8)}>
            <Image systemName="photo" font="caption" foregroundStyle={T.faint} />
          </ZStack>
        )}
        <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
          <Text font="subheadline" foregroundStyle={T.text} lineLimit={1}>
            {node.title}
          </Text>
          <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
            {node.size != null && node.size > 0 ? `图片 · ${fmtBytes(node.size)}` : "图片"}
          </Text>
        </VStack>
        <Image systemName="eye" font="caption" foregroundStyle={T.sub} />
      </HStack>
    )
  }

  const renderOtherRow = (node: TrackNode) => {
    const previewable = isTextNode(node) && node.url != null && node.url.length > 0
    const ext = audioExt(node.title).toUpperCase()
    const sizeText = node.size != null && node.size > 0 ? ` · ${fmtBytes(node.size)}` : ""
    return (
      <HStack
        key={`oth-${node.key}`}
        spacing={12}
        padding={{ horizontal: 12, vertical: 12 }}
        background={T.rowBg}
        clipShape={shape(16)}
        frame={{ maxWidth: Infinity }}
        alignment="center"
        contentShape="rect"
        onTapGesture={() => {
          if (!previewable) return
          present({ element: <TextPreviewSheet node={node} />, modalPresentationStyle: "pageSheet" })
        }}
      >
        <ZStack
          frame={{ width: 34, height: 34 }}
          background={previewable ? "rgba(14, 165, 233, 0.16)" : T.cardHi}
          clipShape={shape(10)}
        >
          <Image
            systemName={previewable ? "doc.text" : "doc"}
            font="subheadline"
            foregroundStyle={previewable ? "#0EA5E9" : T.faint}
          />
        </ZStack>
        <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity, alignment: "leading" }}>
          <Text font="subheadline" foregroundStyle={previewable ? T.text : T.sub} lineLimit={1}>
            {node.title}
          </Text>
          <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
            {`${ext}${sizeText}${previewable ? " · 点开阅读" : ""}`}
          </Text>
        </VStack>
        {previewable ? (
          <Image systemName="chevron.right" font="caption2" fontWeight="semibold" foregroundStyle={T.faint} />
        ) : null}
      </HStack>
    )
  }

  const busy = prog != null
  const pct = prog != null ? Math.min(99, Math.floor(prog.ratio * 100)) : 0
  const chipLabel = busy
    ? `${pct}%`
    : off != null
      ? off.bytes > 0
        ? fmtBytes(off.bytes)
        : "下载"
      : "下载"
  const chipIcon = busy ? "arrow.down" : off != null && off.bytes > 0 ? "checkmark" : "arrow.down.to.line"
  const chipHot = busy || (off != null && off.bytes > 0)

  const onChip = () => {
    if (busy) {
      setAsk({ kind: "cancel" })
      return
    }
    if (allAudio.length > 0) present({ element: <DownloadSheet work={work} tracks={tracks} /> })
  }

  const showSwitcher = mode === "version" && (versions.length > 1 || hasExtras)

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <ScrollView
        navigationTitle=""
        navigationBarTitleDisplayMode="inline"
        background={<AmbientBackdrop />}
      >
        <VStack spacing={20} padding={{ horizontal: 16, top: 10, bottom: 160 }} frame={{ maxWidth: Infinity }}>
          {isMac ? (
            // Mac 窗口宽：固定 4:3 尺寸靠左，避免满宽横带裁切
            <HStack frame={{ maxWidth: Infinity }} alignment="top">
              <Image
                imageUrl={work.cover}
                resizable
                scaleToFill
                aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
                frame={{ width: 460, height: 345 }}
                clipShape={shape(20)}
                mask={<Rectangle fill="#FFFFFF" clipShape={shape(20)} />}
                placeholder={<Rectangle fill={T.card} frame={{ width: 460, height: 345 }} />}
                shadow={{ color: "rgba(0,0,0,0.7)", radius: 26, y: 12 }}
              />
              <Spacer />
            </HStack>
          ) : (
            <Image
              imageUrl={work.cover}
              resizable
              scaleToFill
              aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
              frame={{ maxWidth: "infinity", height: 258 }}
              clipShape={shape(20)}
              mask={<Rectangle fill="#FFFFFF" clipShape={shape(20)} />}
              placeholder={<Rectangle fill={T.card} frame={{ maxWidth: "infinity", height: 258 }} />}
              shadow={{ color: "rgba(0,0,0,0.7)", radius: 26, y: 12 }}
            />
          )}

          <VStack alignment="leading" spacing={6} frame={{ maxWidth: Infinity }}>
            <Text font="caption2" fontWeight="bold" foregroundStyle={T.accentText}>
              {rjCode(work.id)}
            </Text>
            <Text font="title2" fontWeight="bold" foregroundStyle={T.text} multilineTextAlignment="leading">
              {work.title}
            </Text>
            <Text font="subheadline" foregroundStyle={T.sub} multilineTextAlignment="leading">
              {work.circle}
            </Text>
          </VStack>

          <HStack spacing={10} frame={{ maxWidth: Infinity }} alignment="center">
            <HStack
              spacing={8}
              padding={{ horizontal: 20, vertical: 15 }}
              frame={{ maxWidth: Infinity }}
              background={T.accent}
              clipShape={shape(26)}
              shadow={{ color: T.accentSoft, radius: 14, y: 6 }}
              contentShape="rect"
              onTapGesture={() => {
                if (activeAudio.length === 0) return
                player.playList(work, activeAudio, 0, tracks)
                present({ element: <PlayerPage /> })
              }}
            >
              <Image systemName="play.fill" font="subheadline" fontWeight="bold" foregroundStyle={T.onAccent} />
              <Text font="subheadline" fontWeight="bold" foregroundStyle={T.onAccent}>
                播放全部
              </Text>
            </HStack>
            <GlassEffectContainer spacing={10}>
              <HStack spacing={10} alignment="center">
                <ZStack
                  frame={{ width: 52, height: 52 }}
                  glassEffect={glass(26)}
                  background={T.glassTint}
                  overlay={glassRim("circle", T, 0.85)}
                  mask={<Rectangle fill="#FFFFFF" clipShape={shape(26)} />}
                  clipShape="circle"
                  shadow={GLASS_SHADOW}
                  contentShape="circle"
                  onTapGesture={() => setFav(library.toggleFavorite(work))}
                  animation={{ animation: Animation.bouncy({ duration: 0.3 }), value: fav ? 1 : 0 }}
                >
                  <Image
                    systemName={fav ? "heart.fill" : "heart"}
                    font="body"
                    foregroundStyle={fav ? T.accent : T.text}
                  />
                </ZStack>
                <ZStack
                  frame={{ width: 52, height: 52 }}
                  glassEffect={glass(26)}
                  background={T.glassTint}
                  overlay={glassRim("circle", T, 0.85)}
                  mask={<Rectangle fill="#FFFFFF" clipShape={shape(26)} />}
                  clipShape="circle"
                  shadow={GLASS_SHADOW}
                  contentShape="circle"
                  onTapGesture={() => present({ element: <ShareCardSheet work={work} /> })}
                >
                  <Image systemName="square.and.arrow.up" font="body" foregroundStyle={T.text} />
                </ZStack>
              </HStack>
            </GlassEffectContainer>
          </HStack>

          <VStack
            alignment="leading"
            spacing={12}
            padding={16}
            glassEffect={glass(18)}
            background={T.glassBg}
            overlay={glassRim(18, T, 0.85)}
            clipShape={shape(18)}
            frame={{ maxWidth: Infinity }}
          >
            <HStack spacing={8} frame={{ maxWidth: Infinity }}>
              <Text font="subheadline" foregroundStyle={T.sub}>
                {formatDuration(work.duration)}
              </Text>
              <Spacer />
              <Image systemName="star.fill" font="caption2" foregroundStyle={T.accent} />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text}>
                {work.rate.toFixed(2)}
              </Text>
              <Text font="caption2" foregroundStyle={T.faint}>
                {`(${work.rateCount})`}
              </Text>
            </HStack>

            <HStack spacing={6} frame={{ maxWidth: Infinity }}>
              <Text font="caption" foregroundStyle={T.sub}>
                {`${work.dlCount.toLocaleString()} DL`}
              </Text>
              <Text font="caption" foregroundStyle={T.faint}>
                ·
              </Text>
              <Text font="caption" foregroundStyle={T.sub}>
                {work.release}
              </Text>
              <Spacer />
            </HStack>

            {work.vas.length > 0 ? (
              <HStack spacing={10} frame={{ maxWidth: Infinity }}>
                <Text font="caption" fontWeight="bold" foregroundStyle={T.accent}>
                  CV
                </Text>
                {work.vas.slice(0, 3).map((v) => (
                  <NavigationLink key={v} destination={<TagPage kind="cv" value={v} />} buttonStyle="plain">
                    <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
                      {v}
                    </Text>
                  </NavigationLink>
                ))}
                {work.vas.length > 3 ? (
                  <Text
                    font="caption2"
                    fontWeight="semibold"
                    foregroundStyle={T.accentText}
                    contentShape="rect"
                    onTapGesture={() => openAll("cv", work.vas)}
                  >
                    {`+${work.vas.length - 3}`}
                  </Text>
                ) : null}
                <Spacer />
              </HStack>
            ) : null}

            {work.vas.length > 0 && work.tags.length > 0 ? (
              <Rectangle fill={T.border} frame={{ maxWidth: Infinity, height: 0.5 }} />
            ) : null}

            {work.tags.length > 0 ? (
              <HStack spacing={6}>
                {work.tags.slice(0, 3).map((t) => (
                  <TagLink key={t} text={t} tone={tagTone(t)} kind="tag" />
                ))}
                {work.tags.length > 3 ? (
                  <Text
                    font="caption2"
                    fontWeight="semibold"
                    foregroundStyle={T.accentText}
                    contentShape="rect"
                    onTapGesture={() => openAll("tag", work.tags)}
                  >
                    {`+${work.tags.length - 3}`}
                  </Text>
                ) : null}
                <Spacer />
              </HStack>
            ) : null}
          </VStack>

          <WikiCard work={work} />

          {/* 曲目 / 文件区块头部 */}
          <HStack frame={{ maxWidth: Infinity }} alignment="center" spacing={8}>
            <Text font="title3" fontWeight="bold" foregroundStyle={T.text}>
              {mode === "files" ? "全部文件" : "曲目"}
            </Text>
            <Spacer />
            <Text font="caption2" foregroundStyle={T.faint}>
              {loading ? "读取中…" : `${activeAudio.length} 轨`}
            </Text>
            <HStack
              spacing={4}
              padding={{ horizontal: 9, vertical: 4 }}
              background={T.veil}
              clipShape={shape(11)}
              contentShape="rect"
              onTapGesture={onChip}
            >
              <Image
                systemName={chipIcon}
                font="caption2"
                fontWeight="semibold"
                foregroundStyle={chipHot ? T.accentText : T.sub}
              />
              <Text font="caption2" fontWeight="semibold" foregroundStyle={chipHot ? T.accentText : T.sub}>
                {chipLabel}
              </Text>
            </HStack>
          </HStack>

          {/* 模式一：智能版本切换胶囊 + 快捷路径条 */}
          {!loading && error == null && showSwitcher ? (
            <VStack spacing={8} frame={{ maxWidth: Infinity }}>
              <ScrollView axes="horizontal" frame={{ height: isMac ? 42 : 36 }}>
                <GlassEffectContainer spacing={8}>
                  <HStack
                    spacing={8}
                    animation={{ animation: Animation.spring({ duration: 0.32, bounce: 0.14 }), value: safeVersionIdx }}
                  >
                    {versions.length > 1
                      ? versions.map((v, i) => {
                          const on = i === safeVersionIdx
                          const hasOff = v.tracks.some((t) => offKeys.has(t.key))
                          const mentionsFmt = v.label.toUpperCase().includes(v.format)
                          const suffix = mentionsFmt ? `${v.tracks.length}轨` : `${v.format} · ${v.tracks.length}轨`
                          return (
                            <HStack
                              key={v.id}
                              spacing={5}
                              padding={{ horizontal: 12, vertical: isMac ? 7 : 6 }}
                              glassEffect={glassCapsule()}
                              background={on ? T.accent : T.glassTint}
                              overlay={on ? ringStroke("capsule", "rgba(255,255,255,0.32)", 0.8) : glassRim("capsule", T, 0.8)}
                              clipShape="capsule"
                              alignment="center"
                              contentShape="capsule"
                              onTapGesture={() => setVersionIdx(i)}
                            >
                              {hasOff ? (
                                <Image
                                  systemName="checkmark.circle.fill"
                                  font="caption2"
                                  foregroundStyle={on ? T.onAccent : T.accentText}
                                />
                              ) : null}
                              <Text
                                font="caption"
                                fontWeight={on ? "semibold" : "medium"}
                                foregroundStyle={on ? T.onAccent : T.text}
                                lineLimit={1}
                              >
                                {v.label}
                              </Text>
                              <Text
                                font="caption2"
                                foregroundStyle={on ? "rgba(255,255,255,0.82)" : T.faint}
                                lineLimit={1}
                              >
                                {suffix}
                              </Text>
                            </HStack>
                          )
                        })
                      : null}
                    <HStack
                      spacing={5}
                      padding={{ horizontal: 12, vertical: isMac ? 7 : 6 }}
                      glassEffect={glassCapsule()}
                      background={T.glassTint}
                      overlay={glassRim("capsule", T, 0.8)}
                      clipShape="capsule"
                      alignment="center"
                      contentShape="capsule"
                      onTapGesture={() => {
                        setBrowsePath([])
                        setMode("files")
                      }}
                    >
                      <Image systemName="folder" font="caption2" foregroundStyle={T.sub} />
                      <Text font="caption" fontWeight="medium" foregroundStyle={T.sub} lineLimit={1}>
                        全部文件
                      </Text>
                    </HStack>
                  </HStack>
                </GlassEffectContainer>
              </ScrollView>

              {versions.length > 1 && activeVersion != null && activeVersion.path.length > 0 ? (
                <PathBar
                  segments={activeVersion.path}
                  onNavigate={(p) => {
                    setBrowsePath(p)
                    setMode("files")
                  }}
                  trailing={
                    <Text font="caption2" foregroundStyle={T.faint} monospacedDigit>
                      {formatDuration(activeVersion.duration)}
                    </Text>
                  }
                />
              ) : null}
            </VStack>
          ) : null}

          {/* 模式二：全部文件目录面包屑（与版本视图共用同一套 PathBar） */}
          {!loading && error == null && mode === "files" ? (
            <PathBar
              segments={browsePath}
              onNavigate={setBrowsePath}
              trailing={
                versions.length > 0 ? (
                  <Text
                    font="caption2"
                    fontWeight="semibold"
                    foregroundStyle={T.accentText}
                    padding={{ horizontal: 10, vertical: 6 }}
                    background={T.accentSoft}
                    clipShape="capsule"
                    lineLimit={1}
                    contentShape="rect"
                    onTapGesture={() => setMode("version")}
                  >
                    版本视图
                  </Text>
                ) : undefined
              }
            />
          ) : null}

          {loading ? (
            <HStack spacing={8} padding={{ vertical: 14 }}>
              <ProgressView />
              <Text font="caption" foregroundStyle={T.sub}>
                正在读取曲目…
              </Text>
            </HStack>
          ) : null}

          {error != null ? (
            <VStack spacing={8} alignment="leading" frame={{ maxWidth: Infinity, alignment: "leading" }}>
              <Text font="footnote" foregroundStyle={T.accentText} multilineTextAlignment="leading">
                {error}
              </Text>
              <Text
                font="footnote"
                fontWeight="semibold"
                foregroundStyle={T.text}
                padding={{ horizontal: 14, vertical: 8 }}
                background={T.card}
                overlay={ringStroke(12, T.border, 0.75)}
                clipShape={shape(12)}
                contentShape="rect"
                onTapGesture={() => setReload((n) => n + 1)}
              >
                重试
              </Text>
            </VStack>
          ) : null}

          {(() => {
            const e = lastDownloadError()
            return e != null && e.workId === work.id && (prog == null || prog.running + prog.queued === 0) ? (
              <Text font="caption2" foregroundStyle={T.accentText}>
                {`下载中断：${e.message}`}
              </Text>
            ) : null
          })()}

          <VStack
            spacing={0}
            frame={{ maxWidth: Infinity }}
            animation={{ animation: Animation.smooth({ duration: 0.25 }), value: `${mode}:${versionIdx}:${browsePath.join("/")}` }}
          >
          {mode === "version" ? (
            <LazyVStack
              key={`ver-${safeVersionIdx}`}
              spacing={8}
              frame={{ maxWidth: Infinity }}
              transition={Transition.opacity()}
            >
              {(activeVersion != null ? activeVersion.tracks : allAudio).map((track, idx) =>
                renderAudioRow(track, idx)
              )}
            </LazyVStack>
          ) : (
            <LazyVStack
              key={`dir-${browsePath.join("/")}`}
              spacing={8}
              frame={{ maxWidth: Infinity }}
              transition={Transition.opacity()}
            >
              {browsePath.length > 0 ? (
                <HStack
                  spacing={10}
                  padding={{ horizontal: 12, vertical: 11 }}
                  background={T.rowBg}
                  clipShape={shape(16)}
                  frame={{ maxWidth: Infinity }}
                  alignment="center"
                  contentShape="rect"
                  onTapGesture={() => setBrowsePath((prev) => prev.slice(0, -1))}
                >
                  <Image systemName="arrow.turn.up.left" font="caption" fontWeight="semibold" foregroundStyle={T.accentText} frame={{ width: 22 }} />
                  <Text font="subheadline" fontWeight="medium" foregroundStyle={T.text}>
                    返回上一级
                  </Text>
                  <Spacer />
                </HStack>
              ) : null}
              {(() => {
                let audioIdx = 0
                return sortedDirNodes.map((node) => {
                  if (node.type === "folder") return renderFolderRow(node)
                  if (isPlayableAudio(node)) return renderAudioRow(node, audioIdx++)
                  if (isImageNode(node)) return renderImageRow(node)
                  return renderOtherRow(node)
                })
              })()}
            </LazyVStack>
          )}
          </VStack>
        </VStack>
      </ScrollView>

      {ask?.kind === "cancel" ? (
        <ConfirmLayer
          title="停止下载？"
          message={`已经下完的 ${prog?.done ?? 0} 轨会留在本机，排队中的取消掉。`}
          action="停止"
          onAction={() => {
            cancelWork(work.id)
            setAsk(null)
          }}
          onCancel={() => setAsk(null)}
        />
      ) : null}

      {ask?.kind === "delTrack" ? (
        <ConfirmLayer
          title="删除离线音频？"
          message={`“${cleanTitle(ask.track.title)}”将从本机移除，之后需要重新下载。`}
          action="删除"
          onAction={() => {
            removeTrack(work.id, ask.track.key)
            setAsk(null)
          }}
          onCancel={() => setAsk(null)}
        />
      ) : null}
    </ZStack>
  )
}

/** 详情页「+N」后面的全部 CV / 全部标签。点进去就是现成的 TagPage。 */
function AllListSheet({ title, kind, values }: { title: string; kind: TagKind; values: string[] }) {
  const T = usePalette()
  return (
    <NavigationStack>
      <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }} background={T.bg}>
        <Rectangle fill={T.bg} ignoresSafeArea />
        <ScrollView navigationTitle={title} navigationBarTitleDisplayMode="inline">
          <VStack spacing={10} padding={{ horizontal: 16, top: 12, bottom: 40 }} frame={{ maxWidth: Infinity }}>
            <ListCard>
              {values.map((v, i) => (
                <NavigationLink key={v} destination={<TagPage kind={kind} value={v} />} buttonStyle="plain">
                  <ListRow
                    icon={kind === "cv" ? "person" : "tag"}
                    title={v}
                    chevron
                    last={i === values.length - 1}
                  />
                </NavigationLink>
              ))}
            </ListCard>
          </VStack>
        </ScrollView>
      </ZStack>
    </NavigationStack>
  )
}
