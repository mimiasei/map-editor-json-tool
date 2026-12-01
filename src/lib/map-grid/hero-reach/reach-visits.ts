// ─── Who reaches which visit point, and when ──────────────────────────────────
import type { ReachResult } from './reach-search'
import type { VisitKind, VisitPoint } from './visit-points'

export interface VisitReach {
  point: VisitPoint
  /** Index into the players list of the one who gets there first (ties go to the lower index), -1 when nobody does. */
  player: number
  /** The day that player arrives, 0 when nobody does. */
  day: number
  /** The access tile that player arrives on. */
  node: number
  /** Another player arriving within one day of the first. */
  contested: boolean
}

interface PlayerLike { result: ReachResult }

export function computeVisitReach(points: VisitPoint[], players: PlayerLike[]): VisitReach[] {
  return points.map((point) => {
    let best = { player: -1, day: 0, spent: 0, node: -1 }
    let second = 0
    players.forEach((p, i) => {
      let day = 0
      let spent = 0
      let node = -1
      for (const n of point.accessNodes) {
        const d = p.result.day[n]
        if (d === 0) continue
        const s = p.result.spent[n]
        if (day === 0 || d < day || (d === day && s < spent)) { day = d; spent = s; node = n }
      }
      if (day === 0) return
      if (best.player < 0 || day < best.day || (day === best.day && spent < best.spent)) {
        if (best.player >= 0) second = best.day
        best = { player: i, day, spent, node }
      } else if (second === 0 || day < second) {
        second = day
      }
    })
    return { point, player: best.player, day: best.day, node: best.node, contested: best.player >= 0 && second > 0 && second - best.day <= 1 }
  })
}

export interface ReachStats {
  /** Per visit kind: how many the player reaches first within the shown days. */
  byKind: Record<VisitKind, number>
  /** Days to the nearest other player's start (0 = none reachable). */
  nearestPlayerDays: number
}
