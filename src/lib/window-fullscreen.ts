// The TSE window's own fullscreen (the desktop app only; a no-op in the browser build).

import { isTauri } from '@/lib/native-fs'

export async function setWindowFullscreen(on: boolean): Promise<void> {
  if (!isTauri()) return
  const { getCurrentWindow } = await import('@tauri-apps/api/window')
  await getCurrentWindow().setFullscreen(on)
}
