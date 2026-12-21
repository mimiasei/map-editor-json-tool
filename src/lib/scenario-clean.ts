// ─── Game-ready scenario cleanup ──────────────────────────────────────────────
// The editor fills every parameter slot of a new condition/action with "", so a
// finished scenario carries trailing blanks (Dialog ["id", ""]) that no shipped
// map has — a wrong parameter count can silently kill a whole action list — and
// can carry a half-added condition with no values, which can never be true and
// so keeps its quest from ever firing. This runs on the way out (JSON export and
// the Block 4 embed); the scenario in the editor is left as the user typed it.

import type { Action, Condition, Interruption, Quest, ScenarioFile, Trigger } from '@/types/scenario'
import { ACTION_REGISTRY } from '@/schema/actions'
import { CONDITION_REGISTRY } from '@/schema/conditions'
import type { ParamDef } from '@/schema/conditions'
import { useCatalogStore } from '@/store/useCatalogStore'
import type { DialogFlow } from '@/types/dialog'
import { RANDOM_SQUAD_SID, pickRandomSquadTemplate, hash } from '@/lib/random-squad-template'
import { unitSquadSid, unitsToValue } from '@/lib/squad-units'
import { mapNameSnakeCase } from '@/lib/zip-export'
import { useScenarioStore } from '@/store/useScenarioStore'

const isBlank = (v: string | undefined) => v === undefined || v === ''

/** Drops trailing blank values after the last required param. Unknown types are left alone.
 *  A blank enum slot before a filled one (CreateVFX [sid, node, "", "true"]) gets the enum's default, its first
 *  option: the game throws "String was not recognized as a valid Boolean" on "" and freezes (seen in Player.log). */
function trimParams(p: string[] | undefined, params: ParamDef[] | undefined): string[] | undefined {
  if (!p || !params) return p
  let end = p.length
  while (end > 0 && isBlank(p[end - 1]) && !params[end - 1]?.required && end - 1 < params.length) end--
  const filled = p.slice(0, end).map((v, i) => (isBlank(v) && params[i]?.type === 'enum' && params[i].options?.length ? params[i].options![0] : v))
  const changed = end !== p.length || filled.some((v, i) => v !== p[i])
  return changed ? filled : p
}

/** CreateVFX without its 5th param (entity SID) crashes the game, so a blank one gets a name from effect and node. */
function withVfxEntity(action: Action): Action {
  const p = action.p ?? []
  if (action.a !== 'CreateVFX' || !p[0] || !p[1] || !isBlank(p[4])) return action
  const filled = [p[0], p[1], p[2] || 'false', p[3] || 'true', `vfx_${p[0]}_${p[1]}`]
  return { ...action, p: filled }
}

/** The spawn actions read every slot by position, like CreateVFX: all 62 shipped SpawnObject in The_Mysterious_Island.json carry the
 *  mirror flag and the entity SID ([sid, node, "false", entity]). SpawnSquad ran with [sid, node, value] (the optional bool and
 *  entity trimmed away) and the game logged IndexOutOfRangeException in the action's Invoke when the quest fired, so nothing spawned.
 *  Blank slots get the enum's default and a generated entity name. */
const SPAWN_FULL_SLOTS = new Set(['SpawnSquad', 'SpawnSquadNPC', 'SpawnObject', 'SpawnMapObject'])

