import type { Work } from "./api"
import { fixWorkHosts } from "./api"
import { joinDocPath, readDataFile, writeDataFile } from "./filestore"

export interface ThemeDefLike {
  title: string
  sub: string
  query: string
}

export interface ThemeSetLike {
  theme: ThemeDefLike
  works: Work[]
}

export interface HomeSnapshot {
  savedAt: number
  total: number
  pool: Work[]
  best: Work[]
  themes: ThemeSetLike[]
}

export const HOME_FRESH_MS = 10 * 60 * 1000

const FILE = joinDocPath("asmr-home-cache.json")
const FALLBACK_KEY = "asmr.home.cache"

function cleanWorks(raw: any, limit: number): Work[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((w: any) => w != null && typeof w.id === "number")
    .slice(0, limit)
    .map((w: any) => fixWorkHosts(w as Work))
}

/** 读取本机首页快照（SWR 冷启动秒开），自动重写当前镜像网关地址。 */
export function loadHomeCache(): HomeSnapshot | null {
  try {
    const raw = readDataFile(FILE, FALLBACK_KEY)
    if (raw == null) return null
    const parsed: any = JSON.parse(raw)
    if (parsed == null || typeof parsed.savedAt !== "number") return null
    const pool = cleanWorks(parsed.pool, 100)
    const best = cleanWorks(parsed.best, 12)
    const themes: ThemeSetLike[] = Array.isArray(parsed.themes)
      ? parsed.themes
          .filter((s: any) => s != null && s.theme != null && typeof s.theme.title === "string" && Array.isArray(s.works))
          .slice(0, 5)
          .map((s: any) => ({
            theme: {
              title: String(s.theme.title),
              sub: String(s.theme.sub ?? ""),
              query: String(s.theme.query ?? ""),
            },
            works: cleanWorks(s.works, 6),
          }))
          .filter((s: ThemeSetLike) => s.works.length > 0)
      : []
    if (pool.length === 0 && best.length === 0) return null
    return {
      savedAt: parsed.savedAt,
      total: Number(parsed.total) || pool.length,
      pool,
      best,
      themes,
    }
  } catch {
    return null
  }
}

/** 写入本机首页快照，裁剪体积避免存储膨胀。 */
export function saveHomeCache(snap: Omit<HomeSnapshot, "savedAt">): void {
  try {
    const trimmed: HomeSnapshot = {
      savedAt: Date.now(),
      total: Number(snap.total) || snap.pool.length,
      pool: snap.pool.slice(0, 100),
      best: snap.best.slice(0, 12),
      themes: snap.themes.slice(0, 5).map((s) => ({
        theme: s.theme,
        works: s.works.slice(0, 6),
      })),
    }
    writeDataFile(FILE, FALLBACK_KEY, JSON.stringify(trimmed))
  } catch {}
}
