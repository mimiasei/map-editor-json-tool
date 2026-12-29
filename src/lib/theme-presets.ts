import type { ThemeColors, ThemeSettings } from '@/store/useThemeSettingsStore'

// Matches DEFAULT_FONT_SIZE in useThemeSettingsStore.ts — duplicated (rather
// than imported) to avoid a runtime circular import, since that module
// imports PRESET_THEMES from here.
const PRESET_FONT_SIZE = 14

// Hand-picked, not derived. Each theme was checked against the colours light mode does not theme (text #181c25,
// white toolbar/cards, white on primary): text on every column >= 9.8:1, white on primary >= 6.2:1, primary against
// every column >= 3.9:1, columns against the frame >= 3.5:1. Muted text (--muted-foreground, not themed) was
// checked as #434f60 (hsl 215 18% 32%), not the current 215 16% 42%, which gives only ~3.4:1 on the right column.
// Columns step lighter -> darker left to right; appBackground is the frame seen between the panels.
// Light mode only: dark mode and the Game skin ignore these.

export type PresetCategory = 'Monochrome' | 'Analogous' | 'Complementary' | 'Split-complementary' | 'Triadic' | 'Warm & cool'

export const PRESET_CATEGORY_ORDER: PresetCategory[] = ['Monochrome', 'Analogous', 'Complementary', 'Split-complementary', 'Triadic', 'Warm & cool']

interface PresetSource {
  id: string
  name: string
  category: PresetCategory
  colors: ThemeColors
}

function c(
  appBackground: string, background: string,
  columnLeft: string, columnCenter: string, columnRight: string,
  popover: string, primary: string, secondary: string,
): ThemeColors {
  return { appBackground, background, columnLeft, columnCenter, columnRight, popover, primary, secondary }
}

// Nordic Mist is the default theme (id `default-light`), so it is exported separately and is not in PRESET_THEMES.
export const NORDIC_MIST_COLORS: ThemeColors = c('#637588', '#f5f7fa', '#eaf0f6', '#d6e0eb', '#c3d1df', '#ffffff', '#21538c', '#e3e8ee')

const PRESET_SOURCES: PresetSource[] = [
  { id: 'slate-ink', name: 'Slate Ink', category: 'Monochrome', colors: c('#2e3542', '#f3f4f6', '#ebecf0', '#d7dae0', '#c3c7d0', '#ffffff', '#1f4ead', '#e2e4e9') },

  { id: 'sage-study', name: 'Sage Study', category: 'Analogous', colors: c('#556d5d', '#f4f7f2', '#ebf3e8', '#d5e5d2', '#bdd6c1', '#f9fbf8', '#1b6a45', '#e2ebe0') },
  { id: 'lagoon', name: 'Lagoon', category: 'Analogous', colors: c('#386b75', '#f0f9f9', '#dff4f6', '#c6e6eb', '#acd3dd', '#f8fcfc', '#0e5a81', '#daeaec') },
  { id: 'apricot-dusk', name: 'Apricot Dusk', category: 'Analogous', colors: c('#8f6b5b', '#fcf4ee', '#fbebda', '#f5d8c2', '#ebc2ad', '#fdfaf6', '#9c311c', '#f0e4db') },
  { id: 'sea-glass', name: 'Sea Glass', category: 'Analogous', colors: c('#624e3c', '#f7f8f2', '#f1f5eb', '#d6e6dd', '#bdd6d0', '#fbfcf8', '#0c6447', '#f4e8d2') },

  { id: 'coral-shore', name: 'Coral Shore', category: 'Complementary', colors: c('#2a666f', '#f9f8f0', '#f7f2e3', '#eee1c9', '#b9dfdc', '#fcfbf7', '#a73411', '#fbe6d0') },
  { id: 'glacier-ember', name: 'Glacier Ember', category: 'Complementary', colors: c('#476885', '#f4f8fb', '#e7f1f8', '#cfe1ed', '#b8d1e0', '#fbfdfd', '#a73e11', '#f2e5d9') },
  { id: 'clay-and-sea', name: 'Clay & Sea', category: 'Complementary', colors: c('#304855', '#f9f4f1', '#f4e8e1', '#e8d4c9', '#dabfb4', '#fcf9f7', '#1c467d', '#ede3de') },
  { id: 'honeycomb', name: 'Honeycomb', category: 'Complementary', colors: c('#604e2f', '#fbf8e9', '#faf4d6', '#f2e4b5', '#e6cf99', '#fdfbf2', '#1a3889', '#ede7cf') },

  { id: 'citrus-grove', name: 'Citrus Grove', category: 'Split-complementary', colors: c('#506039', '#f9faeb', '#f3f6d5', '#dfe9b9', '#c4d79d', '#fdfdf2', '#12683a', '#e8ebd5') },
  { id: 'harbour-split', name: 'Harbour Split', category: 'Split-complementary', colors: c('#32435d', '#f4f7fa', '#e8eff8', '#cfdcec', '#b9cbdf', '#fbfcfd', '#922b1c', '#eaecd5') },
  { id: 'copper-tide', name: 'Copper Tide', category: 'Split-complementary', colors: c('#6a4d39', '#faf5f0', '#f9ede2', '#efdac7', '#e3c6b0', '#fcfaf7', '#1f3798', '#d9eded') },

  { id: 'primary-triad', name: 'Primary Triad', category: 'Triadic', colors: c('#314572', '#f3f7f2', '#e9f3e7', '#d2e6d1', '#bcd7bc', '#fcfdfc', '#9c281c', '#dfe7f1') },
  { id: 'earth-triad', name: 'Earth Triad', category: 'Triadic', colors: c('#4a5a3f', '#f7f6f3', '#f4f2eb', '#e7e3da', '#d9d4c9', '#fdfdfc', '#315a16', '#d8e7ee') },

  { id: 'three-climates', name: 'Three Climates', category: 'Warm & cool', colors: c('#3c585d', '#f7f7f2', '#f6efdf', '#d8e4d3', '#bcd1dc', '#fdfdfc', '#0f675b', '#e0ebe6') },
]

export const PRESET_THEMES: ThemeSettings[] = PRESET_SOURCES.map((source) => ({
  id: `preset-${source.id}`,
  name: source.name,
  category: source.category,
  colors: source.colors,
  fontSize: PRESET_FONT_SIZE,
  use3dButtons: true,
}))
