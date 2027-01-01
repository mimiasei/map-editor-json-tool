// H3 "ground" objects (cursed ground, evil fog, clover field, holy ground, magic plains, rocklands, cracked ice, dunes, fields of glory)
// paint a patch of another terrain over the tiles under their sprite. OE has no such objects, so the patch becomes the tile's terrain:
// deathland for cursed ground and evil fog, grass for holy ground, clover field and magic plains, dirt for rocklands, snow for cracked ice,
// sand for dunes, autumn for fields of glory. Lucid pools, magic clouds, fiery fields and favorable winds are left alone.
// The tiles each sprite covers come from the def files (see the `_comment` in the table), because the masks in the map file are no use here.

import type { ParsedH3M } from './parse-h3m'
import overlayTable from './h3-terrain-overlays.json'

interface OverlayDef { terrain: number; kind: string; cells: [number, number][] }
const OVERLAYS = (overlayTable as unknown as { defs: Record<string, OverlayDef> }).defs

/** Water and the underground rock keep their terrain: an overlay never turns them into land. */
const KEEPS_TERRAIN = new Set([8, 9])

/** Rewrites the terrain of every tile an overlay object covers (later objects win) and returns how many tiles changed, by overlay kind.
 *  Runs on the parsed map before anything reads its terrain, so scenery and the beautify pass follow the new terrain too. */
export function applyH3TerrainOverlays(parsed: ParsedH3M): Record<string, number> {
  const size = parsed.shape.size
  const changed: Record<string, number> = {}
  for (const record of parsed.records) {
    const def = OVERLAYS[record.templateAnimation.toLowerCase()]
    const tiles = parsed.layers[record.layer]
    if (!def || !tiles) continue
    for (const [dx, dz] of def.cells) {
      const x = record.x + dx
      const y = record.y + dz
      if (x < 0 || y < 0 || x >= size || y >= size) continue
      const tile = tiles[y * size + x]
      if (KEEPS_TERRAIN.has(tile.terrain) || tile.terrain === def.terrain) continue
      tile.terrain = def.terrain
      changed[def.kind] = (changed[def.kind] ?? 0) + 1
    }
  }
  return changed
}
