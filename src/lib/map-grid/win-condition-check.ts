// ─── Can anyone win this map? ───────────────────────────────────────────────
// With two or more players any win condition entry counts. With one player none of them works: Classic, Capital Hold, Guardian's Demise, Final Battle and Tournament
// name an opponent, and in the game Hero Lighting (the arena duel) never fires, and City Hold counts its days down past zero (-4 seen) without ever winning (all tested in the
// game with one player, 2026-12-30; both worked once a second player existed). So only a quest that calls GameVictory counts on a one-player map (documented in the
// official guide, untested in the game). What Classic does with no enemy is untested; it is treated as not winnable.

import { readWinConditionData } from '@/lib/map-write'
import type { ScenarioFile } from '@/types/scenario'

/** Distinct player slots in Block 1 `spawns.spawns[]`. */
export function countPlayerSlots(block1Chunk: Uint8Array): number {
  const block1 = JSON.parse(new TextDecoder('utf-8').decode(block1Chunk)) as { spawns?: { spawns?: { owner?: unknown }[] } }
  return new Set((block1.spawns?.spawns ?? []).map((s) => s.owner).filter((o): o is number => typeof o === 'number')).size
}

export function mapHasWinCondition(block1Chunk: Uint8Array, block2Chunk: Uint8Array, scenario: ScenarioFile | null | undefined): boolean {
  // GameVictory is an action type, so it appears under "GameVictory" in whichever quest or interruption runs it.
  if (scenario && JSON.stringify(scenario).includes('"GameVictory"')) return true
  return countPlayerSlots(block1Chunk) >= 2 && readWinConditionData(block2Chunk).entries.length > 0
}
