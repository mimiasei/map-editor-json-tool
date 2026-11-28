// ─── H3 global timed events → OE quest+dialog ────────────────────────────────
// H3's "Specify Timed Events" map-editor feature (an event fires on a given
// day, optionally shows a message and/or grants resources to the affected
// players) — the mechanism behind the message many maps open with on day 1.
// Fully parsed already (`h3m-global-events.ts`'s `H3mGlobalTimedEvent`), but
// never previously consumed anywhere in this importer — collected then
// dropped. This mirrors `victory.ts`'s own precedent exactly (hand-typed
// Quest/Trigger/Condition/Action interfaces, no Zod dependency, so this
// module runs standalone in this project's own bundle-and-verify scripts):
// one quest per event, a `StartTurn` condition for the day it fires, a
// `Dialog` action for its message (text registered as a real localization
// token — never written as literal text, see `slugify.ts`'s own doc comment
// on why), and a `GiveRes` action per nonzero resource amount.
//
// Deliberately simplified: only the event's FIRST occurrence is converted
// (`firstOccurrence`/`triggerDay`) — H3's own `nextOccurrence` repeat gap
// isn't modeled as a recurring trigger this round, matching the "day 1
// greeting" use case this was built for; a repeating event still gets its
// first real message, just not later re-fires. Also: this importer only
// ever tracks a single human player (see `ownership.ts`'s own doc comment),
// so an event is converted whenever `humanAffected` isn't POSITIVELY false
// (SoD+ maps only carry this flag at all — RoE/AB have no way to tell, so
// those are always converted rather than silently dropped).

import type { H3mGlobalTimedEvent } from './h3m-global-events'
import { dedupeSid } from '@/lib/slugify'
import type { DialogFlow } from '@/types/dialog'

interface QuestCondition { comment: string; p: string[]; counter: number; c: string }
interface QuestAction { comment: string; p: string[]; a: string }
interface QuestTrigger { comment: string; repeat: boolean; conditions: QuestCondition[]; actions: QuestAction[]; conditionsLogic: string }
interface SubQuest { sid: string; activeOnStart: boolean; hidden: boolean; name: string; desc: string; comment: string; triggers: QuestTrigger[] }
export interface GlobalEventQuest {
  sid: string; activeOnStart: boolean; comment: string; main: boolean; hidden: boolean
  name: string; desc: string; sharing: string; subQuests: SubQuest[]
}

/** H3M's own resource-array convention (used throughout the format for any
 *  fixed 7-slot resource list — starting resources, treasuries, and this
 *  event's own `resources[]`): Wood, Mercury, Ore, Sulfur, Crystal, Gems,
 *  Gold, index 0-6. Mapped to OE's own resource sids (`src/lib/resources.ts`'s
 *  `BASIC_RESOURCE_IDS`) — OE's "dust" is the sulfur equivalent. */
const RESOURCE_INDEX_TO_OE_SID = [
  'resource_wood', 'resource_mercury', 'resource_ore', 'resource_dust',
  'resource_crystals', 'resource_gemstones', 'resource_gold',
]

/** `StartTurn`'s own documented limit is weeks 1-4 of month 1; beyond that,
 *  its own schema description says to use the `counter` (days-elapsed)
 *  field instead — not a guess, the condition's own real usage guidance. */
function startTurnCondition(triggerDay: number): QuestCondition {
  const week = Math.floor((triggerDay - 1) / 7) + 1
  if (week <= 4) {
    const dayOfWeek = ((triggerDay - 1) % 7) + 1
    return { comment: '', p: [String(week), String(dayOfWeek)], counter: 1, c: 'StartTurn' }
  }
  return { comment: '', p: [], counter: triggerDay, c: 'StartTurn' }
}

export interface GlobalEventConversion {
  /** One quest for every human player, or one per affected human player (see `humanSides`). */
  quests: GlobalEventQuest[]
  dialogFlow: DialogFlow
  localizationTokens: Record<string, string>
}

/** `null` when there's nothing to show or give (no message, no resources) —
 *  or when SoD+ data positively confirms the human player isn't affected. */
/** `idPrefix` is the map name in snake case plus `_`: quest, dialog and text ids are shared by every map and zip in the game, so a repeated id
 *  overwrites another map's (CLAUDE.md, "Zip files in StreamingAssets"). */
export function buildGlobalEventQuest(event: H3mGlobalTimedEvent, existingSids: string[], idPrefix: string, humanSides: number[] | null = null): GlobalEventConversion | null {
  if (event.humanAffected === 0) return null
  const message = event.message.trim()
  const hasResources = event.resources.some((amount) => amount !== 0)
  if (!message && !hasResources) return null

  const questSid = `${idPrefix}global_event_${event.index}`
  const dialogId = `${questSid}_dialog`
  const localizationTokens: Record<string, string> = {}

  const actions: QuestAction[] = []
  if (message) {
    actions.push({ comment: '', p: [dialogId], a: 'Dialog' })
  }
  event.resources.forEach((amount, i) => {
    if (amount === 0) return
    actions.push({ comment: '', p: [RESOURCE_INDEX_TO_OE_SID[i], String(amount)], a: 'GiveRes' })
  })
  actions.push({ comment: '', p: [], a: 'CurrentSubQuestDone' })

  const dialogTextSid = message ? dedupeSid(`${questSid}_text_sid`, existingSids) : ''
  if (dialogTextSid) localizationTokens[dialogTextSid] = message
  // Quest and sub-quest names are localization token ids too, never the text itself (the validator flags the raw text as a missing token).
  const nameText = event.name.trim() || 'H3 event'
  const nameSid = dedupeSid(`${questSid}_name_sid`, [...existingSids, dialogTextSid])
  localizationTokens[nameSid] = nameText

  const dialogFlow: DialogFlow = {
    id: dialogId,
    // The text is a localization token, like the story builder's dialogs.
    localization: true,
    // The first slide must be called 'start': the game logs "dont have slide start" and shows a blank dialog otherwise (verified in-game, CLAUDE.md).
    slides: message ? [{ id: 'start', text: dialogTextSid, end: true }] : [],
  }

  // `humanSides` null: the event reaches every human player, one cloned quest. Otherwise one quest per affected player, pinned to that player
  // with sharing SideN (N = the player's 0-based index, the guide's "only work for the player with the corresponding index"); one dialog and
  // one text token serve them all.
  const build = (sid: string, sharing: string, who: string): GlobalEventQuest => ({
    sid,
    activeOnStart: true,
    comment: `H3 import: global timed event "${event.name}" (day ${event.triggerDay})${who}`,
    main: false,
    hidden: true,
    name: nameSid,
    desc: '',
    sharing,
    subQuests: [{
      sid: `${sid}_sub`,
      activeOnStart: true,
      hidden: true,
      name: nameSid,
      desc: '',
      comment: '',
      triggers: [{
        comment: '',
        repeat: false,
        conditions: [startTurnCondition(event.triggerDay)],
        actions,
        conditionsLogic: 'And',
      }],
    }],
  })
  const quests = humanSides === null
    ? [build(questSid, 'Clone', '')]
    : humanSides.map((side) => build(`${questSid}_player_${side + 1}`, `Side${side}`, ` for player ${side + 1}`))

  return { quests, dialogFlow, localizationTokens }
}
