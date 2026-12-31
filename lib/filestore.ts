/**
 * 数据文件（asmr-library.json / asmr-session.json）的读写兜底。
 *
 * Mac 版 Scripting 的脚本默认没有文件权限：FileManager 抛
 * 「脚本：xxx 无权读写文件。请打开设置 → 脚本权限……允许」，我们原来的 try/catch 把它吞了，
 * 结果 Mac 上收藏 / 历史 / 断点 / 上次播放的曲目全都落不了盘。
 * 所以写文件失败时回退到 Storage（UserDefaults，不受文件权限影响）；读的时候先文件、后 Storage。
 * 等用户在「设置 → 脚本权限」里给了允许，写文件恢复，兜底键自动删掉。
 */

/** 最近一次文件访问是否被拒（给「我的」页的提示用）。 */
let denied = false

export function fileAccessDenied(): boolean {
  return denied
}

/** 拼接 Documents 目录路径，避免 documentsDirectory 缺少尾斜杠时拼错。 */
export function joinDocPath(name: string): string {
  const dir = FileManager.documentsDirectory || ""
  const clean = name.replace(/^\/+/, "")
  if (dir.length === 0) return clean
  return dir.endsWith("/") ? dir + clean : dir + "/" + clean
}

export function readDataFile(filePath: string, storageKey: string): string | null {
  // 写磁盘成功时会自动删掉 storageKey；如果它还在，说明最近一次写盘失败，它比磁盘上的旧文件更新。
  try {
    const s = Storage.get<string>(storageKey)
    if (typeof s === "string" && s.length > 0) return s
  } catch {}
  try {
    if (FileManager.existsSync(filePath)) {
      const s = FileManager.readAsStringSync(filePath)
      if (typeof s === "string" && s.length > 0) return s
    }
  } catch (e: any) {
    const msg = String(e == null ? "" : (e.message ?? e))
    if (msg.includes("无权") || msg.includes("permission") || msg.includes("Permission")) denied = true
  }
  return null
}

export function writeDataFile(filePath: string, storageKey: string, text: string): void {
  let ok = false
  try {
    FileManager.writeAsStringSync(filePath, text)
    ok = true
    denied = false
  } catch (e: any) {
    const msg = String(e == null ? "" : (e.message ?? e))
    if (msg.includes("无权") || msg.includes("permission") || msg.includes("Permission")) denied = true
  }
  try {
    if (ok) {
      if (Storage.get<string>(storageKey) != null) Storage.remove(storageKey)
    } else {
      Storage.set(storageKey, text)
    }
  } catch {}
}

export function removeDataFile(filePath: string, storageKey: string): void {
  try {
    if (FileManager.existsSync(filePath)) FileManager.removeSync(filePath)
  } catch {}
  try {
    if (Storage.get<string>(storageKey) != null) Storage.remove(storageKey)
  } catch {}
}
