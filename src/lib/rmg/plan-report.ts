// ─── What a plan actually created, for the "Map ready" panel of AI Map Setup ─────────────────────────────────────────────────────────
// The panel must show what is in the project now, not what the plan asked for: a slot that found nothing to point at, a story that failed or a hero the map had no city for
// leave no trace in the project, so every line here is read from what the run produced (the dressed map, and the quests/dialogs/texts that were not in the project before).

import { useScenarioStore } from '@/store/useScenarioStore'
import type { PlanDressResult } from './plan-dress'
import type { PlanStoryInfo } from './plan-story'
import type { PlanGoalKind, PlanRole, ZonePlan } from './zone-plan'

/** The sids the project held before the plan was registered, to tell what the plan added. */
export interface ProjectSnapshot {
  quests: Set<string>
  counters: Set<string>
  dialogs: Set<string>
  tokens: Set<string>
}

export function snapshotProject(): ProjectSnapshot {
  const st = useScenarioStore.getState()
  return {
    quests: new Set(st.scenario.quests.map((q) => q.sid)),
    counters: new Set(st.scenario.counters.map((c) => c.sid)),
    dialogs: new Set(Object.keys(st.dialogs)),
    tokens: new Set(Object.keys(st.localization)),
  }
}

export interface PlanReportDialog {
  id: string
  /** The text of each slide, in order (a slide with no text is left out). */
  texts: string[]
}

export interface PlanReport {
  zones: { name: string; role: PlanRole }[]
  heroes: string[]
  items: string[]
  guardsScaled: number
  goal: { kind: PlanGoalKind; name: string; holdDays?: number } | null
  weeklyMonsters: { weeks: number; squads: number } | null
  /** Titles of the quests the plan added (hidden helper quests are counted by their sid). */
  quests: string[]
  dialogs: PlanReportDialog[]
  /** Texts the plan added to the project: names, quest titles and dialog lines. */
  textCount: number
  textSource: PlanStoryInfo['source'] | null
  extraLang: string | null
  /** Wishes of the description that no field of the plan could express, and what the map could not give. */
  notIncluded: string[]
  storyError?: string
}

export function buildPlanReport(args: {
  plan: ZonePlan
  dressed: PlanDressResult
  guardsScaled: number
  before: ProjectSnapshot
  story?: PlanStoryInfo
  storyError?: string
}): PlanReport {
  const { plan, dressed, before } = args
  const st = useScenarioStore.getState()
  const text = (sid: unknown): string => (typeof sid === 'string' ? dressed.tokens[sid] ?? st.localization[sid] ?? '' : '')
  const newQuests = st.scenario.quests.filter((q) => !before.quests.has(q.sid))
  const newDialogs = Object.values(st.dialogs).filter((d) => !before.dialogs.has(d.id))
  return {
    zones: plan.zones.map((z) => ({ name: z.name, role: z.role })),
    heroes: dressed.customHeroes.map((h) => text(h.definition.name) || h.heroSid),
    items: dressed.customArtifacts.map((a) => text(a.template.name) || a.id),
    guardsScaled: args.guardsScaled,
    goal: dressed.goal ? { kind: dressed.goal.kind, name: dressed.goal.name, holdDays: dressed.goal.holdDays } : plan.goal.kind === 'enemies' ? { kind: 'enemies', name: '' } : null,
    weeklyMonsters: dressed.weeklyMonsters && dressed.weeklyMonsters.length > 0 ? { weeks: dressed.weeklyMonsters.length, squads: dressed.weeklyMonsters.reduce((n, w) => n + w.length, 0) } : null,
    quests: newQuests.map((q) => text(q.name) || q.sid),
    dialogs: newDialogs.map((d) => ({ id: d.id, texts: d.slides.map((s) => st.localization[s.text ?? ''] ?? '').filter((t) => t !== '') })),
    textCount: Object.keys(st.localization).filter((k) => !before.tokens.has(k)).length,
    textSource: args.story?.source ?? null,
    extraLang: args.story?.extraLang ?? null,
    notIncluded: [...(plan.ignored ?? []), ...dressed.notes],
    storyError: args.storyError,
  }
}
