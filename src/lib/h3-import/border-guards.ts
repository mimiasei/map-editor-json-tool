// ─── Border Guards and Keymaster's Tents: custom objects + one quest per colour (H3 import and the Border Guard script template) ──────────────────────────────
// H3: visiting a coloured Keymaster Tent lets the player's heroes through every Border Guard of that colour. OE has neither object, so both become
// map-local clones of real interactable templates (the custom map object mechanism, like the subterranean gates) carrying an inert logic, and one hidden
// quest per colour does the rest: a counter says whether the tent was visited; a guard visited before that sends the hero back, after that it is
// deleted. Deliberate simplifications: the key is global (any player's visit opens the guards for everyone: counters have no per-player or per-hero
// dimension in OE), and the guard's "Do you wish to pass?" is a plain message, not a choice.
// Untested in the game (a first version with two conditions per trigger, event AND counter, did nothing at all: the counter is now checked by DialogIfCounter): that
// ObjectInteractionAfter fires on these objects, that StepBack works there (the guide
// documents BreakInterruptions + StepBack for battles), and that the cloned meshes (`fort_campaign`, `temporary_camp`) show up as intended.

import type { DialogFlow } from '@/types/dialog'
import type { GameCatalog } from '@/lib/catalog/types'
import type { CustomMapObjectDefinition } from '@/types/custom-map-object'

export const H3_BORDER_GUARD_OBJECT_ID = 9
export const H3_KEYMASTER_TENT_OBJECT_ID = 10
/** The Border Gate: the same colour-keyed barrier in another look, for subtypes 0-7 (1000 and above are HotA quest gates, left out like the Quest Guard). */
export const H3_BORDER_GATE_OBJECT_ID = 212
/** Real catalog templates the two objects are placed as during the conversion and cloned from afterwards (4_interactables.json in Core.zip). */
export const BORDER_GUARD_SOURCE_SID = 'fort_campaign'
export const KEYMASTER_TENT_SOURCE_SID = 'temporary_camp'
/** The Border Guard's look is a choice (the script template offers both); the import uses the first. */
export const BORDER_GUARD_STYLES = [BORDER_GUARD_SOURCE_SID, 'pvp_promo_barracks'] as const
/** Placed mirrored (rotation 10): the barracks' entrance faces right as the game has it, and a guard's entrance faces left like the fort's. */
export const guardRotationOf = (sourceSid: string): number => (sourceSid === 'pvp_promo_barracks' ? 10 : 0)

/** The game's own do-nothing interaction: an invisible, unlimited event bank adding 0 move points (Core.zip objects_logic/event_banks/campaign_objects). */
export const INERT_LOGIC_SOURCE = 'campaign_M4_diary'

/** H3's eight player colours in subtype order. */
const COLOURS = ['red', 'blue', 'tan', 'green', 'orange', 'purple', 'teal', 'pink']
export const colourName = (colour: number): string => COLOURS[colour] ?? `colour_${colour}`
const capitalised = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

/** The clones look alike, so the colour is what tells a guard and its tent apart: it is in the object's name and in the guard's refusal. */
export const guardNameOf = (colour: number): string => `${capitalised(colourName(colour))} Border Guard`
export const tentNameOf = (colour: number): string => `${capitalised(colourName(colour))} Keymaster's Tent`

export const TEXT = {
  guardBlocked: '"No one told me of your coming," says the Border Guard. "I cannot let you pass. Perhaps you should first seek a {colour} Keymaster\'s Tent."',
  guardOpen: 'As you reign in your horse, a guard steps up to you, "Welcome. I have received word of your arrival. Do you wish to pass at this time?"',
  tentFirst: 'The caretaker of this Keymaster\'s Tent seems happy to see you. "Ah, finally someone worthy," he says. "I shall send word immediately to the Border Guard that you be allowed to pass."',
  tentAgain: 'The caretaker of this keymaster\'s tent recognizes you as you approach. "I have already sent word that you be allowed to pass." he says. "Begone."',
}

