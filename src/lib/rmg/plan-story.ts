// ─── An intro and a goal quest for a planned map (issue #332) ──────────────────────
// A story of three beats made with the Story Builder's own generator: an intro dialog, "capture the goal town", and a finale that ends the
// map in victory. The texts come from the text service when it is ready (English, the base language) and from the built-in phrases otherwise.
// Whether the finale's victory works in the game is one of the Story Builder's open assumptions (see CLAUDE.md). Not played in the game.

import { buildStory, validateStoryDef, validateStoryInput } from '@/lib/stories/build'
import { generateTexts, textWriterReady, writeRequest } from '@/lib/text-writer'
import { useScenarioStore } from '@/store/useScenarioStore'
import type { StoryDef, StoryInput } from '@/types/story'
import type { GoalTown } from './plan-dress'

const NOTE_MAX = 180

/** Cut at a word so a note never ends mid-sentence-fragment. */
function note(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= NOTE_MAX ? flat : flat.slice(0, NOTE_MAX).replace(/\s+\S*$/, '')
}

export function planStoryDef(goal: GoalTown, description: string, title: string): StoryDef {
  return {
    id: 'plan',
    title,
    blurb: '',
    tone: 'heroic',
    slots: [{ id: 'goal', label: 'Goal town', cardinality: 'one', min: 1, entityKind: 'town' }],
    variables: [],
    beats: [{ kind: 'intro' }, { kind: 'capture', slot: 'goal' }, { kind: 'finale', victory: true, endings: [{}] }],
    notes: [note(description), note(`The goal is to take ${goal.name}.`), note(`${goal.name} has fallen and the land is free. ${description}`)],
  }
}

/** Adds the story to the open project. Returns a line for the log, or throws when the story cannot be built. */
export async function addPlanStory(args: { goal: GoalTown; description: string; title: string; mapName: string; seed: number }): Promise<string> {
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
  return `Added an intro and a quest to take ${args.goal.name} (texts from ${source}).`
}
