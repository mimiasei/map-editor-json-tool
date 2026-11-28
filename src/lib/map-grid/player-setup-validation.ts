// ─── Player start validity ──────────────────────────────────────────────────
// A map can only be played with at least two players, and each player is a slot in Block 1 `spawns` that a city-spawner or hero-spawner
// claims (CLAUDE.md: "city-spawner/hero-spawner claim a player slot"). Nothing checked that: a map with one start, or none, passed Validate
// (findIsolatedPlayerStarts is deliberately a no-op below two starts, and the RMG always makes two or more). Two spawners of the same
// player (a city and a hero) are one player.

import i18n from '@/lib/i18n'
import type { MapContext } from '@/types/map-context'
import { PLAYER_START_SIDS } from './reachability-validation'

export type PlayerSetupProblem =
  | { kind: 'tooFewPlayers'; playerCount: number }
  | { kind: 'startWithoutSlot'; sid: string; id: number; x: number; z: number; node: number }

export const MIN_PLAYERS = 2

export function findPlayerSetupProblems(context: Pick<MapContext, 'placedObjects'>): PlayerSetupProblem[] {
  const problems: PlayerSetupProblem[] = []
  const owners = new Set<number>()
  for (const p of context.placedObjects) {
    if (p.type !== 0 || !PLAYER_START_SIDS.has(p.sid)) continue
    if (p.spawnerInfo) owners.add(p.spawnerInfo.owner)
    else problems.push({ kind: 'startWithoutSlot', sid: p.sid, id: p.id, x: p.x, z: p.z, node: p.node })
  }
  if (owners.size < MIN_PLAYERS) problems.unshift({ kind: 'tooFewPlayers', playerCount: owners.size })
  return problems
}

export function describePlayerSetupProblem(problem: PlayerSetupProblem): string {
  if (problem.kind === 'tooFewPlayers') return i18n.t('validate.map.tooFewPlayers', { count: problem.playerCount, min: MIN_PLAYERS })
  const where = i18n.t('validate.map.where', { sid: problem.sid, id: problem.id, x: problem.x, z: problem.z })
  return i18n.t('validate.map.startWithoutSlot', { where })
}
