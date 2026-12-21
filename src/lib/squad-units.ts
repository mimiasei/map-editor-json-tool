// "Units" mode of the spawn-squad actions: the user types how many creatures the squad has and the editor turns that into what the game takes.
//
// Verified in the game (2026-12-21, map "replies", Cave Dragon `squadValue` 4659): the value of SpawnSquad is raised to the chosen squad
// template's `requiredValue` even with difficulty scaling off, so a shipped template cannot give a small exact squad. A custom template in the
// addon zip with `requiredValue` 0 and one entry per creature type does: values 4659 / 9318 / 23295 gave exactly 1 / 2 / 5 dragons.
// Not verified: how the game divides a count between several creature types (the split below is an even share, an assumption).

import type { CatalogCreature, CatalogSquadTemplate, GameCatalog } from '@/lib/catalog/types'
import type { ScenarioFile } from '@/types/scenario'
import type { DialogFlow } from '@/types/dialog'
import { ACTION_REGISTRY } from '@/schema/actions'
import { hash } from '@/lib/random-squad-template'

const HASH_CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'

/** Creature types of a squad template. The smallest squad has one creature of each type. */
export function minUnits(template: CatalogSquadTemplate): number {
  return Math.max(1, new Set(template.unitSids).size)
}

/** Sid of the generated template. The hash covers the map name and the base template, so two maps never share (and overwrite) one. */
export function unitSquadSid(snakeMapName: string, baseTemplateId: string): string {
  let n = Math.floor(hash(`${snakeMapName}:${baseTemplateId}`) * 4294967296)
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b) >>> 0
  let out = ''
  for (let i = 0; i < 5; i++, n = Math.floor(n / HASH_CHARS.length)) out += HASH_CHARS[n % HASH_CHARS.length]
  return `${snakeMapName}_${baseTemplateId}_${out}`
}

/** How many of each creature type a squad of `count` units has: an even share, the first types taking the remainder. */
export function splitUnits(template: CatalogSquadTemplate, count: number): { sid: string; count: number }[] {
  const types = [...new Set(template.unitSids)]
  const total = Math.max(count, types.length)
  return types.map((sid, i) => ({ sid, count: Math.floor(total / types.length) + (i < total % types.length ? 1 : 0) }))
}

/** The army value that makes the game build exactly these creatures: the sum of count x `squadValue`. Undefined when a creature has no value. */
export function unitsToValue(template: CatalogSquadTemplate, count: number, creatures: CatalogCreature[]): number | undefined {
  let total = 0
  for (const part of splitUnits(template, count)) {
    const value = creatures.find((c) => c.id === part.sid)?.squadValue
    if (value === undefined) return undefined
    total += part.count * value
  }
  return Math.round(total)
}

/** The generated template file: the base template's creatures with `requiredValue` 0, the shape of the campaign template
 *  squad_M11_dungeon_black_dragon (base `v` 1 per creature) that gave exact counts in the test. */
export function unitSquadFile(sid: string, base: CatalogSquadTemplate): { array: Record<string, unknown>[] } {
  const types = [...new Set(base.unitSids)]
  return {
    array: [
      {
        id: sid,
        squad: [],
        useOldSquads: false,
        rollChance: 0,
        canBeMainGuard: true,
        baseSquad: { units: types.map((s) => ({ s, v: 1 })) },
        dynamicSquad: { requiredValue: 0, units: types },
        randomSquad: { maxValue: 500000, units: types.map((s) => ({ s, v: 500000 })) },
        tier: base.tier,
        fraction: base.fraction,
      },
    ],
  }
}

type Listed = { a: string; p?: string[]; units?: number }

/** The squad templates that "units" actions in quests, interruptions and dialogs need in the zip (same test as cleanAction, so a template
 *  is written exactly when an action now points at it). */
export function collectUnitSquadBases(
  scenario: ScenarioFile | undefined,
  dialogs: Record<string, DialogFlow>,
  catalog: GameCatalog | null,
): CatalogSquadTemplate[] {
  const found = new Map<string, CatalogSquadTemplate>()
  const visit = (list: Listed[] | undefined) => {
    for (const action of list ?? []) {
      if (action.units === undefined) continue
      const params = ACTION_REGISTRY[action.a]?.params
      const squadIndex = params?.findIndex((param) => param.squadSid) ?? -1
      const template = catalog?.squadTemplates.find((t) => t.id === (action.p ?? [])[squadIndex])
      if (squadIndex >= 0 && template && catalog && unitsToValue(template, action.units, catalog.creatures) !== undefined) found.set(template.id, template)
    }
  }
  for (const interruption of scenario?.interruptions ?? []) visit(interruption.actions)
  for (const quest of scenario?.quests ?? []) for (const sub of quest.subQuests) for (const trigger of sub.triggers) visit(trigger.actions)
  for (const flow of Object.values(dialogs)) {
    for (const slide of flow.slides) {
      visit(slide.mapActions)
      visit(slide.closeMapActions)
      for (const answer of slide.answers ?? []) visit(answer.mapActions)
    }
  }
  return [...found.values()]
}

/** Rough creature counts for an army value, for the example under the strength field. The value is raised to the template's
 *  `requiredValue` (verified), then shared evenly between the creature types (an assumption). With difficulty scaling on the game
 *  multiplies the value by a factor we have not seen, so this is only an estimate. */
export function estimateCounts(
  template: CatalogSquadTemplate,
  value: number,
  creatures: CatalogCreature[],
): { sid: string; name: string; count: number }[] | undefined {
  const types = [...new Set(template.unitSids)]
  const effective = Math.max(Number.isFinite(value) ? value : 0, template.requiredValue)
  const out: { sid: string; name: string; count: number }[] = []
  for (const sid of types) {
    const creature = creatures.find((c) => c.id === sid)
    if (!creature?.squadValue) return undefined
    out.push({ sid, name: creature.name, count: Math.max(1, Math.round(effective / types.length / creature.squadValue)) })
  }
  return out
}
