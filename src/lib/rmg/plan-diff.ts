// What a change to a plan did, as structured entries the panel words in the player's language (issue #332).
// Zones are matched by name: the ids are renumbered by position every time a plan is validated, so a zone added in the middle shifts them.

import type { ZonePlan } from './zone-plan'

export type PlanChange =
  | { kind: 'added'; name: string }
  | { kind: 'removed'; name: string }
  | { kind: 'zone'; name: string; field: 'role' | 'biomes' | 'size' | 'danger' | 'hero' | 'faction' | 'richness' | 'resources'; from: string; to: string }
  | { kind: 'part'; part: 'title' | 'mapSize' | 'goal' | 'links' | 'settings' | 'ignored' | 'heroes' | 'items' | 'story' }

const key = (name: string) => name.trim().toLowerCase()

export function diffPlans(before: ZonePlan, after: ZonePlan): PlanChange[] {
  const out: PlanChange[] = []
  const was = new Map(before.zones.map((z) => [key(z.name), z]))
  const now = new Map(after.zones.map((z) => [key(z.name), z]))
  for (const z of after.zones) {
    const old = was.get(key(z.name))
    if (!old) { out.push({ kind: 'added', name: z.name }); continue }
    const fields = ['role', 'biomes', 'size', 'danger', 'hero', 'faction', 'richness', 'resources'] as const
    for (const field of fields) {
      const a = field === 'biomes' ? old.biomes.join(', ') : String(old[field] ?? '')
      const b = field === 'biomes' ? z.biomes.join(', ') : String(z[field] ?? '')
      if (a !== b) out.push({ kind: 'zone', name: z.name, field, from: a || '–', to: b || '–' })
    }
  }
  for (const z of before.zones) if (!now.has(key(z.name))) out.push({ kind: 'removed', name: z.name })
  const nameOf = (p: ZonePlan, id: string) => key(p.zones.find((z) => z.id === id)?.name ?? id)
  const links = (p: ZonePlan) => p.links.map((l) => [nameOf(p, l.a), nameOf(p, l.b)].sort().join('|') + '|' + l.kind).sort().join(';')
  if (before.title !== after.title) out.push({ kind: 'part', part: 'title' })
  if (before.mapSize !== after.mapSize) out.push({ kind: 'part', part: 'mapSize' })
  if (before.goal.kind !== after.goal.kind || nameOf(before, before.goal.zone) !== nameOf(after, after.goal.zone)) out.push({ kind: 'part', part: 'goal' })
  if (links(before) !== links(after)) out.push({ kind: 'part', part: 'links' })
  if (JSON.stringify(before.settings ?? null) !== JSON.stringify(after.settings ?? null)) out.push({ kind: 'part', part: 'settings' })
  if (JSON.stringify(before.ignored ?? []) !== JSON.stringify(after.ignored ?? [])) out.push({ kind: 'part', part: 'ignored' })
  if (JSON.stringify(before.heroes ?? []) !== JSON.stringify(after.heroes ?? [])) out.push({ kind: 'part', part: 'heroes' })
  if (JSON.stringify(before.items ?? []) !== JSON.stringify(after.items ?? [])) out.push({ kind: 'part', part: 'items' })
  if (JSON.stringify(before.story ?? null) !== JSON.stringify(after.story ?? null)) out.push({ kind: 'part', part: 'story' })
  return out
}
