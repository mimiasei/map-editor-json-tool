// ─── An intro and a goal quest for a planned map (issue #332) ──────────────────────
// A story made with the Story Builder's own generator, shaped by how the plan says the map is won:
//   capture: intro, "capture the goal town", finale with victory;
//   defeat:  intro, "defeat the guards" (SquadKill on the tagged squad), finale with victory;
//   hero:    like defeat, but the quest watches the enemy hero with HeroKill (fires when that hero is removed: defeat, retreat or surrender).
// The texts come from the text service when it is ready (English, the base language) and from the built-in phrases otherwise.
// Whether the finale's victory works in the game is one of the Story Builder's open assumptions (see CLAUDE.md). Not played in the game.

import { buildStory, validateStoryDef, validateStoryInput } from '@/lib/stories/build'
import { generateTexts, textWriterReady, translateRequest, writeRequest } from '@/lib/text-writer'
import { languageLabel } from '@/lib/languages'
import { useScenarioStore } from '@/store/useScenarioStore'
import type { StoryDef, StoryInput } from '@/types/story'
import { draftToStoryDef } from '@/lib/stories/import'
import type { GoalTarget, PlanDressResult, StoryBinding } from './plan-dress'
import type { StoryDraft } from '@/lib/text-writer'
import type { ZonePlan } from './zone-plan'
import { syncHeroItemsEverywhere } from '@/lib/hero-items-sync'
import { mapNameSnakeCase } from '@/lib/zip-export'

const NOTE_MAX = 180

/** Cut at a word so a note never ends mid-sentence-fragment. */
function note(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= NOTE_MAX ? flat : flat.slice(0, NOTE_MAX).replace(/\s+\S*$/, '')
}

export function planStoryDef(goal: GoalTarget, description: string, title: string): StoryDef {
  const base = { id: 'plan', title, blurb: '', tone: 'heroic' as const }
  const slotKind = goal.kind === 'capture' ? 'town' : 'squad'
  return {
    ...base,
    slots: [{ id: 'goal', label: goal.kind === 'capture' ? 'Goal town' : goal.kind === 'defeat' ? 'Goal guards' : 'Enemy hero', cardinality: 'one', min: 1, entityKind: slotKind }],
    variables: [],
    // With a hold time the game's City Hold rule gives the win, so the finale must not.
    beats: [{ kind: 'intro' }, { kind: goal.kind === 'capture' ? 'capture' : 'defeat', slot: 'goal' }, { kind: 'finale', victory: !(goal.holdDays && goal.holdDays > 0), endings: [{}] }],
    notes: [
      note(description),
      note(goal.kind === 'defeat' ? `The goal is to defeat the guards of ${goal.name}.` : goal.kind === 'hero' ? `The goal is to defeat the enemy hero ${goal.name}.` : `The goal is to take ${goal.name}.`),
      note(goal.kind === 'hero' ? `${goal.name} is defeated and the land is free. ${description}` : `${goal.name} has fallen and the land is free. ${description}`),
    ],
  }
}

/**
 * An intro and nothing else, for a plan whose goal has no object a quest could point at ("enemies": the last player standing wins, which the game's Classic rule gives).
 * The finale gives no victory for the same reason, and the intro is the only dialog.
 */
export function planIntroDef(description: string, title: string): StoryDef {
  return {
    id: 'plan', title, blurb: '', tone: 'heroic',
    slots: [],
    variables: [],
    beats: [{ kind: 'intro' }, { kind: 'finale', victory: false, endings: [{}] }],
    notes: [note(description)],
  }
}

/** What addPlanStory did, for the log and for the "Map ready" report. */
export interface PlanStoryInfo {
  line: string
  kind: 'outline' | 'goal' | 'intro'
  /** Where the English texts came from. */
  source: 'service' | 'built-in'
  /** The extra language that was written besides English, or null. */
  extraLang: string | null
}

