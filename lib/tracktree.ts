import type { TrackNode } from "./api"
import { AUDIO_EXTS, audioExt } from "./downloads"

export interface AudioVersion {
  id: string
  /** 从作品根目录起的真实文件夹路径段。 */
  path: string[]
  /** 胶囊上显示的简洁版本名。 */
  label: string
  /** 主导扩展名（大写，如 MP3 / WAV / FLAC / M4A / MP4）。 */
  format: string
  /** 该目录下直接包含的可播放音频轨。 */
  tracks: TrackNode[]
  /** 音频总时长（秒）。 */
  duration: number
}

const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|bmp)$/i
const TEXT_EXT_RE = /\.(txt|lrc|vtt|srt|ass|ssa|md|json|log)$/i

export function isPlayableAudio(n: TrackNode): boolean {
  return n.type === "audio" && (n.url != null || n.lowUrl != null)
}

export function isImageNode(n: TrackNode): boolean {
  return n.type === "image" || (n.type !== "folder" && IMAGE_EXT_RE.test(n.title))
}

export function isTextNode(n: TrackNode): boolean {
  return n.type !== "folder" && !isPlayableAudio(n) && !isImageNode(n) && TEXT_EXT_RE.test(n.title)
}

function dominantFormat(tracks: TrackNode[]): string {
  const counts = new Map<string, number>()
  for (const t of tracks) {
    const ext = audioExt(t.title).toUpperCase()
    counts.set(ext, (counts.get(ext) ?? 0) + 1)
  }
  let best = "MP3"
  let max = -1
  for (const [ext, c] of counts) {
    if (c > max) {
      max = c
      best = ext
    }
  }
  return best
}

/** 计算所有版本的公共前缀目录长度，用于去掉所有作品共有的单层外包目录（如 RJ01234567/）。 */
function commonPrefixLen(paths: string[][]): number {
  if (paths.length === 0) return 0
  let n = 0
  const first = paths[0]
  while (n < first.length) {
    const seg = first[n]
    if (paths.every((p) => p.length > n && p[n] === seg)) n += 1
    else break
  }
  return n
}

/** 递归收集所有直接含有可播放音频的目录，作为可切换的音频版本列表。 */
export function extractAudioVersions(root: TrackNode[]): AudioVersion[] {
  const raw: { path: string[]; tracks: TrackNode[] }[] = []

  const walk = (nodes: TrackNode[], path: string[]) => {
    const directAudio = nodes.filter(isPlayableAudio)
    if (directAudio.length > 0) {
      raw.push({ path, tracks: directAudio })
    }
    for (const n of nodes) {
      if (n.type === "folder") {
        walk(n.children, [...path, n.title])
      }
    }
  }

  walk(root, [])
  if (raw.length === 0) return []

  const prefix = raw.length > 1 ? commonPrefixLen(raw.map((r) => r.path)) : 0
  const leafCounts = new Map<string, number>()
  for (const r of raw) {
    const leaf = r.path.length > 0 ? r.path[r.path.length - 1] : "__root__"
    leafCounts.set(leaf, (leafCounts.get(leaf) ?? 0) + 1)
  }

  return raw.map((r) => {
    const rel = r.path.slice(prefix)
    const leaf = r.path.length > 0 ? r.path[r.path.length - 1] : "__root__"
    let label: string
    if (r.path.length === 0) {
      label = raw.length > 1 ? "根目录" : "正片"
    } else if ((leafCounts.get(leaf) ?? 0) === 1) {
      label = leaf
    } else if (rel.length > 0) {
      label = rel.join(" / ")
    } else {
      label = r.path.join(" / ")
    }
    const duration = r.tracks.reduce((sum, t) => sum + (Number(t.duration) || 0), 0)
    return {
      id: r.path.length > 0 ? r.path.join("/") : "__root__",
      path: r.path,
      label,
      format: dominantFormat(r.tracks),
      tracks: r.tracks,
      duration,
    }
  })
}

