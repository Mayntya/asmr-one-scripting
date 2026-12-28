import { HStack, Image, NavigationLink, Rectangle, Text, VStack, ZStack } from "scripting"
import { formatDuration, type Work } from "../lib/api"
import { glass, glassCircle, rjCode, shape, usePalette } from "../lib/theme"
import { WorkDetail } from "./WorkDetail"

const W = 168
const H = 126

/** Apple Podcasts 那种横向大封面卡。 */
export function PosterCard({ work }: { work: Work }) {
  const T = usePalette()
  return (
    <NavigationLink destination={<WorkDetail work={work} />} buttonStyle="plain">
      <VStack alignment="leading" spacing={7} frame={{ width: W }}>
        <ZStack
          frame={{ width: W, height: H }}
          alignment="bottomTrailing"
          mask={<Rectangle fill="#FFFFFF" clipShape={shape(16)} />}
        >
          <Image
            imageUrl={work.cover || work.thumb}
            resizable
            scaleToFill
            aspectRatio={{ value: 4 / 3, contentMode: "fill" }}
            frame={{ width: W, height: H }}
            placeholder={<Rectangle fill={T.rowBgHi} frame={{ width: W, height: H }} />}
          />
          {work.rate > 0 || work.duration > 0 ? (
            <HStack spacing={0} padding={{ trailing: 7, bottom: 7 }}>
              <HStack
                spacing={4}
                padding={{ horizontal: 6, vertical: 2.5 }}
                background="rgba(0,0,0,0.62)"
                clipShape="capsule"
              >
                {work.rate > 0 ? (
                  <Text font="caption2" fontWeight="semibold" foregroundStyle="#FFD166">
                    {`★ ${work.rate.toFixed(1)}`}
                  </Text>
                ) : null}
                {work.duration > 0 ? (
                  <Text font="caption2" fontWeight="medium" foregroundStyle="rgba(255,255,255,0.92)">
                    {formatDuration(work.duration)}
                  </Text>
                ) : null}
              </HStack>
            </HStack>
          ) : null}
        </ZStack>
        <Text
          font="subheadline"
          fontWeight="semibold"
          foregroundStyle={T.text}
          lineLimit={2}
          multilineTextAlignment="leading"
          frame={{ width: W, alignment: "leading" }}
        >
          {work.title}
        </Text>
        <Text
          font="caption2"
          foregroundStyle={T.faint}
          lineLimit={1}
          multilineTextAlignment="leading"
          frame={{ width: W, alignment: "leading" }}
        >
          {work.circle}
        </Text>
      </VStack>
    </NavigationLink>
  )
}
