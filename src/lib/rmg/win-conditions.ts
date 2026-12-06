// ─── Win conditions the generator can write ─────────────────────────────────
// `settings.mapWinConditions[].typeWinCondition` ints, confirmed from maps
// saved in the game's own map editor (one condition added to a Classic-only
// baseline at a time). The in-game RMG calls 3 "Capital Hold" and 4
// "Guardian's Demise" (the editor says LostStartCity / LostStartHero).

import type { WinConditionEntryOptions } from '@/lib/map-write'

export const WIN_CONDITION_IDS = ['classic', 'capital-hold', 'city-hold', 'guardians-demise', 'final-battle', 'tournament'] as const
export type WinConditionId = (typeof WIN_CONDITION_IDS)[number]

export interface WinConditionInfo {
  id: WinConditionId
  label: string
  /** One line, for the hover title. */
  description: string
  /** Full explanation, for the info icon. */
  details: string
  /** `typeWinCondition` value. */
  type: number
}

export const WIN_CONDITIONS: readonly WinConditionInfo[] = [
  { id: 'classic', label: 'Classic', type: 0, description: 'Defeat every enemy.',
    details: 'The normal rule: a player wins by eliminating every enemy player. It stays available alongside the others, so you can combine it with extra ways to win.' },
  { id: 'capital-hold', label: "Capital Hold", type: 3, description: "Capture the opponent's starting city and hold it for a set number of in-game days to win.",
    details: "Capture the opponent's starting city and hold it for a set number of in-game days to win. Set the number of days below." },
  { id: 'city-hold', label: "City Hold", type: 8, description: "Capture the marked neutral city and hold it for a set number of in-game days to win.",
    details: "Capture the marked neutral city and hold it for a set number of in-game days to win. The generator marks one neutral city near the middle of the map. With no neutral city on the map this condition is dropped (turn on random cities)." },
  { id: 'guardians-demise', label: "Guardian's Demise", type: 4, description: "Defeat or cast away the opponent's main hero to win.",
    details: "Defeat or cast away the opponent's main hero to win. The game does not tell the player which opponent or hero this is, so it appears to be picked at random. It has no settings." },
  { id: 'final-battle', label: "Final Battle", type: 5, description: "Face the opponent's hero in a final battle. The winner claims victory in the game.",
    details: "Face the opponent's hero in a final battle. The winner claims victory in the game. Set the battle date below." },
  { id: 'tournament', label: "Tournament", type: 9, description: "Face the opponent's hero in a series of battles. The winner of the set claims victory.",
    details: "Face the opponent's hero in a series of battles. The winner of the set claims victory. The number of battles is always odd (best-of-1, 3, 5, ...), added two at a time.." },
]

export interface TournamentFight { announceDay: number }

/** The adjustable values behind the win conditions above. */
export interface WinOptions {
  capitalHoldDays: number
  cityHoldDays: number
  /** Day the final battle starts (`daysDelayStart`). */
  finalBattleDay: number
  tournamentFights: TournamentFight[]
  tournamentSaveArmy: boolean
}

export const DEFAULT_WIN_OPTIONS: WinOptions = {
  capitalHoldDays: 3,
  cityHoldDays: 3,
  finalBattleDay: 21,
  tournamentFights: [{ announceDay: 7 }, { announceDay: 14 }, { announceDay: 21 }],
  tournamentSaveArmy: true,
}

/** Fights are added and removed two at a time so the count stays odd. */
export function addTournamentFights(fights: TournamentFight[]): TournamentFight[] {
  const last = fights[fights.length - 1] ?? { announceDay: 0 }
  return [...fights, { announceDay: last.announceDay + 7 }, { announceDay: last.announceDay + 14 }]
}

export function removeTournamentFights(fights: TournamentFight[]): TournamentFight[] {
  return fights.length >= 3 ? fights.slice(0, fights.length - 2) : fights
}

