// ─── Can anyone win this map? ───────────────────────────────────────────────
// A map with no `settings.mapWinConditions` entry (not even Classic) and no quest that calls GameVictory has no way to end in a win. Whether Classic alone is
// enough on a one-player map is not known (untested in the game), so a Classic entry counts as a win condition here.

import { readWinConditionData } from '@/lib/map-write'
import type { ScenarioFile } from '@/types/scenario'

export function mapHasWinCondition(block2Chunk: Uint8Array, scenario: ScenarioFile | null | undefined): boolean {
  if (readWinConditionData(block2Chunk).entries.length > 0) return true
  // GameVictory is an action type, so it appears under "GameVictory" in whichever quest or interruption runs it.
  return scenario ? JSON.stringify(scenario).includes('"GameVictory"') : false
}