/** Adds the story to the open project. Returns a line for the log, or throws when the story cannot be built. */
export async function addPlanStory(args: {
  goal?: GoalTarget & { sid: string }
  /** The story the description asked for (quests, acts), tied to entities; used instead of the plain goal story when it builds. */
  story?: { draft: StoryDraft; binding: StoryBinding }
  description: string
  title: string
  mapName: string
  seed: number
  /** A game language id to write the texts in besides English (the base language every text keeps), or undefined. */
  textLang?: string
}): Promise<PlanStoryInfo> {
  const fromOutline = args.story ? draftToStoryDef(args.story.draft) : null
  const useOutline = fromOutline !== null && 'def' in fromOutline
  // No outline and no goal object (an "enemies" goal): the intro alone.
  const introOnly = !useOutline && !args.goal
  const goal = args.goal ?? { kind: 'capture' as const, sid: '', name: '' }
  const def: StoryDef = useOutline ? { ...fromOutline.def, id: 'plan' } : introOnly ? planIntroDef(args.description, args.title) : planStoryDef(goal, args.description, args.title)
  const slotPicks = useOutline && args.story ? args.story.binding.slots : introOnly ? {} : { goal: [goal.sid] }
  const entityNames = useOutline && args.story ? args.story.binding.names : { [goal.sid]: goal.name }
  const input: StoryInput = { slots: slotPicks, tone: def.tone, length: 'medium', seed: args.seed }
  const problems = [...validateStoryDef(def), ...validateStoryInput(def, input)]
  if (problems.length > 0) throw new Error(problems.join(' '))
  const st = useScenarioStore.getState()
  const built = buildStory(def, input, { mapName: args.mapName, entityNames }, {
    quests: st.scenario.quests.map((q) => q.sid),
    counters: st.scenario.counters.map((c) => c.sid),
    interruptions: st.scenario.interruptions.map((i) => i.sid),
    dialogs: Object.keys(st.dialogs),
    tokens: Object.keys(st.localization),
  })
  if (!useOutline && goal.kind === 'hero') {
    // The Story Builder's defeat beat watches a squad (SquadKill); here the target is a hero.
    const quest = built.quests[1]
    const sub = quest.subQuests[0]
    sub.triggers[0].conditions = [{ c: 'HeroKill', p: [goal.sid] }]
    if (sub.name) built.localizationTokens[sub.name] = `Defeat ${goal.name}`
  }
  if (introOnly) {
    // The Story Builder wants a finale, and the intro hands over to it on the next turn. With no goal quest the intro is all there is: an ending dialog on turn 2
    // would announce a win nobody has had. Verified with a scratch build: the finale's sids all contain `_q2_finale` or `_2_ending_`.
    const keep = (id: string) => !id.includes('_q2_finale') && !id.includes('_2_ending_')
    built.quests = built.quests.slice(0, 1)
    for (const sub of built.quests[0].subQuests) for (const trigger of sub.triggers) trigger.actions = trigger.actions.filter((a) => a.a !== 'NextQuest')
    built.dialogFlows = built.dialogFlows.filter((f) => keep(f.id))
    built.textSpecs = built.textSpecs.filter((s) => keep(s.id))
    built.localizationTokens = Object.fromEntries(Object.entries(built.localizationTokens).filter(([k]) => keep(k)))
  }
  let tokens = built.localizationTokens
  let source = 'built-in phrases'
  if (await textWriterReady()) {
    try {
      tokens = { ...tokens, ...(await generateTexts(built.textSpecs.map((s) => writeRequest(s, 'english')))) }
      source = 'the text service'
    } catch {
      // the built-in phrases already in `tokens` stand in
    }
  }
  st.setLocalizationBatch(tokens)
  // The other language is translated from the English base, as the Story Builder does; a failure leaves English only.
  let langNote = ''
  let extraLang: string | null = null
  if (args.textLang && args.textLang !== 'english' && source === 'the text service') {
    try {
      st.setTranslationBatch(args.textLang, await generateTexts(built.textSpecs.map((s) => translateRequest(s, 'english', args.textLang!, tokens[s.id]))))
      extraLang = args.textLang
      langNote = ` Also written in ${languageLabel(args.textLang)}.`
    } catch {
      langNote = ` The ${languageLabel(args.textLang)} texts could not be written; the story is in English.`
    }
  } else if (args.textLang && args.textLang !== 'english') {
    langNote = ` The ${languageLabel(args.textLang)} texts need the text service; the story is in English.`
  }
  for (const flow of built.dialogFlows) st.setDialogFlow(flow.id, flow)
  st.appendGeneratedStory({ quests: built.quests, counters: built.counters, interruptions: built.interruptions })
  const what = useOutline
    ? `a story with ${def.beats.length} beats from your description`
    : introOnly ? 'an intro (the goal has no town, guards or hero for a quest to point at)'
    : goal.kind === 'hero' ? `an intro and a quest to defeat the enemy hero ${goal.name}` : goal.kind === 'defeat' ? `an intro and a quest to defeat the guards of ${goal.name}` : `an intro and a quest to take ${goal.name}`
  return { line: `Added ${what} (texts from ${source}).${langNote}`, kind: useOutline ? 'outline' : introOnly ? 'intro' : 'goal', source: source === 'the text service' ? 'service' : 'built-in', extraLang }
}

