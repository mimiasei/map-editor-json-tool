import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { NORDIC_MIST_COLORS, PRESET_THEMES } from '@/lib/theme-presets'

// ─── Default factory values ────────────────────────────────────────────────

// Nordic Mist. The theme keeps the id `default-light` so saved settings and "revert to defaults" keep working.
export const DEFAULT_LIGHT_COLORS: ThemeColors = NORDIC_MIST_COLORS

// The previous default's frame colour; only used to tell an untouched stored default from one the user edited.
const PREVIOUS_DEFAULT_APP_BACKGROUND = '#7c919d'

export const DEFAULT_FONT_SIZE = 14

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ThemeColors {
  appBackground: string
  background: string
  columnLeft: string
  columnCenter: string
  columnRight: string
  popover: string
  primary: string
  secondary: string
}

export interface ThemeSettings {
  id: string
  name: string
  /** Set on built-in presets for grouping in the theme picker; absent on custom themes. */
  category?: string
  colors: ThemeColors
  fontSize: number
  use3dButtons: boolean
}

interface ThemeSettingsState {
  themes: ThemeSettings[]
  activeThemeId: string
  /** The optional Game skin (desktop only, needs the extracted sprites). Global, not per theme: it brings its own palette. */
  gameSkin: boolean

  setActiveTheme(id: string): void
  setGameSkin(on: boolean): void
  updateTheme(id: string, patch: Partial<ThemeColors> & { fontSize?: number; name?: string; use3dButtons?: boolean }): void
  createTheme(name: string): ThemeSettings
  deleteTheme(id: string): void
  revertDefault(): void
}

// ─── Helper ────────────────────────────────────────────────────────────────

function makeDefaultTheme(): ThemeSettings {
  return {
    id: 'default-light',
    name: 'Nordic Mist',
    colors: { ...DEFAULT_LIGHT_COLORS },
    fontSize: DEFAULT_FONT_SIZE,
    use3dButtons: true,
  }
}

// ─── Store ─────────────────────────────────────────────────────────────────

export const useThemeSettingsStore = create<ThemeSettingsState>()(
  persist(
    (set, get) => ({
      themes: [makeDefaultTheme(), ...PRESET_THEMES],
      activeThemeId: 'default-light',
      gameSkin: false,

      setGameSkin(on) {
        set({ gameSkin: on })
      },

      setActiveTheme(id) {
        if (get().themes.find((t) => t.id === id)) {
          set({ activeThemeId: id })
        }
      },

      updateTheme(id, patch) {
        set((s) => ({
          themes: s.themes.map((t) => {
            if (t.id !== id) return t
            const { fontSize, name, use3dButtons, ...colorPatch } = patch
            return {
              ...t,
              ...(name !== undefined ? { name } : {}),
              ...(fontSize !== undefined ? { fontSize } : {}),
              ...(use3dButtons !== undefined ? { use3dButtons } : {}),
              colors: { ...t.colors, ...colorPatch },
            }
          }),
        }))
      },

      createTheme(name) {
        const source = get().themes.find((t) => t.id === get().activeThemeId) ?? get().themes[0]
        const newTheme: ThemeSettings = {
          id: `custom-${Date.now()}`,
          name,
          colors: { ...source.colors },
          fontSize: source.fontSize,
          use3dButtons: source.use3dButtons,
        }
        set((s) => ({ themes: [...s.themes, newTheme], activeThemeId: newTheme.id }))
        return newTheme
      },

      deleteTheme(id) {
        if (id === 'default-light') return
        set((s) => {
          const themes = s.themes.filter((t) => t.id !== id)
          const activeThemeId = s.activeThemeId === id ? 'default-light' : s.activeThemeId
          return { themes, activeThemeId }
        })
      },

      revertDefault() {
        set((s) => ({
          themes: s.themes.map((t) =>
            t.id === 'default-light' ? makeDefaultTheme() : t,
          ),
        }))
      },
    }),
    {
      name: 'oe-theme-settings',
      version: 5,
      // Syncs the saved theme list with PRESET_THEMES whenever the stored version is
      // stale: built-in presets (id "preset-…") that no longer exist are dropped,
      // missing ones are added, and the active theme falls back to the default if it
      // was dropped. Custom themes are kept. The default theme becomes Nordic Mist
      // unless the user edited its colours. Runs once per browser
      // profile per version, so deleting a preset afterwards is permanent. Bump
      // `version` and the `version <` check below whenever PRESET_THEMES changes.
      migrate: (persisted, version) => {
        const state = persisted as ThemeSettingsState
        if (version < 5) {
          const current = new Set(PRESET_THEMES.map((t) => t.id))
          // drop old presets that no longer exist, keep default + custom themes
          state.themes = state.themes.filter((t) => !t.id.startsWith('preset-') || current.has(t.id))
          // an untouched old default becomes Nordic Mist; an edited one keeps the user's colours
          state.themes = state.themes.map((t) =>
            t.id === 'default-light' && t.colors.appBackground.toLowerCase() === PREVIOUS_DEFAULT_APP_BACKGROUND ? makeDefaultTheme() : t,
          )
          // then append the missing ones as before
          if (!state.themes.some((t) => t.id === state.activeThemeId)) state.activeThemeId = 'default-light'
          const existingIds = new Set(state.themes.map((t) => t.id))
          const missingPresets = PRESET_THEMES.filter((t) => !existingIds.has(t.id))
          state.themes = [...state.themes, ...missingPresets]
        }
        return state
      },
    },
  ),
)
