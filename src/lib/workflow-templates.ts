// Workflow templates (designed in Figma, screen L of "TSE – Template dialogs redesign"): a ready-made set of actions that is inserted where the
// user pressed "Add action". The dialog and its text already exist, so a template never asks for text; it only fills in action parameters and
// links the names the actions share (the squad name that the spawn creates and the attack uses).
//
// Only "attackAfterLine" is based on something played in the game (2026-12-21, map "replies"): an InitiateAttack in the same slide as the line
// starts the battle at once and hides the text, while the same action in a text-less end slide (`invokeOnlyActions`, as in the official guide's
// example) fires after the player closes the line. The other templates are plain compositions of single actions and are untested.

import type { Action } from '@/types/scenario'
import { useScenarioStore } from '@/store/useScenarioStore'
import { mapNameSnakeCase } from '@/lib/zip-export'

export type WorkflowTemplateId = 'attackAfterLine' | 'rewardOnClose' | 'revealGuard' | 'panAndReturn'
export type WorkflowTiming = 'close' | 'now'

export interface WorkflowResult {
  /** Goes into the list the user pressed "Add action" in. */
  actions: Action[]
  /** Goes into the slide's "when this slide closes" list (dialogs only). */
  onClose: Action[]
  /** The opening actions of a new text-less end slide that follows the slide (dialogs only). */
  endSlide: Action[]
}

export interface WorkflowTemplate {
  id: WorkflowTemplateId
  /** Part of the generated squad name. */
  namePrefix: string
  /** The actions the setup form edits. `name` is the generated squad name, so a spawn can start with one. */
  draft: (name: string) => Action[]
  /** Per draft action, the parameter indexes the form shows. */
  expose: number[][]
  /** Offers the "Start the attack" choice. */
  hasTiming?: boolean
  build: (draft: Action[], timing: WorkflowTiming) => WorkflowResult
}

const SPAWN_EXPOSE = [0, 1, 2, 4]
const spawnDraft = (name: string): Action => ({ a: 'SpawnSquad', p: ['', '', '', '', name] })

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'attackAfterLine',
    namePrefix: 'ambush',
    hasTiming: true,
    draft: (name) => [spawnDraft(name)],
    expose: [SPAWN_EXPOSE],
    build: ([spawn], timing) => {
      const attack: Action = { a: 'InitiateAttack', p: [spawn.p?.[4] ?? ''] }
      return timing === 'close'
        ? { actions: [spawn], onClose: [], endSlide: [attack] }
        : { actions: [spawn, attack], onClose: [], endSlide: [] }
    },
  },
  {
    id: 'rewardOnClose',
    namePrefix: 'reward',
    draft: () => [{ a: 'GiveRes', p: ['gold', ''] }],
    expose: [[0, 1]],
    build: ([give]) => ({ actions: [], onClose: [give], endSlide: [] }),
  },
  {
    id: 'revealGuard',
    namePrefix: 'guard',
    draft: (name) => [spawnDraft(name), { a: 'RevealFogOfWar', p: ['', '3'] }],
    expose: [SPAWN_EXPOSE, [1]],
    build: ([spawn, reveal]) => {
      const node = spawn.p?.[1] ?? ''
      return {
        actions: [spawn, { a: 'RevealFogOfWar', p: [node, reveal.p?.[1] ?? '3'] }, { a: 'MoveCamera', p: [node] }],
        onClose: [],
        endSlide: [],
      }
    },
  },
  {
    id: 'panAndReturn',
    namePrefix: 'pan',
    draft: () => [{ a: 'MoveCamera', p: [''] }],
    expose: [[0]],
    build: ([camera]) => ({ actions: [camera], onClose: [{ a: 'MoveCameraToSelectHero', p: [] }], endSlide: [] }),
  },
]

export const getWorkflowTemplate = (id: WorkflowTemplateId): WorkflowTemplate => WORKFLOW_TEMPLATES.find((t) => t.id === id)!

export const defaultTiming = (template: WorkflowTemplate): WorkflowTiming => (template.hasTiming ? 'close' : 'now')

/** Needs a dialog slide: it writes close actions or adds an end slide, so a quest trigger or interruption cannot take it. */
export function needsSlide(template: WorkflowTemplate, timing: WorkflowTiming): boolean {
  const r = template.build(template.draft(''), timing)
  return r.onClose.length > 0 || r.endSlide.length > 0
}

/** Map prefix plus random characters, like the other generated sids. */
export function workflowName(prefix: string): string {
  const snake = mapNameSnakeCase(useScenarioStore.getState().mapName)
  return `${snake}_${prefix}_${Math.random().toString(36).slice(2, 7)}`
}
