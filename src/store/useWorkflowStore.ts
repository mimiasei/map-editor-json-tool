// The open workflow-template dialog lives in a store, not in the component: picking a node on the map hides the dialog editor (and the list
// that holds the button), and the draft has to be there when it comes back. `owner` says which action list the dialog belongs to.

import { create } from 'zustand'
import type { Action } from '@/types/scenario'
import {
  defaultTiming,
  getWorkflowTemplate,
  workflowName,
  WORKFLOW_TEMPLATES,
  type WorkflowTemplateId,
  type WorkflowTiming,
} from '@/lib/workflow-templates'

interface WorkflowState {
  owner: string | null
  templateId: WorkflowTemplateId
  drafts: Action[]
  timing: WorkflowTiming
  open: (owner: string, id?: WorkflowTemplateId) => void
  close: () => void
  select: (id: WorkflowTemplateId) => void
  setDraft: (index: number, action: Action) => void
  setTiming: (timing: WorkflowTiming) => void
}

function fresh(id: WorkflowTemplateId) {
  const template = getWorkflowTemplate(id)
  return { templateId: id, drafts: template.draft(workflowName(template.namePrefix)), timing: defaultTiming(template) }
}

export const useWorkflowStore = create<WorkflowState>((set) => ({
  owner: null,
  ...fresh(WORKFLOW_TEMPLATES[0].id),
  open: (owner, id) => set({ owner, ...fresh(id ?? WORKFLOW_TEMPLATES[0].id) }),
  close: () => set({ owner: null }),
  select: (id) => set(fresh(id)),
  setDraft: (index, action) => set((s) => ({ drafts: s.drafts.map((d, i) => (i === index ? action : d)) })),
  setTiming: (timing) => set({ timing }),
}))
