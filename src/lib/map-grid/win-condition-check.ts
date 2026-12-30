// ─── Can anyone win this map? ───────────────────────────────────────────────
// With two or more players any win condition entry counts. With one player only a way that needs no opponent counts: City Hold with a marked city, or a quest
// that calls GameVictory. Classic ("defeat all enemy heroes and capture every enemy city"), Capital Hold, Guardian's Demise, Final Battle and Tournament all name
// an opponent. What the game does with Classic when there is no enemy is unknown (untested in the game); it is treated as not winnable so the warning is safe.

import { readWinConditionData } from '@/lib/map-write'
import type { ScenarioFile } from '@/types/scenario'

const CITY_HOLD = 8

/** Distinct player slots in Block 1 `spawns.spawns[]`. */
export function countPlayerSlots(block1Chunk: Uint8Array): number {
  const block1 = JSON.parse(new TextDecoder('utf-8').decode(block1Chunk)) as { spawns?: { spawns?: { owner?: unknown }[] } }
  return new Set((block1.spawns?.spawns ?? []).map((s) => s.owner).filter((o): o is number => typeof o === 'number')).size
}

export function mapHasWinCondition(block1Chunk: Uint8Array, block2Chunk: Uint8Array, scenario: ScenarioFile | null | undefined): boolean {
  // GameVictory is an action type, so it appears under "GameVictory" in whichever quest or interruption runs it.
  if (scenario && JSON.stringify(scenario).includes('"GameVictory"')) return true
  const { entries, cityHoldId } = readWinConditionData(block2Chunk)
  if (countPlayerSlots(block1Chunk) >= 2) return entries.length > 0
  return cityHoldId !== null && entries.some((e) => e.typeWinCondition === CITY_HOLD)
}
