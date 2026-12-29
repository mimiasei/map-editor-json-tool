// Display presets for the Map Grid settings: one pick sets every drawing setting that costs frames, named like the graphics presets of games
// (Low / Medium / High / Ultra, the same names the drawing quality already uses). High is the app's default look. Which settings each preset
// sets is a judgement from what each one draws, not a measurement: they are the heavy ones on a big map (ground texture blending, cliff
// pieces, water ripples, particles, objects kept at every zoom). Ground textures and the cached smoke and fire loops stay on in every preset.

import type { MapGridSettings } from '@/components/map-grid/MapGridSettingsDialog'

export type DisplayPresetId = 'low' | 'medium' | 'high' | 'ultra'
export const DISPLAY_PRESET_IDS: DisplayPresetId[] = ['low', 'medium', 'high', 'ultra']

export type DisplayPresetValues = Pick<MapGridSettings,
  'terrainTextureEnabled' | 'biomeEdgeFade' | 'alwaysShowObjects' | 'showCliffs' | 'showElevationShading' | 'waterSurface'
  | 'lineFeatureTextures' | 'lineFeatureShading' | 'fogParticles' | 'vfxCache' | 'drawQuality'>

const HIGH: DisplayPresetValues = {
  terrainTextureEnabled: true, biomeEdgeFade: true, alwaysShowObjects: false, showCliffs: true, showElevationShading: true, waterSurface: true,
  lineFeatureTextures: true, lineFeatureShading: true, fogParticles: true, vfxCache: true, drawQuality: 'high',
}

export const DISPLAY_PRESETS: Record<DisplayPresetId, DisplayPresetValues> = {
  // Cliff edges off needs the elevation shading on, or elevation would not show at all (the same rule the two switches keep).
  low: {
    terrainTextureEnabled: true, biomeEdgeFade: false, alwaysShowObjects: false, showCliffs: false, showElevationShading: true, waterSurface: false,
    lineFeatureTextures: false, lineFeatureShading: false, fogParticles: false, vfxCache: true, drawQuality: 'low',
  },
  medium: { ...HIGH, biomeEdgeFade: false, waterSurface: false, drawQuality: 'medium' },
  high: HIGH,
  ultra: { ...HIGH, alwaysShowObjects: true, drawQuality: 'ultra' },
}

/** The preset the settings match exactly, or null when they are a mix of the user's own. */
export function matchingDisplayPreset(settings: MapGridSettings): DisplayPresetId | null {
  return DISPLAY_PRESET_IDS.find((id) => (Object.keys(DISPLAY_PRESETS[id]) as (keyof DisplayPresetValues)[]).every((k) => settings[k] === DISPLAY_PRESETS[id][k])) ?? null
}
