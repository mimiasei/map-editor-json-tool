// ─── Native file system abstraction ─────────────────────────────────────────
// Provides a unified API for file I/O that works in both the browser (GitHub
// Pages) and inside the Tauri desktop wrapper. Import only from this module —
// never import @tauri-apps/plugin-* directly in UI components.

import { logInfo, logWarn } from '@/lib/logger'
import i18n from '@/lib/i18n'

/** True when running inside the Tauri desktop wrapper. */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

// ─── Open ─────────────────────────────────────────────────────────────────────

/**
 * Open a JSON file. Shows a native dialog in Tauri, or an invisible <input>
 * element in the browser. Returns null if the user cancels.
 */
export async function openFile(): Promise<{
  name: string
  path: string
  content: string
} | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const { readTextFile } = await import('@tauri-apps/plugin-fs')
    const selected = await open({
      multiple: false,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (!selected || typeof selected !== 'string') return null
    const content = await readTextFile(selected)
    const name = selected.replace(/\\/g, '/').split('/').pop() ?? selected
    logInfo(`Opened: ${name}`)
    return { name, path: selected, content }
  }

  // Browser: hidden <input type="file">
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.json'
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) { resolve(null); return }
      const reader = new FileReader()
      reader.onload = (e) => {
        resolve({ name: file.name, path: '', content: e.target?.result as string })
      }
      reader.readAsText(file)
    }
    input.click()
  })
}

// ─── Save to path (Ctrl+S) ────────────────────────────────────────────────────

/**
 * Write content directly to an already-known file path.
 * Tauri only — call this for Ctrl+S when a file is already open.
 */
export async function saveToPath(path: string, content: string): Promise<void> {
  const { writeTextFile } = await import('@tauri-apps/plugin-fs')
  await writeTextFile(path, content)
  logInfo(`Saved: ${path}`)
}

// ─── Save As ──────────────────────────────────────────────────────────────────

/**
 * Save As: shows a native save dialog (Tauri) or triggers a browser download.
 * Returns the saved file path in Tauri, null in browser or on cancel.
 * `filter`/`mimeType` default to JSON for existing callers (scenario export) —
 * pass a different pair (e.g. `{ name: 'Text', extensions: ['txt'] }`,
 * `'text/plain'`) for a non-JSON report.
 */
export async function saveFile(
  content: string,
  suggestedName = 'scenario.json',
  filter: { name: string; extensions: string[] } = { name: 'JSON', extensions: ['json'] },
  mimeType = 'application/json',
): Promise<string | null> {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog')
    const { writeTextFile } = await import('@tauri-apps/plugin-fs')
    const path = await save({
      filters: [filter],
      defaultPath: suggestedName,
    })
    if (!path) return null
    await writeTextFile(path, content)
    logInfo(`Saved as: ${path}`)
    return path
  }

  // Browser: trigger download
  const blob = new Blob([content], { type: mimeType })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = suggestedName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return null
}

// ─── Native confirm dialog ────────────────────────────────────────────────────

/**
 * Show a yes/no confirmation dialog. Uses Tauri's native dialog in desktop
 * mode (avoids `window.confirm` which Tauri blocks), falls back to
 * `window.confirm` in browser.
 */
export async function confirmDialog(message: string, title?: string): Promise<boolean> {
  if (isTauri()) {
    const { confirm } = await import('@tauri-apps/plugin-dialog')
    return confirm(message, { title, kind: 'warning' })
  }
  return window.confirm(title ? `${title}\n\n${message}` : message)
}

// ─── Open .map file (binary) ──────────────────────────────────────────────────

/** Desktop "Open": one dialog for a .map or a scenario .json. Returns the chosen path, or null when cancelled. */
export async function pickMapOrScriptPath(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog')
  const selected = await open({
    multiple: false,
    filters: [
      { name: i18n.t('shared.fileFilters.mapOrScript'), extensions: ['map', 'json'] },
      { name: i18n.t('shared.fileFilters.map'), extensions: ['map'] },
      { name: 'JSON', extensions: ['json'] },
    ],
  })
  return typeof selected === 'string' ? selected : null
}

/**
 * Open a .map file. Shows a native dialog in Tauri, or an invisible <input>
 * in the browser. Returns null if the user cancels.
 */
