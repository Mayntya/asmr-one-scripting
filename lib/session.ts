import type { TrackNode, Work } from "./api"
import { assetUrl, fixWorkHosts } from "./api"
import { joinDocPath, readDataFile, removeDataFile, writeDataFile } from "./filestore"

export interface SavedSession {
  work: Work
  tracks: TrackNode[]
  index: number
  time: number
  subtitleOn: boolean
}

const FILE = joinDocPath("asmr-session.json")
/** 文件写不进去（Mac 脚本没开文件权限）时的兜底键。会话是单机数据，不进 WebDAV。 */
const FALLBACK_KEY = "asmr.session.fallback"

export function saveSession(s: SavedSession | null) {
  if (s == null) {
    removeDataFile(FILE, FALLBACK_KEY)
    return
  }
  try {
    writeDataFile(FILE, FALLBACK_KEY, JSON.stringify(s))
  } catch {}
}

export function loadSession(): SavedSession | null {
  try {
    const raw = readDataFile(FILE, FALLBACK_KEY)
    if (raw == null) return null
    const j: any = JSON.parse(raw)
    if (j == null || j.work == null || j.work.id == null) return null
    const tracks: TrackNode[] = Array.isArray(j.tracks)
      ? j.tracks
          .filter((t: any) => t != null && typeof t.key === "string")
          .map((t: any) => ({
            ...t,
            url: typeof t.url === "string" && t.url.length > 0 ? assetUrl(t.url) : undefined,
            lowUrl: typeof t.lowUrl === "string" && t.lowUrl.length > 0 ? assetUrl(t.lowUrl) : undefined,
          }))
      : []
    if (tracks.length === 0) return null
    const index = Math.min(Math.max(Number(j.index ?? 0) | 0, 0), tracks.length - 1)
    return {
      work: fixWorkHosts(j.work as Work),
      tracks,
      index,
      time: Number(j.time ?? 0),
      subtitleOn: j.subtitleOn === true,
    }
  } catch {
    return null
  }
}