const BONUS_RE = /特典|おまけ|bonus|extra|试听|試聴|pv|trailer|sample|bgm|効果音のみ|seのみ|voice.?only|台本|脚本|字幕|lrc/i
const NO_SE_RE = /se無|seなし|効果音無|効果音なし|无se|无音效|without.?se|no.?se/i
const WITH_SE_RE = /se有|seあり|効果音有|効果音あり|有se|带音效|本編|本编|main/i
const MP3_HINT_RE = /mp3|軽量|圧縮|压缩/i
const WAV_HINT_RE = /wav|高音質|無圧縮|无损/i
const PREF_LANG_RE = /中文|汉语|漢語|简中|繁中|国语|國語|日本語|日文|日語|\b(jp|ja|zh|chs|cht)\b/i
const OTHER_LANG_RE = /英語|英语|english|韓国語|韩语|韓語|korean|한국어|español|français|deutsch/i

/** 智能选择进入详情页时默认展示的音频版本下标。 */
export function pickDefaultVersion(
  versions: AudioVersion[],
  opts?: { activeTrackKey?: string; offlineKeys?: Set<string> }
): number {
  if (versions.length <= 1) return 0

  const activeKey = opts?.activeTrackKey ?? ""
  if (activeKey.length > 0) {
    const activeIdx = versions.findIndex((v) => v.tracks.some((t) => t.key === activeKey))
    if (activeIdx >= 0) return activeIdx
  }

  let bestIdx = 0
  let bestScore = -1e9
  const offKeys = opts?.offlineKeys

  for (let i = 0; i < versions.length; i++) {
    const v = versions[i]
    const pathText = v.path.join(" / ")
    const fmt = v.format.toLowerCase()
    let score = 0

    if (offKeys != null && offKeys.size > 0 && v.tracks.some((t) => offKeys.has(t.key))) {
      score += 50
    }

    if (AUDIO_EXTS.includes(fmt)) score += 40
    else score -= 40

    if (fmt === "mp3" || MP3_HINT_RE.test(pathText)) score += 30
    else if (fmt === "m4a" || fmt === "aac" || fmt === "ogg" || fmt === "opus") score += 20
    else if (fmt === "flac") score += 5
    else if (fmt === "wav" || WAV_HINT_RE.test(pathText)) score -= 10

    if (BONUS_RE.test(pathText)) score -= 35
    if (NO_SE_RE.test(pathText)) score -= 12
    else if (WITH_SE_RE.test(pathText)) score += 12

    if (PREF_LANG_RE.test(pathText)) score += 16
    else if (OTHER_LANG_RE.test(pathText)) score -= 16

    score += Math.min(10, v.tracks.length * 0.5)

    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }

  return bestIdx
}

/** 按路径段取某层文件夹下的节点列表；找不到时回落根目录。 */
export function nodesAtPath(root: TrackNode[], path: string[]): TrackNode[] {
  let cur = root
  for (const seg of path) {
    const folder = cur.find((n) => n.type === "folder" && n.title === seg)
    if (folder == null) return root
    cur = folder.children
  }
  return cur
}

/** 统计文件夹子树里的音频 / 图片 / 其他文件 / 子目录数量。 */
export function folderSummary(folder: TrackNode): { audio: number; images: number; other: number; folders: number } {
  let audio = 0
  let images = 0
  let other = 0
  let folders = 0

  const walk = (nodes: TrackNode[]) => {
    for (const n of nodes) {
      if (n.type === "folder") {
        folders += 1
        walk(n.children)
      } else if (isPlayableAudio(n)) {
        audio += 1
      } else if (isImageNode(n)) {
        images += 1
      } else {
        other += 1
      }
    }
  }

  walk(folder.children)
  return { audio, images, other, folders }
}

/** 判断整棵树里是否存在非音频文件或子目录（用于决定是否展示“全部文件”入口）。 */
export function hasExtraFilesOrFolders(root: TrackNode[]): boolean {
  for (const n of root) {
    if (n.type === "folder") return true
    if (!isPlayableAudio(n)) return true
  }
  return false
}