/**
 * What a dressed plan adds to the open project, once its map is the open one: the towns' and heroes' name texts, the custom heroes, the custom items (and the quest that
 * gives them) and, when asked for, the story. Returns the log lines, and the reason when the story could not be added.
 */
export async function registerPlanResult(args: {
  dressed: PlanDressResult | null
  plan: ZonePlan
  description: string
  withStory: boolean
  textLang: string
  mapName: string
  seed: number
}): Promise<{ logs: string[]; storyError?: string; story?: PlanStoryInfo }> {
  const { dressed, plan } = args
  const logs: string[] = []
  let story: PlanStoryInfo | undefined
  if (dressed) {
    const project = useScenarioStore.getState()
    project.setLocalizationBatch(dressed.tokens)
    for (const hero of dressed.customHeroes) project.setCustomHero(hero.heroSid, hero)
    for (const artifact of dressed.customArtifacts) project.setCustomArtifact(artifact.id, artifact)
    // the starting items become the managed quest that gives them on the first turn
    if (dressed.customArtifacts.length > 0) syncHeroItemsEverywhere()
    // monsters that arrive every week: one hidden quest, a trigger per week that spawns that week's squads (StartWeek with a count, SpawnSquad)
    if (dressed.weeklyMonsters && dressed.weeklyMonsters.length > 0) {
      const taken = new Set(useScenarioStore.getState().scenario.quests.map((q) => q.sid))
      const base = `${mapNameSnakeCase(args.mapName)}_weekly_monsters`
      let sid = base
      for (let i = 2; taken.has(sid); i++) sid = `${base}_${i}`
      const count = dressed.weeklyMonsters.reduce((n, w) => n + w.length, 0)
      useScenarioStore.getState().appendGeneratedStory({
        quests: [{
          sid,
          activeOnStart: true,
          hidden: true,
          comment: 'Generated from the description: monsters that arrive every week.',
          subQuests: [{
            sid: `${sid}_spawn`,
            activeOnStart: true,
            triggers: dressed.weeklyMonsters.map((squads, week) => ({
              conditionsLogic: 'And' as const,
              repeat: false,
              conditions: [{ c: 'StartWeek', p: [], counter: week + 1 }],
              actions: squads.map((s) => ({ a: 'SpawnSquad', p: [s.squad, String(s.node), String(s.value), 'true'] })),
            })),
          }],
        }],
        counters: [],
        interruptions: [],
      })
      logs.push(`Added a quest that spawns ${count} monster squads over ${dressed.weeklyMonsters.length} weeks.`)
    }
  }
  const outline = plan.story && dressed?.storyBinding ? { draft: plan.story, binding: dressed.storyBinding } : undefined
  if (args.withStory) {
    try {
      story = await addPlanStory({ goal: dressed?.goal?.sid ? { ...dressed.goal, sid: dressed.goal.sid } : undefined, story: outline, description: args.description, title: plan.title, mapName: args.mapName, seed: args.seed, textLang: args.textLang })
      logs.push(story.line)
    } catch (e) {
      return { logs, storyError: e instanceof Error ? e.message : String(e) }
    }
  }
  return { logs, story }
}