/** `entity`: the entity sid the object already has (the script template names them itself); without it one is made from the colour and the order. */
export interface KeyObjectPlacement { id: number; role: 'guard' | 'tent'; colour: number; entity?: string }

interface QuestCondition { comment: string; p: string[]; counter: number; c: string }
interface QuestAction { comment: string; p: string[]; a: string }
interface QuestTrigger { comment: string; repeat: boolean; conditions: QuestCondition[]; actions: QuestAction[]; conditionsLogic: string }
export interface BorderGuardQuest {
  sid: string; activeOnStart: boolean; comment: string; main: boolean; hidden: boolean
  name: string; desc: string; sharing: string
  subQuests: { sid: string; activeOnStart: boolean; hidden: boolean; name: string; desc: string; comment: string; triggers: QuestTrigger[] }[]
}

export interface BorderGuardScripts {
  quests: BorderGuardQuest[]
  counters: { sid: string; value: number; comment: string }[]
  dialogFlows: Record<string, DialogFlow>
  localizationTokens: Record<string, string>
  /** The entity sid of every placed guard and tent (objectsProperties.propEntities), for the conditions above. */
  entities: { id: number; sid: string }[]
}

const cond = (c: string, p: string[]): QuestCondition => ({ comment: '', p, counter: 1, c })
const act = (a: string, p: string[] = []): QuestAction => ({ comment: '', p, a })

export function buildBorderGuardScripts(placements: KeyObjectPlacement[], idPrefix: string): BorderGuardScripts {
  const out: BorderGuardScripts = { quests: [], counters: [], dialogFlows: {}, localizationTokens: {}, entities: [] }
  if (placements.length === 0) return out

  // One text token per message, shared by every colour; one dialog per place that needs its own map action. The first slide is called `start` (the game
  // shows a blank dialog otherwise, CLAUDE.md).
  const textOf = (key: keyof typeof TEXT, colour?: string): string => {
    const textSid = colour ? `${idPrefix}border_guard_${key}_${colour}_text` : `${idPrefix}border_guard_${key}_text`
    out.localizationTokens[textSid] = TEXT[key].replace('{colour}', colour ?? '')
    return textSid
  }
  const dialog = (id: string, key: keyof typeof TEXT, slide: { mapActions?: QuestAction[]; colour?: string } = {}): string => {
    const strip = (list?: QuestAction[]) => list?.map((a) => ({ a: a.a, p: a.p }))
    out.dialogFlows[id] = {
      id, localization: true,
      slides: [{ id: 'start', text: textOf(key, slide.colour), end: true, ...(slide.mapActions ? { mapActions: strip(slide.mapActions) } : {}) }],
    }
    return id
  }
  const againDialog = dialog(`${idPrefix}keymaster_tent_again`, 'tentAgain')

  for (const colour of [...new Set(placements.map((p) => p.colour))].sort((a, b) => a - b)) {
    const name = colourName(colour)
    // The refusal names the colour of the tent to look for.
    const blockedDialog = dialog(`${idPrefix}border_guard_${name}_blocked`, 'guardBlocked', { mapActions: [act('BreakInterruptions'), act('StepBack')], colour: name })
    const counterSid = `${idPrefix}keymaster_${name}_visited`
    const mine = placements.filter((p) => p.colour === colour)
    // No `sharing`: the shipped maps' counters have none, and DialogIfCounter works with the map's own counters only (guide).
    out.counters.push({ sid: counterSid, value: 0, comment: `1 once a ${name} Keymaster's Tent has been visited` })
    // The first visit's dialog sets the counter when it opens.
    const firstDialog = dialog(`${idPrefix}keymaster_tent_${name}_first`, 'tentFirst', { mapActions: [act('CounterSet', [counterSid, '1'])] })
    const triggers: QuestTrigger[] = []
    let guards = 0, tents = 0
    // One trigger per object with the interaction as its only condition: the counter is checked by the dialog actions (DialogIfCounter), not by a
    // second condition, which an interaction event cannot be combined with reliably.
    const trigger = (entity: string, actions: QuestAction[]): QuestTrigger => ({ comment: '', repeat: true, conditionsLogic: 'And', conditions: [cond('ObjectInteractionAfter', [entity])], actions })
    for (const p of mine) {
      if (p.role === 'tent') {
        const entity = p.entity ?? `${idPrefix}keymaster_tent_${name}_${++tents}`
        out.entities.push({ id: p.id, sid: entity })
        triggers.push(trigger(entity, [act('DialogIfCounter', [againDialog, counterSid, '=', '1']), act('DialogIfCounter', [firstDialog, counterSid, '=', '0'])]))
      } else {
        const entity = p.entity ?? `${idPrefix}border_guard_${name}_${++guards}`
        out.entities.push({ id: p.id, sid: entity })
        // Each guard has its own "pass" dialog: showing it deletes that guard.
        // mapActions, not closeMapActions: the log of the game shows the dialog closing with no deletion, while CounterSet in mapActions works (tent dialog).
        const openDialog = dialog(`${entity}_open`, 'guardOpen', { mapActions: [act('DeleteEntity', [entity])] })
        triggers.push(trigger(entity, [act('DialogIfCounter', [blockedDialog, counterSid, '=', '0']), act('DialogIfCounter', [openDialog, counterSid, '=', '1'])]))
      }
    }
    const questSid = `${idPrefix}keymaster_${name}`
    const nameSid = `${questSid}_name_sid`
    out.localizationTokens[nameSid] = `Keymaster (${name})`
    out.quests.push({
      sid: questSid, activeOnStart: true, comment: `${name} Keymaster's Tents open the ${name} Border Guards`, main: false, hidden: true,
      name: nameSid, desc: '', sharing: 'Clone',
      subQuests: [{ sid: `${questSid}_sub`, activeOnStart: true, hidden: true, name: nameSid, desc: '', comment: '', triggers }],
    })
  }
  return out
}

