import {
  HStack,
  Image,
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
import { authUser, loginAccount, logoutAccount, onAuthChange } from "../lib/api"
import { shape, usePalette } from "../lib/theme"
import { GroupLabel, PageHeader, SettingsColumn, ringStroke } from "./parts"

function Row({ children }: { children: any }) {
  return (
    <HStack spacing={10} padding={{ horizontal: 14, vertical: 10 }} frame={{ maxWidth: Infinity }} alignment="center">
      {children}
    </HStack>
  )
}

export function LoginPage() {
  const T = usePalette()
  const [user, setUser] = useState<string | null>(authUser())
  const [name, setName] = useState("")
  const [pw, setPw] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  useEffect(() => onAuthChange(() => setUser(authUser())), [])

  const submit = async () => {
    if (name.trim().length === 0 || pw.length === 0) {
      setErr("账号密码都填上。")
      return
    }
    setBusy(true)
    setErr(null)
    setDone(false)
    try {
      const u = await loginAccount(name.trim(), pw)
      setUser(u)
      setPw("")
      setName("")
      setDone(true)
    } catch (e: any) {
      setErr(String(e?.message ?? e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ScrollView navigationBarVisibility="hidden" background={<Rectangle fill={T.bg} ignoresSafeArea />}>
      <SettingsColumn padBottom={60}>
        <PageHeader title="账号" back />

        <HStack
          spacing={12}
          padding={16}
          background={T.card}
          overlay={ringStroke(18, T.border, 0.75)}
          clipShape={shape(18)}
          frame={{ maxWidth: Infinity }}
          alignment="center"
        >
          <ZStack
            frame={{ width: 44, height: 44 }}
            background={user != null ? "rgba(34, 197, 94, 0.16)" : T.accentSoft}
            clipShape="circle"
          >
            <Image
              systemName={user != null ? "checkmark.seal.fill" : "person.crop.circle"}
              font="title3"
              foregroundStyle={user != null ? (T.scheme === "dark" ? "#4ADE80" : "#15803D") : T.accent}
            />
          </ZStack>
          <VStack alignment="leading" spacing={3} frame={{ maxWidth: Infinity }}>
            <Text font="headline" fontWeight="semibold" foregroundStyle={T.text} lineLimit={1}>
              {user != null ? user : "未登录"}
            </Text>
            <Text font="caption2" foregroundStyle={T.faint} lineLimit={1}>
              {user != null ? "asmr.one · 已连接云端收藏" : "登录后可同步云端收藏夹与歌单"}
            </Text>
          </VStack>
          <Spacer />
          {user != null ? (
            <Text
              font="caption"
              fontWeight="semibold"
              foregroundStyle={T.sub}
              padding={{ horizontal: 12, vertical: 6 }}
              background={T.rowBgHi}
              clipShape="capsule"
              contentShape="rect"
              onTapGesture={() => {
                logoutAccount()
                setUser(null)
                setDone(false)
              }}
            >
              退出
            </Text>
          ) : null}
        </HStack>

        {user == null ? (
          <VStack spacing={12} frame={{ maxWidth: Infinity }}>
            <GroupLabel text="登录 asmr.one" />
            <VStack
              spacing={0}
              background={T.card}
              overlay={ringStroke(18, T.border, 0.75)}
              clipShape={shape(18)}
              frame={{ maxWidth: Infinity }}
            >
              <Row>
                <Image systemName="at" font="footnote" foregroundStyle={T.faint} frame={{ width: 20 }} />
                <TextField
                  title=""
                  prompt="asmr.one 用户名"
                  value={name}
                  onChanged={(v: string) => setName(v)}
                  frame={{ maxWidth: Infinity }}
                />
              </Row>
              <Rectangle fill={T.border} frame={{ maxWidth: "infinity", height: 0.5 }} padding={{ leading: 44 }} />
              <Row>
                <Image systemName="lock" font="footnote" foregroundStyle={T.faint} frame={{ width: 20 }} />
                <SecureField
                  title=""
                  prompt="密码"
                  value={pw}
                  onChanged={(v: string) => setPw(v)}
                />
              </Row>
            </VStack>

            <HStack
              spacing={6}
              padding={{ vertical: 13 }}
              frame={{ maxWidth: Infinity }}
              background={T.accent}
              clipShape={shape(14)}
              opacity={busy ? 0.6 : 1}
              contentShape="rect"
              onTapGesture={() => {
                if (!busy) submit()
              }}
            >
              <Text font="subheadline" fontWeight="semibold" foregroundStyle={T.onAccent}>
                {busy ? "登录中…" : "登录"}
              </Text>
            </HStack>
          </VStack>
        ) : null}

        {busy ? (
          <HStack spacing={8} alignment="center">
            <ProgressView />
            <Text font="caption" foregroundStyle={T.sub}>
              验证中…
            </Text>
          </HStack>
        ) : null}

        {err != null ? (
          <Text font="footnote" foregroundStyle={T.accentText} padding={{ horizontal: 4 }}>
            {err}
          </Text>
        ) : null}

        {done && user != null ? (
          <Text font="footnote" foregroundStyle={T.sub} padding={{ horizontal: 4 }}>
            {`登录成功，${user}。`}
          </Text>
        ) : null}

        <VStack spacing={4} padding={{ horizontal: 6, top: 8 }} frame={{ maxWidth: Infinity, alignment: "leading" }}>
          <Text font="caption2" foregroundStyle={T.faint}>
            token 只存在本机 Scripting 存储里，退出即删。
          </Text>
          <Text font="caption2" foregroundStyle={T.faint}>
            账号密码不落盘，只在登录那一刻发一次。
          </Text>
        </VStack>
      </SettingsColumn>
    </ScrollView>
  )
}