export async function openMapFile(): Promise<{
  name: string
  path: string
  buffer: ArrayBuffer
} | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const { readFile } = await import('@tauri-apps/plugin-fs')
    const selected = await open({
      multiple: false,
      filters: [{ name: i18n.t('shared.fileFilters.map'), extensions: ['map'] }],
    })
    if (!selected || typeof selected !== 'string') return null
    const bytes = await readFile(selected)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const name = selected.replace(/\\/g, '/').split('/').pop() ?? selected
    logInfo(`Opened map: ${name}`)
    return { name, path: selected, buffer }
  }

  // Browser: hidden <input type="file">
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.map'
    input.addEventListener('cancel', () => {
      console.log('[native-fs] openMapFile: file picker cancelled')
      resolve(null)
    }, { once: true })
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) {
        console.log('[native-fs] openMapFile: no file selected')
        resolve(null)
        return
      }
      console.log('[native-fs] openMapFile: reading file', file.name, 'size=', file.size)
      const reader = new FileReader()
      reader.onload = (e) => {
        console.log('[native-fs] openMapFile: FileReader loaded, byteLength=', (e.target?.result as ArrayBuffer)?.byteLength)
        resolve({ name: file.name, path: '', buffer: e.target?.result as ArrayBuffer })
      }
      reader.onerror = (e) => {
        console.error('[native-fs] openMapFile: FileReader error', e)
        resolve(null)
      }
      reader.readAsArrayBuffer(file)
    }
    input.click()
  })
}

// ─── Open .h3m file (binary) ───────────────────────────────────────────────────

/**
 * Open a Heroes of Might and Magic 3 .h3m file. Shows a native dialog in
 * Tauri, or an invisible <input> in the browser. Returns null if the user
 * cancels. The importer feature that consumes this is Tauri-only anyway (it
 * needs real filesystem read access to the bundled blank-map template), but
 * the picker itself follows the same dual-mode shape as openMapFile() for
 * consistency.
 */
export async function openH3mFile(): Promise<{
  name: string
  path: string
  buffer: ArrayBuffer
} | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const { readFile } = await import('@tauri-apps/plugin-fs')
    // Dynamic imports: game-dir.ts imports isTauri from this file.
    const { getH3Dir, h3MapsPath } = await import('@/lib/game-dir')
    const { useInstallPathsStore } = await import('@/store/useInstallPathsStore')
    const h3Dir = await getH3Dir()
    const selected = await open({
      multiple: false,
      defaultPath: useInstallPathsStore.getState().h3LastImportDir ?? (h3Dir ? h3MapsPath(h3Dir) : undefined),
      filters: [{ name: i18n.t('shared.fileFilters.h3Map'), extensions: ['h3m'] }],
    })
    if (!selected || typeof selected !== 'string') return null
    useInstallPathsStore.getState().setPath('h3LastImportDir', selected.replace(/[\\/][^\\/]*$/, ''))
    const bytes = await readFile(selected)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const name = selected.replace(/\\/g, '/').split('/').pop() ?? selected
    logInfo(`Opened H3 map: ${name}`)
    return { name, path: selected, buffer }
  }

  // Browser: hidden <input type="file">
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.h3m'
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) { resolve(null); return }
      const reader = new FileReader()
      reader.onload = (e) => {
        resolve({ name: file.name, path: '', buffer: e.target?.result as ArrayBuffer })
      }
      reader.onerror = () => resolve(null)
      reader.readAsArrayBuffer(file)
    }
    input.click()
  })
}

// ─── Open an image file (binary) ───────────────────────────────────────────────

/**
 * Open an image file for use as the Map Grid's background reference layer.
 * Shows a native dialog in Tauri, or an invisible <input> in the browser.
 * Returns null if the user cancels. Same dual-mode shape as openMapFile().
 */
export async function openImageFile(): Promise<{
  name: string
  path: string
  buffer: ArrayBuffer
} | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const { readFile } = await import('@tauri-apps/plugin-fs')
    const selected = await open({
      multiple: false,
      filters: [{ name: i18n.t('shared.fileFilters.image'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    })
    if (!selected || typeof selected !== 'string') return null
    const bytes = await readFile(selected)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    const name = selected.replace(/\\/g, '/').split('/').pop() ?? selected
    logInfo(`Opened image: ${name}`)
    return { name, path: selected, buffer }
  }

  // Browser: hidden <input type="file">
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) { resolve(null); return }
      const reader = new FileReader()
      reader.onload = (e) => {
        resolve({ name: file.name, path: '', buffer: e.target?.result as ArrayBuffer })
      }
      reader.onerror = () => resolve(null)
      reader.readAsArrayBuffer(file)
    }
    input.click()
  })
}

// ─── Read a binary file by path (Tauri only) ──────────────────────────────────

/**
 * Read a file as an ArrayBuffer from an absolute path.
 * Returns null in browser or if the file doesn't exist.
 */