/** Entry fields (on top of the editor's defaults) for one extra condition. */
export function winEntryFields(id: WinConditionId, options: WinOptions): Record<string, unknown> {
  switch (id) {
    case 'capital-hold': return { countDayLostStartCity: options.capitalHoldDays }
    case 'city-hold': return { countDayCityHold: options.cityHoldDays }
    case 'final-battle': return { daysDelayStart: options.finalBattleDay }
    case 'tournament': {
      const fights = options.tournamentFights
      return {
        daysAnounceTournament: fights.map((f) => f.announceDay),
        // The game has no per-battle length; keep the templates' usual 3 days per battle.
        daysDelayStartFightTournament: fights.map(() => 3),
        countPointsTournament: Math.floor(fights.length / 2) + 1,
        isSaveArmyTournament: options.tournamentSaveArmy,
      }
    }
    default: return {}
  }
}

export function winConditionById(id: WinConditionId): WinConditionInfo {
  return WIN_CONDITIONS.find((c) => c.id === id)!
}

/** Parses a `--win` list; empty means "no change" (undefined). */
export function parseWinConditionList(raw: string | undefined): WinConditionId[] | undefined {
  const parts = raw?.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean) ?? []
  if (parts.length === 0) return undefined
  const ids = parts.map((p) => {
    const hit = WIN_CONDITION_IDS.find((id) => id === p)
    if (!hit) throw new Error(`--win must be a comma list of: ${WIN_CONDITION_IDS.join(', ')} (got "${p}")`)
    return hit
  })
  return [...new Set(ids)]
}

/** What \`applyWinConditionEntries\` (map-write.ts) needs to make a map hold exactly the conditions in \`active\`. */
export function winEntryOptions(active: WinConditionId[], options: WinOptions): WinConditionEntryOptions {
  return {
    classic: active.includes('classic'),
    extras: active.filter((id) => id !== 'classic').map((id) => ({ type: winConditionById(id).type, fields: winEntryFields(id, options) })),
    // Every condition this module knows is edited together: the Hero Lighting and Desertion entries (types 2 and 1) are not touched.
    removeTypes: WIN_CONDITIONS.filter((c) => c.id !== 'classic').map((c) => c.type),
  }
}

/** The editor's view of a map's \`mapWinConditions\` entries: which conditions are on and their settings (defaults for anything absent). */
export function readWinState(entries: Record<string, unknown>[]): { active: WinConditionId[]; options: WinOptions } {
  const entry = (id: WinConditionId) => entries.find((e) => e.typeWinCondition === winConditionById(id).type)
  const num = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
  const options: WinOptions = { ...DEFAULT_WIN_OPTIONS }
  const capital = entry('capital-hold')
  if (capital) options.capitalHoldDays = num(capital.countDayLostStartCity, options.capitalHoldDays)
  const city = entry('city-hold')
  if (city) options.cityHoldDays = num(city.countDayCityHold, options.cityHoldDays)
  const battle = entry('final-battle')
  if (battle) options.finalBattleDay = num(battle.daysDelayStart, options.finalBattleDay)
  const tournament = entry('tournament')
  if (tournament) {
    const days = Array.isArray(tournament.daysAnounceTournament) ? (tournament.daysAnounceTournament as unknown[]).filter((d): d is number => typeof d === 'number') : []
    if (days.length > 0) options.tournamentFights = days.map((announceDay) => ({ announceDay }))
    options.tournamentSaveArmy = tournament.isSaveArmyTournament !== false
  }
  return { active: WIN_CONDITION_IDS.filter((id) => entry(id) !== undefined), options }
}

/** The win conditions the AI plan offers: only the ones confirmed to work in the game (Classic and Capital Hold). */
export const PLAN_WIN_CONDITION_IDS = ['classic', 'capital-hold'] as const satisfies readonly WinConditionId[]

/** What a plan's choice means for the generator: undefined while it is just Classic, so the map keeps the rule it already has. */
export function planWinSettings(active: WinConditionId[], capitalHoldDays: number): { winConditions: WinConditionId[]; winOptions: WinOptions } | undefined {
  if (active.length === 0 || (active.length === 1 && active[0] === 'classic')) return undefined
  return { winConditions: active, winOptions: { ...DEFAULT_WIN_OPTIONS, capitalHoldDays } }
}