/** The map-local clone of a guard or a tent in one colour: a real interactable template with the game's inert interaction logic (a clone with no logic at all
 *  showed only the forbidden cursor in the game; campaign_M4_diary and block_campaign are the game's own scripted-interaction objects). The colour is in the
 *  name, the only thing that tells the lookalike objects apart. Null when the catalog lacks the source template. */
export function keyObjectDefinition(catalog: GameCatalog, role: 'guard' | 'tent', colour: number, sid: string, guardSource: string = BORDER_GUARD_SOURCE_SID): { definition: CustomMapObjectDefinition; tokens: Record<string, string> } | null {
  const sourceSid = role === 'guard' ? guardSource : KEYMASTER_TENT_SOURCE_SID
  const source = catalog.mapObjects.find((o) => o.id === sourceSid)
  if (!source) return null
  const colourWord = colourName(colour)
  const tokens = {
    [`${sid}_name`]: role === 'guard' ? guardNameOf(colour) : tentNameOf(colour),
    [`${sid}_description`]: role === 'guard' ? `Only lets heroes pass once a ${colourWord} Keymaster's Tent has been visited.` : `Visit it to let heroes pass the ${colourWord} Border Guards.`,
    [`${sid}_narrativeDescription`]: role === 'guard' ? 'A guard on watch at a border.' : 'A tent where the caretaker sends word to the border.',
  }
  const inert = catalog.objectLogics.find((l) => l.id === INERT_LOGIC_SOURCE)
  const definition: CustomMapObjectDefinition = {
    id: sid, sourceObjectId: sourceSid,
    // Shipped to the folder the source file really sits in, one level deeper than the catalog's own sourcePath.
    ...(inert ? { logic: { ...inert.raw, id: sid }, logicSourcePath: 'event_banks/campaign_objects', logicSourceObjectId: INERT_LOGIC_SOURCE } : { noNativeLogic: true }),
    template: { ...source.raw, id: sid, name: `${sid}_name`, description: `${sid}_description`, narrativeDescription: `${sid}_narrativeDescription` },
  }
  return { definition, tokens }
}
