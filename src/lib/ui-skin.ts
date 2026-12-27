// ─── Game skin sprites ────────────────────────────────────────────────────────
// The sidecar's `export-ui` mode extracts the game's own UI sprites into AppLocalData/ui-skin/ (never shipped with
// the app, same as the thumbnails). The manifest carries each sprite's size and its 9-slice border in image pixels,
// already in CSS `border-image-slice` order (top right bottom left).

import { isTauri } from '@/lib/native-fs'

export interface SkinSprite {
  w: number
  h: number
  /** top, right, bottom, left, in the PNG's own pixels. */
  border: [number, number, number, number]
}

interface SkinManifest {
  version: number
  /** Size + mtime of the game's resources.assets when the sprites were exported. */
  build: string
  sprites: Record<string, SkinSprite>
}

/** A sprite of the game's hero window (keys start with `hero_`), ready to use as an <img> src. */
export interface HeroSprite extends SkinSprite {
  url: string
}

export interface SkinExtractResult {
  saved: number
  missing: string[]
}

export interface SkinProgress {
  done: number
  total: number
  current: string
}

/** Fired on `window` after a successful extraction, so an active skin re-reads the new sprites. */
export const UI_SKIN_EXTRACTED_EVENT = 'oe:ui-skin-extracted'

/** The hero window's sprites share the skin's folder and manifest but are not CSS variables (see skinCssVars). */
const HERO_PREFIX = 'hero_'

/** Bumped when the sprite set changes, so an older extraction counts as "not extracted" and the user is asked to extract again. */
const SKIN_VERSION = 4

let skinDir: string | null = null
let manifest: SkinManifest | null = null

async function resolveSkinDir(): Promise<string> {
  if (skinDir) return skinDir
  const { appLocalDataDir } = await import('@tauri-apps/api/path')
  // Forward slashes with a trailing separator, like the thumbnail directory.
  skinDir = `${(await appLocalDataDir()).replace(/\\/g, '/').replace(/\/?$/, '/')}ui-skin/`
  return skinDir
}

/** Reads the manifest of an earlier extraction. Resolves false on the web build or when nothing was extracted yet. */
export async function loadUiSkin(): Promise<boolean> {
  if (!isTauri()) return false
  try {
    const { readTextFile } = await import('@tauri-apps/plugin-fs')
    const parsed = JSON.parse(await readTextFile(`${await resolveSkinDir()}manifest.json`)) as SkinManifest
    manifest = parsed.version === SKIN_VERSION ? parsed : null
    return manifest !== null
  } catch {
    manifest = null
    return false
  }
}

export function isUiSkinAvailable(): boolean {
  return manifest !== null
}

/** The game build the sprites were exported from, to tell whether a re-extract is due. */
export function uiSkinBuild(): string | null {
  return manifest?.build ?? null
}

/**
 * True when an earlier extraction exists but predates the hero window's newer sprites (mana, movement, specialization
 * icons, the inline text icons). Never-extracted installs are not nagged: the Game skin is optional, and the hero Game view offers its own button.
 */
export async function uiSkinOutdated(): Promise<boolean> {
  if (!(await loadUiSkin())) return false
  return !manifest?.sprites[`${HERO_PREFIX}mana`] || !manifest.sprites[`${HERO_PREFIX}texticon_atk`]
}

/** Extracts the sprites from the game folder, then loads the manifest. Throws the sidecar's message on failure. */
export async function extractUiSkin(
  gameDir: string,
  onProgress?: (p: SkinProgress) => void,
): Promise<SkinExtractResult> {
  const [{ invoke }, { listen }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/api/event'),
  ])
  const unlisten = await listen<SkinProgress>('ui-skin-progress', (e) => onProgress?.(e.payload))
  try {
    const result = await invoke<SkinExtractResult>('export_ui_skin', {
      gameDir,
      outputDir: (await resolveSkinDir()).replace(/\/$/, ''),
    })
    await loadUiSkin()
    window.dispatchEvent(new Event(UI_SKIN_EXTRACTED_EVENT))
    return result
  } finally {
    unlisten()
  }
}

/**
 * The hero window sprites by key, or null when no extraction has them yet (an extraction made before the hero window
 * was added has the Game skin sprites but not these, so the user is asked to extract again).
 */
export async function heroSprites(): Promise<Record<string, HeroSprite> | null> {
  if (!manifest || !manifest.sprites[`${HERO_PREFIX}back`]) return null
  const { convertFileSrc } = await import('@tauri-apps/api/core')
  const dir = await resolveSkinDir()
  const out: Record<string, HeroSprite> = {}
  for (const [key, s] of Object.entries(manifest.sprites)) {
    if (key.startsWith(HERO_PREFIX)) out[key] = { ...s, url: convertFileSrc(`${dir}${key}.png`) }
  }
  return out
}

/**
 * CSS custom properties for every extracted sprite: `--skin-<key>` is the `url(...)`, `--skin-<key>-slice` the
 * `border-image-slice` value (unitless pixels). Keys use dashes (`dropdown_frame` -> `--skin-dropdown-frame`).
 * Null when no skin is available.
 */
export async function skinCssVars(): Promise<Record<string, string> | null> {
  if (!manifest) return null
  const { convertFileSrc } = await import('@tauri-apps/api/core')
  const dir = await resolveSkinDir()
  const vars: Record<string, string> = {}
  for (const [key, s] of Object.entries(manifest.sprites)) {
    if (key.startsWith(HERO_PREFIX)) continue
    const name = `--skin-${key.replace(/_/g, '-')}`
    vars[name] = `url("${convertFileSrc(`${dir}${key}.png`)}")`
    vars[`${name}-slice`] = s.border.join(' ')
  }
  return vars
}
