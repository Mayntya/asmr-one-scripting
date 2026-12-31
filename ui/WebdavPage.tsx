import {
  HStack,
  Image,
  NavigationStack,
  ProgressView,
  Rectangle,
  ScrollView,
  SecureField,
  Spacer,
  Text,
  TextField,
  VStack,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { shape, usePalette } from "../lib/theme"
import {
  davAutoEnabled,
  davLastSync,
  davSyncing,
  loadDavConfig,
  onDavChange,
  saveDavConfig,
  setDavAuto,
  syncWebdav,
  testDavConnection,
} from "../lib/webdav"
import type { DavConfig, DavSyncInfo } from "../lib/webdav"
import { GroupLabel, ListCard, ListRow, PageHeader, SettingsColumn, ringStroke } from "./parts"

function Field({ icon, children, last }: { icon: string; children: any; last?: boolean }) {
  const T = usePalette()
  return (
    <VStack spacing={0} frame={{ maxWidth: Infinity }}>
      <HStack spacing={10} padding={{ horizontal: 14, vertical: 10 }} frame={{ maxWidth: Infinity }} alignment="center">
        <Image systemName={icon} font="footnote" foregroundStyle={T.faint} frame={{ width: 20 }} />
        {children}
      </HStack>
      {last === true ? null : (
        <Rectangle fill={T.border} frame={{ maxWidth: "infinity", height: 0.5 }} padding={{ leading: 44 }} />
      )}
    </VStack>
  )
}

function fmtWhen(at: number): string {
  const d = new Date(at)
  const p = (n: number) => (n < 10 ? "0" + n : String(n))
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export function WebdavPage({ padTop = 8 }: { padTop?: number } = {}) {
  const T = usePalette()
  const init = loadDavConfig()
  const [url, setUrl] = useState(init?.url ?? "")
  const [user, setUser] = useState(init?.user ?? "")
  const [pass, setPass] = useState(init?.pass ?? "")
  const [dir, setDir] = useState(init?.dir ?? "asmr-one")
  const [auto, setAuto] = useState(davAutoEnabled())
  const [busy, setBusy] = useState<false | "test" | "sync">(false)
  const [syncing, setSyncing] = useState(davSyncing())
  const [last, setLast] = useState<DavSyncInfo | null>(davLastSync())
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(
    () =>
      onDavChange(() => {
        setSyncing(davSyncing())
        setLast(davLastSync())
      }),
    []
  )

  const collect = (): DavConfig | null => {
    const u = url.trim()
    if (!/^https?:\/\//i.test(u)) {
      setMsg({ ok: false, text: "服务器地址要以 http:// 或 https:// 开头" })
      return null
    }
    return { url: u, user, pass, dir: dir.trim() || "asmr-one" }
  }

  const save = (): DavConfig | null => {
    const c = collect()
    if (c != null) saveDavConfig(c)
    return c
  }

  const doTest = async () => {
    const c = save()
    if (c == null) return
    setBusy("test")
    setMsg(null)
    try {
      const text = await testDavConnection(c)
      setMsg({ ok: true, text: text + " · 配置已保存" })
    } catch (e: any) {
      setMsg({ ok: false, text: String(e?.message ?? e) })
    } finally {
      setBusy(false)
    }
  }

  const doSync = async () => {
    const c = save()
    if (c == null) return
    setBusy("sync")
    setMsg(null)
    try {
      const r = await syncWebdav()
      setMsg({ ok: true, text: r.message })
    } catch (e: any) {
      setMsg({ ok: false, text: "同步失败：" + String(e?.message ?? e) })
    } finally {
      setBusy(false)
    }
  }

  const configured = loadDavConfig() != null
  const lastText =
    last == null
      ? "还没同步过"
      : `${fmtWhen(last.at)} · ${last.ok ? last.message : "失败：" + last.message}`

  return (
    <ZStack frame={{ maxWidth: Infinity, maxHeight: Infinity }}>
      <ScrollView navigationBarVisibility="hidden" background={<Rectangle fill={T.bg} ignoresSafeArea />}>
        <SettingsColumn padTop={padTop} padBottom={60}>
          <PageHeader title="WebDAV 同步" back />

          <VStack
            alignment="leading"
            spacing={8}
            padding={16}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
            background={T.card}
            overlay={ringStroke(18, T.border, 0.75)}
            clipShape={shape(18)}
          >
            <HStack spacing={12} alignment="center" frame={{ maxWidth: Infinity }}>
              <ZStack frame={{ width: 40, height: 40 }} background="#0EA5E9" clipShape={shape(12)}>
                <Image systemName="arrow.triangle.2.circlepath" font="headline" fontWeight="semibold" foregroundStyle="#FFFFFF" />
              </ZStack>
              <VStack alignment="leading" spacing={2} frame={{ maxWidth: Infinity }}>
                <Text font="headline" fontWeight="semibold" foregroundStyle={T.text}>
                  收藏与记录同步
                </Text>
                <Text font="caption2" foregroundStyle={T.faint} lineLimit={2}>
                  {lastText}
                </Text>
              </VStack>
              <Text
                font="caption2"
                fontWeight="semibold"
                foregroundStyle={
                  syncing
                    ? T.accentText
                    : configured
                    ? T.scheme === "dark" ? "#4ADE80" : "#15803D"
                    : T.faint
                }
                padding={{ horizontal: 9, vertical: 4 }}
                background={
                  syncing
                    ? T.accentSoft
                    : configured
                    ? "rgba(34, 197, 94, 0.16)"
                    : T.rowBg
                }
                clipShape="capsule"
              >
                {syncing ? "同步中…" : configured ? "已配置" : "未配置"}
              </Text>
            </HStack>
          </VStack>

          <GroupLabel text="WebDAV 服务器" />
          <VStack
            spacing={0}
            background={T.card}
            overlay={ringStroke(18, T.border, 0.75)}
            clipShape={shape(18)}
            frame={{ maxWidth: Infinity }}
          >
            <Field icon="link">
              <TextField
                title=""
                prompt="https://dav.example.com/dav/"
                value={url}
                onChanged={(v: string) => setUrl(v)}
                frame={{ maxWidth: Infinity }}
              />
            </Field>
            <Field icon="person">
              <TextField
                title=""
                prompt="用户名"
                value={user}
                onChanged={(v: string) => setUser(v)}
                frame={{ maxWidth: Infinity }}
              />
            </Field>
            <Field icon="key">
              <SecureField title="" prompt="密码 / 应用专用密码" value={pass} onChanged={(v: string) => setPass(v)} />
            </Field>
            <Field icon="folder" last>
              <TextField
                title=""
                prompt="asmr-one"
                value={dir}
                onChanged={(v: string) => setDir(v)}
                frame={{ maxWidth: Infinity }}
              />
            </Field>
          </VStack>

          <HStack spacing={10} frame={{ maxWidth: Infinity }}>
            <HStack
              spacing={6}
              padding={{ vertical: 13 }}
              frame={{ maxWidth: Infinity }}
              background={T.card}
              overlay={ringStroke(14, T.border, 0.75)}
              clipShape={shape(14)}
              opacity={busy !== false ? 0.55 : 1}
              contentShape="rect"
              onTapGesture={() => {
                if (busy === false) doTest()
              }}
            >
              <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.text}>
                {busy === "test" ? "测试中…" : "测试连接"}
              </Text>
            </HStack>
            <HStack
              spacing={6}
              padding={{ vertical: 13 }}
              frame={{ maxWidth: Infinity }}
              background={T.accent}
              clipShape={shape(14)}
              opacity={busy !== false ? 0.55 : 1}
              contentShape="rect"
              onTapGesture={() => {
                if (busy === false) doSync()
              }}
            >
              <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.onAccent}>
                {busy === "sync" ? "同步中…" : "立即同步"}
              </Text>
            </HStack>
          </HStack>

          {busy !== false ? (
            <HStack spacing={8} alignment="center">
              <ProgressView />
              <Text font="caption" foregroundStyle={T.sub}>
                {busy === "test" ? "正在连服务器…" : "正在合并数据…"}
              </Text>
            </HStack>
          ) : null}

          {msg != null ? (
            <Text font="footnote" foregroundStyle={msg.ok ? T.sub : T.accentText} padding={{ horizontal: 4 }}>
              {msg.text}
            </Text>
          ) : null}

          <GroupLabel text="同步选项" />
          <ListCard>
            <ListRow
              icon="arrow.clockwise"
              iconBg="#0EA5E9"
              title="打开时自动同步"
              detail="打开 app 或回到前台时顺手同步一次"
              checked={auto}
              last
              onTap={() => {
                const next = !auto
                setAuto(next)
                setDavAuto(next)
              }}
            />
          </ListCard>

          <GroupLabel text="会同步什么" />
          <ListCard>
            <ListRow icon="heart" iconBg="#F43F5E" title="收藏" detail="作品收藏，关注的标签 / CV / 社团" />
            <ListRow icon="clock" iconBg="#8B5CF6" title="播放记录" detail="最近播放、收听统计、续播位置" />
            <ListRow
              icon="paintbrush.pointed"
              iconBg="#14B8A6"
              title="个性化设置"
              detail="明暗模式、主题色调、播放速度、循环方式、音质、侧栏与最近主题"
              last
            />
          </ListCard>

          <ListCard>
            <ListRow
              icon="trash"
              iconBg="#EF4444"
              title="清除 WebDAV 配置"
              detail="只删本机存的地址和密码，云端文件不动"
              danger
              last
              onTap={() => {
                saveDavConfig(null)
                setUrl("")
                setUser("")
                setPass("")
                setDir("asmr-one")
                setMsg({ ok: true, text: "配置已清除" })
              }}
            />
          </ListCard>

          <Text
            font="caption2"
            foregroundStyle={T.faint}
            padding={{ horizontal: 6, top: 6 }}
            frame={{ maxWidth: Infinity, alignment: "leading" }}
          >
            多端按「谁的时间新听谁的」合并；删掉的条目会记 90 天墓碑，不会一同步又冒回来。收听时长取较大值（同一段在两端听没法相加）。密码只存在本机 Scripting 存储里，不会写进云端文件。
          </Text>
        </SettingsColumn>
      </ScrollView>
    </ZStack>
  )
}

/** 同步完可能切主题色，跟外观设置一样必须独立 sheet，不然会把导航栈顶回根页。 */
export function WebdavSheet() {
  return (
    <NavigationStack>
      <WebdavPage padTop={12} />
    </NavigationStack>
  )
}
