import { library } from "./store"
import type { ListenRecord } from "./store"

export const NIGHT_HOURS = [22, 23, 0, 1, 2, 3]

export function fmtHM(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const hh = Math.floor(s / 3600)
  let h = hh
  let m = Math.round((s % 3600) / 60)
  if (m >= 60) {
    h += 1
    m = 0
  }
  if (h > 0) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`
  if (m > 0) return `${m} 分钟`
  return `${s} 秒`
}

export function fmtCompact(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  if (s >= 36000) return `${(s / 3600).toFixed(1)}h`
  if (s >= 3600) {
    let h = Math.floor(s / 3600)
    let m = Math.round((s % 3600) / 60)
    if (m >= 60) {
      h += 1
      m = 0
    }
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }
  if (s >= 60) return `${Math.round(s / 60)}m`
  return `${s}s`
}

export interface Totals {
  seconds: number
  nightSeconds: number
  nightRatio: number
  peakHour: number
  peakSeconds: number
  workCount: number
  trackCount: number
  playCount: number
  hours: number[]
}

export function totals(): Totals {
  const hours = library.hours.slice()
  const seconds = library.totalSeconds
  let night = 0
  for (const h of NIGHT_HOURS) night += hours[h] ?? 0
  let peakHour = 0
  let peakSeconds = 0
  for (let i = 0; i < 24; i++) {
    if ((hours[i] ?? 0) > peakSeconds) {
      peakSeconds = hours[i] ?? 0
      peakHour = i
    }
  }
  const records = library.tracks
  const workIds = new Set<number>()
  let plays = 0
  for (const r of records) {
    workIds.add(r.workId)
    plays += r.plays
  }
  return {
    seconds,
    nightSeconds: night,
    nightRatio: seconds > 0 ? night / seconds : 0,
    peakHour,
    peakSeconds,
    workCount: workIds.size,
    trackCount: records.length,
    playCount: plays,
    hours,
  }
}

export interface Bucket {
  name: string
  seconds: number
  works: number
  count: number
}

interface BucketAcc {
  name: string
  seconds: number
  workIds: Set<number>
  count: number
}

function push(map: Map<string, BucketAcc>, name: string, r: ListenRecord) {
  if (name.length === 0) return
  const found = map.get(name)
  if (found == null) {
    map.set(name, { name, seconds: r.seconds, workIds: new Set([r.workId]), count: 1 })
  } else {
    found.seconds += r.seconds
    found.workIds.add(r.workId)
    found.count += 1
  }
}

function finishBuckets(map: Map<string, BucketAcc>, limit: number): Bucket[] {
  return [...map.values()]
    .map((acc) => ({
      name: acc.name,
      seconds: acc.seconds,
      works: acc.workIds.size,
      count: acc.count,
    }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, limit)
}

export function topCircles(limit: number): Bucket[] {
  const map = new Map<string, BucketAcc>()
  for (const r of library.tracks) push(map, r.circle, r)
  return finishBuckets(map, limit)
}

export function topTags(limit: number): Bucket[] {
  const map = new Map<string, BucketAcc>()
  for (const r of library.tracks) {
    for (const t of r.tags) push(map, t, r)
  }
  return finishBuckets(map, limit)
}

export function topVas(limit: number): Bucket[] {
  const map = new Map<string, BucketAcc>()
  for (const r of library.tracks) {
    for (const v of r.vas) push(map, v, r)
  }
  return finishBuckets(map, limit)
}

export function topLoops(limit: number): ListenRecord[] {
  return library.tracks
    .slice()
    .sort((a, b) => b.plays - a.plays || b.seconds - a.seconds)
    .slice(0, limit)
}

export interface WorkRank {
  workId: number
  workTitle: string
  circle: string
  cover: string
  seconds: number
  plays: number
  tracks: number
  record: ListenRecord
}

export function topWorks(limit: number): WorkRank[] {
  const map = new Map<number, WorkRank>()
  for (const r of library.tracks) {
    const found = map.get(r.workId)
    if (found == null) {
      map.set(r.workId, {
        workId: r.workId,
        workTitle: r.workTitle,
        circle: r.circle,
        cover: r.cover,
        seconds: r.seconds,
        plays: r.plays,
        tracks: 1,
        record: r,
      })
    } else {
      found.seconds += r.seconds
      found.plays += r.plays
      found.tracks += 1
      if (r.seconds > found.record.seconds) {
        found.record = r
        if (r.workTitle.length > 0) found.workTitle = r.workTitle
        if (r.circle.length > 0) found.circle = r.circle
      }
      if (found.cover.length === 0 && r.cover.length > 0) {
        found.cover = r.cover
      }
    }
  }
  return [...map.values()]
    .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays)
    .slice(0, limit)
}

export type PeriodKey = "morning" | "day" | "evening" | "night"

export interface PeriodStat {
  key: PeriodKey
  label: string
  range: string
  hours: number[]
  seconds: number
  ratio: number
}

const PERIOD_DEFS: { key: PeriodKey; label: string; range: string; hours: number[] }[] = [
  { key: "morning", label: "清晨", range: "05–10", hours: [5, 6, 7, 8, 9] },
  { key: "day", label: "白天", range: "10–17", hours: [10, 11, 12, 13, 14, 15, 16] },
  { key: "evening", label: "傍晚", range: "17–22", hours: [17, 18, 19, 20, 21] },
  { key: "night", label: "深夜", range: "22–05", hours: [22, 23, 0, 1, 2, 3, 4] },
]

export function periodOfHour(h: number): PeriodKey {
  const hh = ((Math.floor(h) % 24) + 24) % 24
  if (hh >= 5 && hh < 10) return "morning"
  if (hh >= 10 && hh < 17) return "day"
  if (hh >= 17 && hh < 22) return "evening"
  return "night"
}

export function periodBreakdown(hours: number[]): PeriodStat[] {
  const total = hours.reduce((acc, v) => acc + Math.max(0, v ?? 0), 0)
  return PERIOD_DEFS.map((def) => {
    const seconds = def.hours.reduce((acc, h) => acc + Math.max(0, hours[h] ?? 0), 0)
    return {
      key: def.key,
      label: def.label,
      range: def.range,
      hours: def.hours,
      seconds,
      ratio: total > 0 ? seconds / total : 0,
    }
  })
}

export interface DonutSlice {
  name: string
  seconds: number
  ratio: number
  percent: number
  isOther: boolean
}

export function donutSlices(buckets: Bucket[], limit = 5): DonutSlice[] {
  const valid = buckets.filter((b) => b.seconds > 0)
  if (valid.length === 0) return []
  const total = valid.reduce((acc, b) => acc + b.seconds, 0)
  const head = valid.slice(0, limit)
  const tail = valid.slice(limit)
  const out: DonutSlice[] = head.map((b) => {
    const ratio = total > 0 ? b.seconds / total : 0
    return {
      name: b.name,
      seconds: b.seconds,
      ratio,
      percent: Math.round(ratio * 100),
      isOther: false,
    }
  })
  if (tail.length > 0) {
    const restSum = tail.reduce((acc, b) => acc + b.seconds, 0)
    if (restSum > 0) {
      const ratio = total > 0 ? restSum / total : 0
      out.push({
        name: "其他",
        seconds: restSum,
        ratio,
        percent: Math.round(ratio * 100),
        isOther: true,
      })
    }
  }
  return out
}

export interface ListeningPersona {
  title: string
  icon: string
  badge: string
  summary: string
  highlights: string[]
}

const RE_EAR = /耳|掏耳|舔耳|耳舐め|耳かき/
const RE_SLEEP = /助眠|催眠|安眠|添い寝|睡眠/
const RE_HEAL = /治愈|温柔|撒娇|甘やかし|癒し|纯爱/
const RE_NATURE = /雨|环境|自然|白噪/

export function computePersona(
  t: Totals,
  tags: Bucket[],
  vas: Bucket[],
  circles: Bucket[],
  loops: ListenRecord[],
): ListeningPersona {
  const periods = periodBreakdown(t.hours)
  const ratioOf = (k: PeriodKey) => periods.find((p) => p.key === k)?.ratio ?? 0
  const morningRatio = ratioOf("morning")
  const dayRatio = ratioOf("day")
  const eveningRatio = ratioOf("evening")
  const nightRatio = ratioOf("night")
  const dominant = periods.slice().sort((a, b) => b.seconds - a.seconds)[0]

  const topTagsText = tags
    .slice(0, 3)
    .map((x) => x.name)
    .join(" ")
  const totalTagSec = tags.reduce((acc, b) => acc + Math.max(0, b.seconds), 0)
  const topTagRatio = tags.length > 0 && totalTagSec > 0 ? tags[0].seconds / totalTagSec : 0
  const topLoop = loops[0]

  let title = "声境漫游者"
  let icon = "headphones"

  if (t.nightRatio >= 0.55) {
    icon = "moon.stars.fill"
    if (RE_EAR.test(topTagsText)) title = "午夜掏耳家"
    else if (RE_SLEEP.test(topTagsText)) title = "深夜助眠派"
    else if (RE_HEAL.test(topTagsText)) title = "深夜治愈党"
    else if (RE_NATURE.test(topTagsText)) title = "深夜听雨客"
    else title = "午夜沉浸派"
  } else if (
    topLoop != null &&
    t.trackCount >= 3 &&
    (topLoop.plays >= 8 || (t.seconds > 0 && topLoop.seconds / t.seconds >= 0.35))
  ) {
    title = "单曲深情循环家"
    icon = "repeat.circle.fill"
  } else if (morningRatio >= 0.38) {
    title = "清晨元气听客"
    icon = "sun.horizon.fill"
  } else if (dayRatio >= 0.42) {
    title = "白日偷闲旅人"
    icon = "sun.max.fill"
  } else if (eveningRatio >= 0.38) {
    title = "黄昏放松派"
    icon = "sunset.fill"
  } else if (t.workCount >= 10 && topTagRatio < 0.25) {
    title = "全能声音收藏家"
    icon = "sparkles"
  } else if (RE_EAR.test(topTagsText)) {
    title = "耳畔鉴赏家"
    icon = "ear"
  } else if (RE_SLEEP.test(topTagsText)) {
    title = "安眠守护者"
    icon = "bed.double.fill"
  } else if (RE_HEAL.test(topTagsText)) {
    title = "温柔治愈系"
    icon = "heart.fill"
  } else if (RE_NATURE.test(topTagsText)) {
    title = "自然声景旅人"
    icon = "cloud.rain.fill"
  }

  const nightPct = Math.round(t.nightRatio * 100)
  const badge = t.nightRatio >= 0.4 ? `深夜 ${nightPct}%` : `高峰 ${hourLabel(t.peakHour)}:00`

  const peakPart = `最常在 ${hourLabel(t.peakHour)}:00 打开声音`
  const periodPart =
    nightRatio >= 0.45
      ? `深夜 22–04 占了 ${nightPct}% 的收听时长`
      : dominant != null && dominant.seconds > 0
        ? `${dominant.label} ${dominant.range} 占了 ${Math.round(dominant.ratio * 100)}% 的时长`
        : "收听节奏分布得颇为均匀"

  let tastePart = ""
  if (vas.length > 0 && tags.length > 0) {
    tastePart = `，偏爱「${tags[0].name}」与 ${vas[0].name}`
  } else if (vas.length > 0) {
    tastePart = `，最常陪伴你的是 ${vas[0].name}`
  } else if (tags.length > 0) {
    tastePart = `，偏爱「${tags[0].name}」标签`
  } else if (circles.length > 0) {
    tastePart = `，常听 ${circles[0].name}`
  }
  const summary = `${peakPart}，${periodPart}${tastePart}。`

  const highlights: string[] = []
  highlights.push(`高峰 ${hourLabel(t.peakHour)}:00`)
  if (vas.length > 0) highlights.push(`最爱 ${vas[0].name}`)
  else if (circles.length > 0) highlights.push(`常听 ${circles[0].name}`)
  if (tags.length > 0) highlights.push(tags[0].name)
  else if (topLoop != null && topLoop.plays >= 2) highlights.push(`单轨最高 ${topLoop.plays} 次`)

  return {
    title,
    icon,
    badge,
    summary,
    highlights: highlights.slice(0, 3),
  }
}

export function listeningPersona(): ListeningPersona {
  const t = totals()
  return computePersona(t, topTags(10), topVas(5), topCircles(5), topLoops(3))
}

export function hourLabel(h: number): string {
  return String(h).padStart(2, "0")
}
