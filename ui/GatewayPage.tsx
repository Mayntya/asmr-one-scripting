import {
  HStack,
  Image,
  NavigationStack,
  ProgressView,
  Rectangle,
  ScrollView,
  Text,
  VStack,
  ZStack,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import {
  API_HOSTS,
  apiHostIndex,
  apiHostLabel,
  onHostChange,
  probeAllHosts,
  setApiHostIndex,
} from "../lib/api"
import type { HostProbeResult } from "../lib/api"
import { shape, usePalette } from "../lib/theme"
import { GroupLabel, ListCard, ListRow, PageHeader, SettingsColumn, ringStroke } from "./parts"

export function GatewayPage({ padTop = 8 }: { padTop?: number } = {}) {
  const T = usePalette()
  const [curIdx, setCurIdx] = useState(apiHostIndex)
  const [results, setResults] = useState<Record<number, HostProbeResult>>({})
  const [probing, setProbing] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    const unsub = onHostChange(() => {
      if (mountedRef.current) setCurIdx(apiHostIndex())
    })
    runProbe(false)
    return () => {
      mountedRef.current = false
      unsub()
    }
  }, [])

  const runProbe = async (autoPick: boolean) => {
    if (probing) return
    setProbing(true)
    setNote(null)
    try {
      const list = await probeAllHosts()
      if (!mountedRef.current) return
      const map: Record<number, HostProbeResult> = {}
      for (const r of list) map[r.index] = r
      setResults(map)
      if (autoPick) {
        const best = list.filter((r) => r.ok).sort((a, b) => a.ms - b.ms)[0] ?? null
        if (best != null) {
          setApiHostIndex(best.index)
          setCurIdx(best.index)
          setNote(`已切换至最快线路：${best.label}（${best.ms} ms）`)
        } else {
          setNote("暂时没有可用线路，请检查网络")
        }
      }
    } finally {
      if (mountedRef.current) setProbing(false)
    }
  }

  const badgeFor = (r: HostProbeResult | undefined): { text: string; fg: Color; bg: Color } | null => {
    if (r == null) return probing ? { text: "测速中", fg: T.faint, bg: T.rowBg } : null
    if (!r.ok) return { text: "不可达", fg: "#EF4444", bg: "rgba(239, 68, 68, 0.14)" }
    if (r.ms <= 350) {
      return {
        text: `${r.ms} ms`,
        fg: T.scheme === "dark" ? "#4ADE80" : "#15803D",
        bg: "rgba(34, 197, 94, 0.16)",
      }
    }
    return {
      text: `${r.ms} ms`,
      fg: T.scheme === "dark" ? "#FBBF24" : "#B45309",
      bg: "rgba(245, 158, 11, 0.16)",
    }
  }

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <ScrollView navigationBarVisibility="hidden" background={<Rectangle fill={T.bg} ignoresSafeArea />}>
        <SettingsColumn padTop={padTop} padBottom={60}>
          <PageHeader title="线路网关" back />

          <VStack
            alignment="leading"
            spacing={12}
            padding={16}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
            background={T.card}
            overlay={ringStroke(18, T.border, 0.75)}
            clipShape={shape(18)}
          >
            <HStack spacing={12} alignment="center" frame={{ maxWidth: Infinity }}>
              <ZStack frame={{ width: 40, height: 40 }} background="#10B981" clipShape={shape(12)}>
                <Image systemName="network" font="headline" fontWeight="semibold" foregroundStyle="#FFFFFF" />
              </ZStack>
              <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity }}>
                <Text font="caption" foregroundStyle={T.faint}>
                  当前线路
                </Text>
                <Text font="headline" fontWeight="bold" foregroundStyle={T.text} lineLimit={1}>
                  {apiHostLabel(curIdx)}
                </Text>
              </VStack>
              <HStack
                spacing={6}
                padding={{ horizontal: 14, vertical: 8 }}
                background={T.accent}
                clipShape="capsule"
                opacity={probing ? 0.6 : 1}
                contentShape="rect"
                onTapGesture={() => {
                  if (!probing) runProbe(true)
                }}
              >
                {probing ? <ProgressView /> : null}
                <Text font="caption" fontWeight="semibold" foregroundStyle={T.onAccent}>
                  {probing ? "测速中…" : "自动择优"}
                </Text>
              </HStack>
            </HStack>
            {note != null ? (
              <Text font="caption2" foregroundStyle={T.sub}>
                {note}
              </Text>
            ) : null}
          </VStack>

          <GroupLabel text="可用镜像" />
          <ListCard>
            {API_HOSTS.map((_, i) => {
              const badge = badgeFor(results[i])
              return (
                <ListRow
                  key={String(i)}
                  icon="globe"
                  iconBg={i === curIdx ? "#10B981" : T.cardHi}
                  iconFg={i === curIdx ? "#FFFFFF" : T.sub}
                  title={apiHostLabel(i)}
                  detail={i === 0 ? "主站网关" : `镜像网关 ${i}`}
                  badge={badge?.text}
                  badgeFg={badge?.fg}
                  badgeBg={badge?.bg}
                  checked={i === curIdx}
                  last={i === API_HOSTS.length - 1}
                  onTap={() => {
                    setApiHostIndex(i)
                    setCurIdx(i)
                    setNote(`已手动切换至 ${apiHostLabel(i)}`)
                  }}
                />
              )
            })}
          </ListCard>

          <Text
            font="caption2"
            foregroundStyle={T.faint}
            padding={{ horizontal: 6, top: 4 }}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            请求失败时会自动标记故障线路冷却 2 分钟，并发起单飞竞速切换至最快可用镜像；已缓存的封面和曲目表会同步重写域名。
          </Text>
        </SettingsColumn>
      </ScrollView>
    </ZStack>
  )
}

export function GatewaySheet() {
  return (
    <NavigationStack>
      <GatewayPage padTop={12} />
    </NavigationStack>
  )
}
