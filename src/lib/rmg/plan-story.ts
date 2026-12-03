// ─── An intro and a goal quest for a planned map (issue #332) ──────────────────────
// A story made with the Story Builder's own generator, shaped by how the plan says the map is won:
//   capture: intro, "capture the goal town", finale with victory;
//   defeat:  intro, "defeat the guards" (SquadKill on the tagged squad), finale with victory;
//   hero:    the map's own win condition decides; the story is only the intro quest (the finale and its victory are left out).
// The texts come from the text service when it is ready (English, the base language) and from the built-in phrases otherwise.
// Whether the finale's victory works in the game is one of the Story Builder's open assumptions (see CLAUDE.md). Not played in the game.

import { buildStory, validateStoryDef, validateStoryInput } from '@/lib/stories/build'
import { generateTexts, textWriterReady, writeRequest } from '@/lib/text-writer'
import { useScenarioStore } from '@/store/useScenarioStore'
import type { DialogFlow } from '@/types/dialog'
import type { GeneratedStory, StoryDef, StoryInput } from '@/types/story'
import type { GoalTarget } from './plan-dress'

const NOTE_MAX = 180

/** Cut at a word so a note never ends mid-sentence-fragment. */
function note(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= NOTE_MAX ? flat : flat.slice(0, NOTE_MAX).replace(/\s+\S*$/, '')
}

export function planStoryDef(goal: GoalTarget, description: string, title: string): StoryDef {
  const base = { id: 'plan', title, blurb: '', tone: 'heroic' as const }
  if (goal.kind === 'hero') {
    // The Story Builder wants a finale last; it is built and then dropped (see `introOnly`).
    return {
      ...base,
      slots: [],
      variables: [],
      beats: [{ kind: 'intro' }, { kind: 'finale', victory: false, endings: [{}] }],
      notes: [note(description), undefined],
    }
  }
  const slotKind = goal.kind === 'defeat' ? 'squad' : 'town'
  return {
    ...base,
    slots: [{ id: 'goal', label: goal.kind === 'defeat' ? 'Goal guards' : 'Goal town', cardinality: 'one', min: 1, entityKind: slotKind }],
    variables: [],
    beats: [{ kind: 'intro' }, { kind: goal.kind === 'defeat' ? 'defeat' : 'capture', slot: 'goal' }, { kind: 'finale', victory: true, endings: [{}] }],
    notes: [
      note(description),
      note(goal.kind === 'defeat' ? `The goal is to defeat the guards of ${goal.name}.` : `The goal is to take ${goal.name}.`),
      note(`${goal.name} has fallen and the land is free. ${description}`),
    ],
  }
}

/** The first quest alone: no follow-up quest, no finale dialog, only the tokens the intro uses. */
function introOnly(built: GeneratedStory): GeneratedStory {
  const quest = built.quests[0]
  const flow = built.dialogFlows[0] as DialogFlow
  const used = new Set<string>([quest.name, quest.desc, ...quest.subQuests.map((s) => s.name), ...flow.slides.map((s) => s.text)].filter((x): x is string => !!x))
  return {
    ...built,
    quests: [{ ...quest, subQuests: quest.subQuests.map((sq) => ({ ...sq, triggers: sq.triggers.map((t) => ({ ...t, actions: t.actions.filter((a) => a.a !== 'NextQuest') })) })) }],
    dialogFlows: [flow],
    localizationTokens: Object.fromEntries(Object.entries(built.localizationTokens).filter(([sid]) => used.has(sid))),
    textSpecs: built.textSpecs.filter((s) => used.has(s.id)),
  }
}

/** Adds the story to the open project. Returns a line for the log, or throws when the story cannot be built. */
export async function addPlanStory(args: { goal: GoalTarget; description: string; title: string; mapName: string; seed: number }): Promise<string> {
  const def = planStoryDef(args.goal, args.description, args.title)
  const input: StoryInput = { slots: args.goal.sid ? { goal: [args.goal.sid] } : {}, tone: 'heroic', length: 'medium', seed: args.seed }
  const problems = [...validateStoryDef(def), ...validateStoryInput(def, input)]
  if (problems.length > 0) throw new Error(problems.join(' '))
  const st = useScenarioStore.getState()
  let built = buildStory(def, input, { mapName: args.mapName, entityNames: args.goal.sid ? { [args.goal.sid]: args.goal.name } : {} }, {
    quests: st.scenario.quests.map((q) => q.sid),
    counters: st.scenario.counters.map((c) => c.sid),
    interruptions: st.scenario.interruptions.map((i) => i.sid),
    dialogs: Object.keys(st.dialogs),
    tokens: Object.keys(st.localization),
  })
  if (args.goal.kind === 'hero') built = introOnly(built)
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
  for (const flow of built.dialogFlows) st.setDialogFlow(flow.id, flow)
  st.appendGeneratedStory({ quests: built.quests, counters: built.counters, interruptions: built.interruptions })
  const what = args.goal.kind === 'hero' ? `an intro (the win condition is defeating the enemy hero ${args.goal.name})` : args.goal.kind === 'defeat' ? `an intro and a quest to defeat the guards of ${args.goal.name}` : `an intro and a quest to take ${args.goal.name}`
  return `Added ${what} (texts from ${source}).`
}