const SUFFIX_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Entity names are global to the map, and two spawns of one squad at one node would otherwise get the same name. With a seed (a
 *  dialog action's place in its file) the suffix is the same on every export; without one it is random. */
function randomSuffix(seed?: string): string {
  let n = Math.floor(Math.random() * SUFFIX_CHARS.length ** 4)
  if (seed !== undefined) {
    // The FNV hash barely moves its top bits when only the last characters of the seed differ, so mix it before taking digits.
    let h = Math.floor(hash(seed) * 4294967296)
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
    n = (h ^ (h >>> 16)) >>> 0
  }
  let out = ''
  for (let i = 0; i < 4; i++, n = Math.floor(n / SUFFIX_CHARS.length)) out += SUFFIX_CHARS[n % SUFFIX_CHARS.length]
  return out
}

function withSpawnSlots(action: Action, seed?: string): Action {
  const params = ACTION_REGISTRY[action.a]?.params
  const p = action.p ?? []
  if (!SPAWN_FULL_SLOTS.has(action.a) || !params || !p[0] || !p[1]) return action
  const filled = params.map((param, i) => {
    if (!isBlank(p[i])) return p[i]
    if (param.type === 'enum' && param.options?.length) return param.options[0]
    return param.defines ? `spawn_${p[0]}_${p[1]}_${randomSuffix(seed)}` : ''
  })
  return filled.every((v, i) => v === p[i]) ? action : { ...action, p: filled }
}

/** A blank army value becomes the squad template's own base value (requiredValue, the smallest value the template is used for; for
 *  squad_dungeon_one_unit_t7_1 it equals baseSquad's 25007). That the game spawns the template's base squad for that value is an assumption. */
function withSquadValue(action: Action): Action {
  const params = ACTION_REGISTRY[action.a]?.params
  const valueIndex = params?.findIndex((param) => param.squadValue) ?? -1
  const squadIndex = params?.findIndex((param) => param.squadSid) ?? -1
  const p = action.p ?? []
  if (valueIndex < 0 || squadIndex < 0 || !isBlank(p[valueIndex])) return action
  const template = useCatalogStore.getState().catalog?.squadTemplates.find((t) => t.id === p[squadIndex])
  if (!template) return action
  const filled = [...p]
  filled[valueIndex] = String(template.requiredValue)
  return { ...action, p: filled }
}

/** SpawnSquad / SpawnSquadNPC with the "Random" choice get a real squad template (the game has no random sid there). */
function withRandomSquad(action: Action): Action {
  const p = action.p ?? []
  const index = ACTION_REGISTRY[action.a]?.params.findIndex((param) => param.squadSid) ?? -1
  if (index < 0 || p[index] !== RANDOM_SQUAD_SID) return action
  const sid = pickRandomSquadTemplate(useCatalogStore.getState().catalog, Number(p[2]) || 0, `${action.a}:${p[1]}:${p[2]}:${p[4] ?? ''}`)
  if (!sid) return action
  return { ...action, p: p.map((v, i) => (i === index ? sid : v)) }
}

/** "Units" mode: the generated squad template (requiredValue 0, shipped in the map's zip) and the value that gives that many creatures,
 *  with difficulty scaling off so the count stays exact. Without a catalog template or a creature value the action keeps what was typed. */
function withUnitCount(action: Action): Action {
  const { units, ...rest } = action
  if (units === undefined) return action
  const params = ACTION_REGISTRY[action.a]?.params
  const squadIndex = params?.findIndex((param) => param.squadSid) ?? -1
  const valueIndex = params?.findIndex((param) => param.squadValue) ?? -1
  const p = action.p ?? []
  const catalog = useCatalogStore.getState().catalog
  const template = catalog?.squadTemplates.find((t) => t.id === p[squadIndex])
  const value = template && catalog ? unitsToValue(template, units, catalog.creatures) : undefined
  if (squadIndex < 0 || valueIndex < 0 || !template || value === undefined) return rest
  const filled = [...p]
  filled[squadIndex] = unitSquadSid(mapNameSnakeCase(useScenarioStore.getState().mapName), template.id)
  filled[valueIndex] = String(value)
  filled[valueIndex + 1] = 'false'
  return { ...rest, p: filled }
}

export function cleanAction(raw: Action, seed?: string): Action {
  const action = withSpawnSlots(withSquadValue(withRandomSquad(withUnitCount(withVfxEntity(raw)))), seed)
  const p = trimParams(action.p, ACTION_REGISTRY[action.a]?.params)
  return p === raw.p ? action : { ...action, p }
}

function cleanCondition(condition: Condition): Condition {
  const p = trimParams(condition.p, CONDITION_REGISTRY[condition.c]?.params)
  return p === condition.p ? condition : { ...condition, p }
}

/** A known condition that needs values and has none filled in (a half-added condition). */
function isEmptyCondition(condition: Condition): boolean {
  const def = CONDITION_REGISTRY[condition.c]
  if (!def || !def.params.some((param) => param.required)) return false
  return (condition.p ?? []).every(isBlank)
}

function cleanTrigger(trigger: Trigger): Trigger {
  let conditions = trigger.conditions
  // Keep a lone empty condition: dropping it would leave a trigger with no conditions, which fires every tick.
  const real = conditions.filter((c) => !isEmptyCondition(c))
  if (real.length > 0) conditions = real
  return { ...trigger, conditions: conditions.map(cleanCondition), actions: trigger.actions.map((a) => cleanAction(a)) }
}

function cleanQuest(quest: Quest): Quest {
  return {
    ...quest,
    subQuests: quest.subQuests.map((sub) => ({ ...sub, triggers: sub.triggers.map(cleanTrigger) })),
  }
}

function cleanInterruption(interruption: Interruption): Interruption {
  return { ...interruption, actions: interruption.actions.map((a) => cleanAction(a)) }
}

/** The scenario as the game should receive it: no trailing blank optional params, no empty conditions. */
export function cleanScenarioForGame(scenario: ScenarioFile): ScenarioFile {
  return {
    ...scenario,
    interruptions: scenario.interruptions.map(cleanInterruption),
    quests: scenario.quests.map(cleanQuest),
  }
}

type DialogActions = Array<{ a: string; p?: string[] }>

/** A dialog's map actions are read by the same game code as a quest's, so they need the same cleanup: a SpawnSquad with a blank value
 *  made the game throw FormatException (Int32.Parse of "") when the slide opened, and the squad never appeared (Player.log, replies.map).
 *  Only the lists that take quest actions are cleaned; the "Global" lists (Go, End, StoryCounter...) are left as typed. */
export function cleanDialogFlow(flow: DialogFlow): DialogFlow {
  const clean = (list: DialogActions | undefined, where: string): DialogActions | undefined =>
    list?.map((a, i) => cleanAction(a, `${flow.id}:${where}:${i}`) as { a: string; p?: string[] })
  return {
    ...flow,
    slides: flow.slides.map((slide) => ({
      ...slide,
      ...(slide.mapActions && { mapActions: clean(slide.mapActions, `${slide.id}:map`) }),
      ...(slide.closeMapActions && { closeMapActions: clean(slide.closeMapActions, `${slide.id}:close`) }),
      ...(slide.answers && {
        answers: slide.answers.map((answer, n) => (answer.mapActions ? { ...answer, mapActions: clean(answer.mapActions, `${slide.id}:answer${n}`) } : answer)),
      }),
    })),
  }
}
