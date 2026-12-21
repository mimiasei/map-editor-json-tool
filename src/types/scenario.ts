// ─── Core types matching the HoMM Olden Era scenario JSON format ───────────────

export interface ScenarioFile {
  counters: Counter[]
  interruptions: Interruption[]
  quests: Quest[]
}

export interface Counter {
  sid: string
  value: number
  comment?: string
  sharing?: string
  minValue?: number
  maxValue?: number
}

export type InterruptionType =
  | 'BeforeIamVsHero'
  | 'BeforeHeroVsHero'
  | 'AfterIamWinVsHero'
  | 'AfterIamLoseVsHero'
  | 'AfterHeroWinVsHero'

export interface Interruption {
  sid: string
  interruption: InterruptionType | string
  activeOnStart: boolean
  p: string[]
  actions: Action[]
}

export interface Quest {
  sid: string
  main?: boolean
  hidden?: boolean
  comment?: string
  activeOnStart: boolean
  name?: string
  /** In-log description text, distinct from `name` (the quest's title). */
  desc?: string
  sharing?: string
  subQuests: SubQuest[]
  /**
   * Gates a subquest (or another group) on several subquests finishing together, via
   * the NextAfterGroup / NextQuestAfterGroup / NextSubGroupAfterGroup actions.
   */
  subQuestGroups?: SubQuestGroup[]
}

export interface SubQuestGroup {
  sid: string
  subQuests: string[]
}

export interface SubQuest {
  sid: string
  activeOnStart: boolean
  name?: string
  comment?: string
  triggers: Trigger[]
}

export interface Trigger {
  conditionsLogic?: 'And' | 'Or'
  repeat?: boolean
  conditions: Condition[]
  actions: Action[]
}

export interface Condition {
  c: string
  p?: string[]
  counter?: number // Extra property seen on StartTurn
}

export interface Action {
  a: string
  p?: string[]
  break?: boolean
  /** Shipped files carry "" here; generated actions use it to mark themselves (src/lib/hero-start-items.ts). */
  comment?: string
  /** Editor-only: the squad has exactly this many creatures (spawn-squad actions). Turned into a generated squad template and a value
   *  by cleanAction; never written to a game file (src/lib/squad-units.ts). */
  units?: number
}

// ─── Selection state ────────────────────────────────────────────────────────────

export type SelectionType =
  | 'counter'
  | 'interruption'
  | 'quest'
  | 'subquest'
  | 'trigger'
  | null
