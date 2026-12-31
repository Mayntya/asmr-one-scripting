/**
 * J-ASMR Wiki（j-asmr-wiki.com/zh）数据源。
 *
 * 站内是 Next.js SSR，中文标题 / AI 中文简介 / 编辑理由都在 HTML 里，
 * 没有公开 API，所以直接抓 HTML 正则解析。全部结果落磁盘缓存，
 * 作品条目大量可能不存在（站里只收了一千部左右），命中与否都缓存。
 */
import { fetch } from "scripting"
import { withTimeout } from "./api"
import { rjCode } from "./theme"

const HOST = "https://www.j-asmr-wiki.com"

/** 脚本运行环境（scripting-ts run）下没有 FileManager，退回内存缓存。 */
function rootDir(): string | null {
  try {
    const fm: any = FileManager as any
    const dir = fm?.appGroupDocumentsDirectory
    return typeof dir === "string" && dir.length > 0 ? dir + "/asmr-wiki" : null
  } catch {
    return null
  }
}

const memCache = new Map<string, any>()

const DAY = 86400_000
const WORK_TTL = 30 * DAY
const MISS_TTL = 3 * DAY
const COLL_TTL = 1 * DAY
const INDEX_TTL = 6 * 3600_000

export interface WikiWork {
  rj: string
  /** 中文标题 */
  title: string
  /** 原文（日文）标题，用于对照 */
  jpTitle: string
  /** 中文简介 */
  desc: string
  /** 编辑列出的看点 */
  highlights: string[]
  format: string
  size: string
  r18: boolean
  saved: number
}

export interface WikiCollection {
  slug: string
  title: string
  blurb: string
  count: number
  saved: number
}

export interface WikiPick {
  rj: string
  title: string
  why: string
}

export interface WikiCollectionDetail {
  slug: string
  title: string
  intro: string
  picks: WikiPick[]
  saved: number
}

function readCache<T>(file: string, ttl: number): T | null {
  try {
    const dir = rootDir()
    const obj: any = dir == null ? memCache.get(file) : (() => {
      const path = dir + "/" + file
      if (!FileManager.existsSync(path)) return null
      return JSON.parse(FileManager.readAsStringSync(path))
    })()
    if (obj == null) return null
    if (typeof obj.saved !== "number" || Date.now() - obj.saved > ttl) return null
    return obj as T
  } catch {
    return null
  }
}

function writeCache(file: string, obj: any) {
  try {
    const dir = rootDir()
    if (dir == null) {
      memCache.set(file, obj)
      return
    }
    if (!FileManager.existsSync(dir)) FileManager.createDirectorySync(dir, true)
    FileManager.writeAsStringSync(dir + "/" + file, JSON.stringify(obj))
  } catch {
    memCache.set(file, obj)
  }
}

/** Wikitext 里全是实体，先去 HTML 标签再还原实体，避免误删文本中的 <...>。 */
function decode(s: string): string {
  return s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
}

const REQ_TIMEOUT = 10000

async function getHtml(path: string): Promise<string | null> {
  try {
    const res = await withTimeout(
      fetch(HOST + path, {
        headers: {
          Accept: "text/html",
          "Accept-Language": "zh-CN,zh;q=0.9",
        },
      }),
      REQ_TIMEOUT
    )
    if (!res.ok) return null
    return await withTimeout(res.text() as Promise<string>, REQ_TIMEOUT)
  } catch {
    return null
  }
}

/** 本地作品 id（432317）↔ DLsite RJ 号（RJ432317）。 */
export function workRj(id: number | string): string {
  return rjCode(id)
}

export function rjText(rj: string): string {
  return rj.toUpperCase()
}

/** 站内正文只保留 <main> 之前的那一段就够，减小误匹配。 */
function bodyOf(html: string): string {
  const cut = html.indexOf("<footer")
  const s = html.indexOf("<main")
  if (s < 0) return html
  return html.slice(s, cut > s ? cut : undefined)
}

const inflightWork = new Map<string, Promise<WikiWork | null>>()
let inflightCollections: Promise<WikiCollection[]> | null = null
const inflightCollection = new Map<string, Promise<WikiCollectionDetail | null>>()

function readRawCache<T>(file: string): T | null {
  try {
    const dir = rootDir()
    const obj: any = dir == null ? memCache.get(file) : (() => {
      const path = dir + "/" + file
      if (!FileManager.existsSync(path)) return null
      return JSON.parse(FileManager.readAsStringSync(path))
    })()
    return obj != null ? (obj as T) : null
  } catch {
    return null
  }
}

