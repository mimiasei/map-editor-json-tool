// ─── An intro and a goal quest for a planned map (issue #332) ──────────────────────
// A story made with the Story Builder's own generator, shaped by how the plan says the map is won:
//   capture: intro, "capture the goal town", finale with victory;
//   defeat:  intro, "defeat the guards" (SquadKill on the tagged squad), finale with victory;
//   hero:    like defeat, but the quest watches the enemy hero with HeroKill (fires when that hero is removed: defeat, retreat or surrender).
// The texts come from the text service when it is ready (English, the base language) and from the built-in phrases otherwise.
// Whether the finale's victory works in the game is one of the Story Builder's open assumptions (see CLAUDE.md). Not played in the game.

import { buildStory, validateStoryDef, validateStoryInput } from '@/lib/stories/build'
import { generateTexts, textWriterReady, writeRequest } from '@/lib/text-writer'
import { useScenarioStore } from '@/store/useScenarioStore'
import type { StoryDef, StoryInput } from '@/types/story'
import type { GoalTarget } from './plan-dress'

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
    beats: [{ kind: 'intro' }, { kind: goal.kind === 'capture' ? 'capture' : 'defeat', slot: 'goal' }, { kind: 'finale', victory: true, endings: [{}] }],
    notes: [
      note(description),
      note(goal.kind === 'defeat' ? `The goal is to defeat the guards of ${goal.name}.` : goal.kind === 'hero' ? `The goal is to defeat the enemy hero ${goal.name}.` : `The goal is to take ${goal.name}.`),
      note(goal.kind === 'hero' ? `${goal.name} is defeated and the land is free. ${description}` : `${goal.name} has fallen and the land is free. ${description}`),
    ],
  }
}

/** Adds the story to the open project. Returns a line for the log, or throws when the story cannot be built. */
export async function addPlanStory(args: { goal: GoalTarget & { sid: string }; description: string; title: string; mapName: string; seed: number }): Promise<string> {
  const def = planStoryDef(args.goal, args.description, args.title)
  const input: StoryInput = { slots: { goal: [args.goal.sid] }, tone: 'heroic', length: 'medium', seed: args.seed }
  const problems = [...validateStoryDef(def), ...validateStoryInput(def, input)]
  if (problems.length > 0) throw new Error(problems.join(' '))
  const st = useScenarioStore.getState()
  const built = buildStory(def, input, { mapName: args.mapName, entityNames: { [args.goal.sid]: args.goal.name } }, {
    quests: st.scenario.quests.map((q) => q.sid),
    counters: st.scenario.counters.map((c) => c.sid),
    interruptions: st.scenario.interruptions.map((i) => i.sid),
    dialogs: Object.keys(st.dialogs),
    tokens: Object.keys(st.localization),
  })
  if (args.goal.kind === 'hero') {
    // The Story Builder's defeat beat watches a squad (SquadKill); here the target is a hero.
    const quest = built.quests[1]
    const sub = quest.subQuests[0]
    sub.triggers[0].conditions = [{ c: 'HeroKill', p: [args.goal.sid] }]
    if (sub.name) built.localizationTokens[sub.name] = `Defeat ${args.goal.name}`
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
  for (const flow of built.dialogFlows) st.setDialogFlow(flow.id, flow)
  st.appendGeneratedStory({ quests: built.quests, counters: built.counters, interruptions: built.interruptions })
  const what = args.goal.kind === 'hero' ? `an intro and a quest to defeat the enemy hero ${args.goal.name}` : args.goal.kind === 'defeat' ? `an intro and a quest to defeat the guards of ${args.goal.name}` : `an intro and a quest to take ${args.goal.name}`
  return `Added ${what} (texts from ${source}).`
}