export async function readBinaryFile(path: string): Promise<ArrayBuffer | null> {
  if (!isTauri()) return null
  try {
    const { readFile } = await import('@tauri-apps/plugin-fs')
    const bytes = await readFile(path)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  } catch {
    return null
  }
}

// ─── Check if a file exists (Tauri only) ──────────────────────────────────────

/**
 * Returns true if the given path exists (Tauri only, always false in browser).
 */
export async function checkFileExists(path: string): Promise<boolean> {
  if (!isTauri()) return false
  try {
    const { exists } = await import('@tauri-apps/plugin-fs')
    return await exists(path)
  } catch {
    return false
  }
}

// ─── Read a text file at an absolute path (Tauri only) ───────────────────────

/**
 * Read a UTF-8 text file from an absolute path.
 * Returns null in browser or if the read fails.
 */
export async function readTextFileAt(path: string): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const { readTextFile } = await import('@tauri-apps/plugin-fs')
    return await readTextFile(path)
  } catch {
    return null
  }
}

// ─── Open a URL outside the app ───────────────────────────────────────────────

/**
 * Hand a URL to the system browser.
 *
 * Never navigate the app's own webview to an external page: the main window has no
 * chrome, so there is no back button and the editor becomes unreachable. Anything
 * user-facing that links out must come through here.
 *
 * Falls back to window.open in the browser build.
 */
export async function openExternal(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) {
    logWarn(`Refused to open a non-http URL: ${url}`)
    return
  }
  if (!isTauri()) {
    window.open(url, '_blank', 'noopener,noreferrer')
    return
  }
  try {
    const { open } = await import('@tauri-apps/plugin-shell')
    await open(url)
    logInfo(`Opened externally: ${url}`)
  } catch (e) {
    logWarn(`Could not open ${url}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

// ─── Pick a save path without writing ─────────────────────────────────────────

/**
 * Show a native save dialog and return the chosen path WITHOUT writing anything.
 * Publishing needs this: it resolves both destinations up front, shows them for
 * confirmation, and only then writes. Returns null in browser or on cancel.
 */
export async function pickSavePath(
  suggestedPath: string,
  filter: { name: string; extensions: string[] },
  title?: string,
): Promise<string | null> {
  if (!isTauri()) return null
  const { save } = await import('@tauri-apps/plugin-dialog')
  const path = await save({ title, defaultPath: suggestedPath, filters: [filter] })
  return typeof path === 'string' ? path : null
}

// ─── Write binary data to a path (Tauri only) ────────────────────────────────

/** Write raw bytes to an absolute path. Tauri only. Creates the parent
 *  directory first (recursive, no-op if it already exists) — the headless
 *  CLI path (issue #258) writes into the game's own `my_maps` folder, which
 *  doesn't exist until the game creates it on its own first native save. */
export async function writeBinaryFile(path: string, data: Uint8Array): Promise<void> {
  const { writeFile, mkdir } = await import('@tauri-apps/plugin-fs')
  const { dirname } = await import('@tauri-apps/api/path')
  await mkdir(await dirname(path), { recursive: true })
  await writeFile(path, data)
  logInfo(`Wrote: ${path}`)
}

// ─── Pick Core.zip ────────────────────────────────────────────────────────────

/**
 * Open a native file picker for Core.zip (Tauri only).
 * Returns the selected file path, or null if the user cancelled or on web.
 */
export async function pickCoreZip(): Promise<string | null> {
  if (!isTauri()) return null
  const { open } = await import('@tauri-apps/plugin-dialog')
  const path = await open({
    title: i18n.t('common.setupDialog.selectCoreZip'),
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  })
  return typeof path === 'string' ? path : null
}

// ─── Dev screenshots ──────────────────────────────────────────────────────────

/** PNG of what the app window shows now (desktop build, Windows only). */
export async function captureWindowPng(): Promise<Uint8Array> {
  const { invoke } = await import('@tauri-apps/api/core')
  return new Uint8Array(await invoke<ArrayBuffer>('capture_webview'))
}

/** Writes a PNG into the system's screenshot folder (Pictures/Screenshots, where Print Screen saves), and returns the path. */
export async function saveScreenshotPng(fileName: string, png: Uint8Array): Promise<string> {
  const { pictureDir, join } = await import('@tauri-apps/api/path')
  const { mkdir, writeFile } = await import('@tauri-apps/plugin-fs')
  const dir = await join(await pictureDir(), 'Screenshots')
  await mkdir(dir, { recursive: true })
  const path = await join(dir, fileName)
  await writeFile(path, png)
  return path
}