export async function fetchWikiWork(rj: string): Promise<WikiWork | null> {
  const key = rjText(rj)
  const cacheName = `work-${key}.json`
  const raw = readRawCache<WikiWork>(cacheName)
  if (raw != null && typeof raw.saved === "number") {
    const age = Date.now() - raw.saved
    // 负缓存用短 TTL，正缓存用长 TTL，只读一次盘
    if (raw.rj.length === 0 && age <= MISS_TTL) return null
    if (raw.rj.length > 0 && age <= WORK_TTL) return raw
  }
  const ongoing = inflightWork.get(key)
  if (ongoing != null) return ongoing
  const task = (async () => {
    const html = await getHtml(`/zh/works/${key}`)
    if (html == null) return null

    const body = bodyOf(html)
    const h1 = /<h1 class="text-3xl[^"]*">([\s\S]*?)<\/h1>/.exec(body)
    if (!h1) {
      writeCache(cacheName, { rj: "", saved: Date.now() })
      return null
    }

    const jp = /<h1 class="text-3xl[\s\S]*?<\/h1>\s*<p class="mt-1[^"]*">([\s\S]*?)<\/p>/.exec(body)
    const desc = /关于本作品<\/h2>\s*<p[^>]*>([\s\S]*?)<\/p>/.exec(body)
    const ul = /您会喜欢的理由<\/h2>\s*<ul[^>]*>([\s\S]*?)<\/ul>/.exec(body)
    const flat = body.replace(/<!--[\s\S]*?-->/g, "")
    const fmt = /格式:\s*([^<]+)<\/span>/.exec(flat)
    const size = /大小:\s*([^<]+)<\/span>/.exec(flat)

    const highlights: string[] = []
    if (ul) {
      const re = /<li[^>]*>[\s\S]*?<\/span>([\s\S]*?)<\/li>/g
      let m: RegExpExecArray | null
      while ((m = re.exec(ul[1])) && highlights.length < 6) {
        const t = decode(m[1])
        if (t.length > 0) highlights.push(t)
      }
    }

    const work: WikiWork = {
      rj: key,
      title: decode(h1[1]),
      jpTitle: jp ? decode(jp[1]) : "",
      desc: desc ? decode(desc[1]) : "",
      highlights,
      format: fmt ? decode(fmt[1]) : "",
      size: size ? decode(size[1]) : "",
      r18: /R18<\/?span|>R18</.test(body),
      saved: Date.now(),
    }
    writeCache(cacheName, work)
    return work
  })()
  inflightWork.set(key, task)
  try {
    return await task
  } finally {
    inflightWork.delete(key)
  }
}

export async function fetchCollections(): Promise<WikiCollection[]> {
  const cached = readCache<{ items: WikiCollection[]; saved: number }>("collections.json", INDEX_TTL)
  if (cached) return cached.items
  if (inflightCollections != null) return inflightCollections

  const task = (async () => {
    const html = await getHtml("/zh/features")
    if (html == null) return []

    const items: WikiCollection[] = []
    // 卡片：<a href="/zh/features/<slug>">…</a>，里面带标题与摘要
    const re = /<a[^>]+href="\/zh\/features\/([a-z0-9-]+)"[\s\S]*?<\/a>/g
    let m: RegExpExecArray | null
    while ((m = re.exec(html))) {
      const slug = m[1]
      if (items.some((it) => it.slug === slug)) continue
      const block = m[0]
      const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/.exec(block)
      const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(block)
      const cnt = /(\d+)\s*部作品/.exec(block.replace(/<[^>]+>/g, " "))
      if (!h3) continue
      const count = cnt ? Number(cnt[1]) : 0
      if (count === 0) continue
      items.push({
        slug,
        title: decode(h3[1]),
        blurb: p ? decode(p[1]) : "",
        count,
        saved: 0,
      })
    }
    writeCache("collections.json", { items, saved: Date.now() })
    return items
  })()
  inflightCollections = task
  try {
    return await task
  } finally {
    inflightCollections = null
  }
}

export async function fetchCollection(slug: string): Promise<WikiCollectionDetail | null> {
  const cacheName = `col-${slug}.json`
  const cached = readCache<WikiCollectionDetail>(cacheName, COLL_TTL)
  if (cached) return cached
  const ongoing = inflightCollection.get(slug)
  if (ongoing != null) return ongoing

  const task = (async () => {
    const html = await getHtml(`/zh/features/${slug}`)
    if (html == null) return null
    const body = bodyOf(html)

    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body)
    if (!h1) return null

    // 先收集每个作品链接的起始位置，按相邻边界切片，避免短条目串到下一部
    const hits: { rj: string; index: number }[] = []
    const seen = new Set<string>()
    const linkRe = /<a[^>]+href="\/zh\/works\/(RJ[0-9A-Z]+)"/g
    let m: RegExpExecArray | null
    while ((m = linkRe.exec(body))) {
      const rj = m[1].toUpperCase()
      if (seen.has(rj)) continue
      seen.add(rj)
      hits.push({ rj, index: m.index })
    }

    const picks: WikiPick[] = []
    for (let i = 0; i < hits.length; i++) {
      const start = hits[i].index
      const nextStart = i + 1 < hits.length ? hits[i + 1].index : start + 3500
      const end = Math.min(nextStart, start + 3500)
      const after = body.slice(start, end)
      const why = /为何推荐<\/h4>\s*<div[^>]*>([\s\S]*?)<\/div>/.exec(after)
      const h3s: string[] = []
      const h3Re = /<h3[^>]*>([\s\S]*?)<\/h3>/g
      let h3m: RegExpExecArray | null
      while ((h3m = h3Re.exec(after))) {
        const t = decode(h3m[1]).replace(/^#\d+\.\s*/, "")
        if (t.length > 0) h3s.push(t)
      }
      const title = h3s.find((t) => !t.startsWith("Best for")) ?? ""
      picks.push({ rj: hits[i].rj, title, why: why ? decode(why[1]).replace(/^["“]+/, "").replace(/["”]+$/, "").trim() : "" })
    }

    const detail: WikiCollectionDetail = {
      slug,
      title: decode(h1[1]),
      intro: "",
      picks,
      saved: Date.now(),
    }
    writeCache(cacheName, detail)
    return detail
  })()
  inflightCollection.set(slug, task)
  try {
    return await task
  } finally {
    inflightCollection.delete(slug)
  }
}
