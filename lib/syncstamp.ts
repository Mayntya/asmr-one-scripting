/**
 * 被 WebDAV 同步的设置项，改动的时刻（毫秒）。
 * 多端合并时同一项「谁的时间新听谁的」，没有它就没法判断。
 */
const PREFIX = "asmr.sync.stamp."

export function settingStamp(key: string): number {
  try {
    const v = Storage.get<number>(PREFIX + key)
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

export function setSettingStamp(key: string, at: number) {
  try {
    Storage.set(PREFIX + key, at)
  } catch {}
}

/** 本机改了某项设置，记一下时间。 */
export function markSetting(key: string) {
  setSettingStamp(key, Date.now())
}
