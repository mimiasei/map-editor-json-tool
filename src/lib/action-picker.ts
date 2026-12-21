// Pure parts of the action picker (components/actions/ActionPickerDialog.tsx): the "most used" list and the search.

/** The five actions shown first. A judgment of what people reach for most, not measured usage. */
export const TOP_ACTION_TYPES = ['Dialog', 'GiveRes', 'SpawnSquad', 'CounterPlus', 'GameVictory']

/** Everyday words people type for an action whose name or description does not contain them ("give gold" for Give Resources).
 *  English only, like the schema's technical description; added to the text that tier 3 searches. */
export const ACTION_KEYWORDS: Record<string, string> = {
  GiveRes: 'gold money currency reward pay income add',
  RemoveRes: 'gold money currency take away cost charge fee',
  Dialog: 'message text speak talk conversation story npc popup',
  GameVictory: 'win won finish end game success',
  GameLose: 'lose lost defeat fail game over',
  SpawnSquad: 'monster enemy creature guard army fight create add',
  SpawnSquadNPC: 'monster creature friendly talk create add',
  DeleteSquad: 'remove monster enemy kill despawn',
  SpawnHero: 'create add character',
  DeleteHero: 'remove kill despawn',
  GiveItemHero: 'artifact equipment reward loot',
  GiveExpHero: 'experience level xp reward',
  GiveUnitHero: 'troops army creatures reward recruit',
  InitiateAttack: 'fight battle combat attack start',
  HeroToHero: 'fight battle combat meet trade',
  TeleportHero: 'move jump warp send',
  CounterPlus: 'add increase variable score number',
  CounterMinus: 'subtract decrease variable score number',
  CounterSet: 'variable score number value',
  RevealFogOfWar: 'uncover show map explore',
  CreateFogOfWar: 'hide cover map',
  MoveCamera: 'look scroll view focus',
}

export interface SearchableAction {
  type: string
  label: string
  /** The plain one-line description in the UI language. */
  blurb: string
  /** The schema's own (English, technical) description. */
  description: string
}

export type MatchTier = 1 | 2 | 3

function tierOf(item: SearchableAction, words: string[]): MatchTier | 0 {
  const all = (text: string) => words.every((w) => text.toLowerCase().includes(w))
  if (all(item.label)) return 1
  if (all(item.type)) return 2
  if (all(item.blurb) || all(item.description)) return 3
  // Words may be spread over the name, the descriptions and the everyday keywords ("give" in the name, "gold" in the keywords).
  if (all(`${item.label} ${item.blurb} ${item.description} ${ACTION_KEYWORDS[item.type] ?? ''}`)) return 3
  return 0
}

/** Every word of the query must appear. Like the trigger builder's search, only the best matching tier is shown, so a word that is
 *  buried in one description never crowds out an action that has it in its name. */
export function searchActions<T extends SearchableAction>(items: T[], query: string): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return items
  const scored = items.map((item) => ({ item, tier: tierOf(item, words) })).filter((s) => s.tier > 0)
  if (scored.length === 0) return []
  const best = Math.min(...scored.map((s) => s.tier))
  return scored.filter((s) => s.tier === best).map((s) => s.item)
}

/** Splits text around the query words, so the matches can be highlighted. */
export function splitByWords(text: string, query: string): { text: string; match: boolean }[] {
  const words = query.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (words.length === 0) return [{ text, match: false }]
  const re = new RegExp(`(${words.join('|')})`, 'gi')
  // split() with a capture group alternates plain and matched parts, so the parity has to be read before empty parts are dropped.
  return text.split(re).map((part, i) => ({ text: part, match: i % 2 === 1 })).filter((part) => part.text !== '')
}
