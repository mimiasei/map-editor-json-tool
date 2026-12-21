import type { Action } from '@/types/scenario'
import ActionForm from './ActionForm'
import { Button } from '@/components/ui/button'
import { Plus, Sparkles } from '@/components/ui/icons'
import WorkflowTemplateDialog, { type WorkflowContext } from './WorkflowTemplateDialog'
import { useWorkflowStore } from '@/store/useWorkflowStore'
import { WORKFLOW_TEMPLATES, needsSlide } from '@/lib/workflow-templates'
import { ACTION_REGISTRY } from '@/schema/actions'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useTranslation } from 'react-i18next'

interface Props {
  actions: Action[]
  /** Appends a new action. Pass a specific action (e.g. a duplicate) to insert
   *  that instead of the caller's usual blank default. */
  onAdd: (action?: Action) => void
  onUpdate: (index: number, action: Action) => void
  onRemove: (index: number) => void
  /** Passed through to each ActionForm's type dropdown — see its own doc comment. */
  typeFilter?: (type: string) => boolean
  /** Offers "Workflow template…" (ready-made action sets). Left out where the list cannot take them, e.g. a dialog's Global lists. */
  workflow?: WorkflowContext
}

export default function ActionList({ actions, onAdd, onUpdate, onRemove, typeFilter, workflow }: Props) {
  const { t } = useTranslation()
  const workflowOwner = useWorkflowStore((s) => s.owner)
  const openWorkflow = useWorkflowStore((s) => s.open)
  const closeWorkflow = useWorkflowStore((s) => s.close)
  const requestPick = useViewBridgeStore((s) => s.requestPick)
  // Every list gets the "pick on the map" buttons, not only the ones whose owner wired it up (the dialog editor's lists had none).
  const pickFromMap = (i: number) => (paramIndex: number, kind: 'mapEntity' | 'hero' | 'node') => {
    const action = actions[i]
    requestPick({
      kind,
      label: ACTION_REGISTRY[action.a]?.params[paramIndex]?.label ?? 'value',
      onResolve: (value) => {
        const p = [...(action.p ?? [])]
        p[paramIndex] = value
        onUpdate(i, { ...action, p })
      },
    })
  }
  return (
    <div className="space-y-2">
      {actions.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('actions.actionList.noActionsDefined')}</p>
      )}
      {actions.map((action, i) => (
        <ActionForm
          key={i}
          action={action}
          onChange={(a) => onUpdate(i, a)}
          onRemove={() => onRemove(i)}
          typeFilter={typeFilter}
          onPickFromMap={pickFromMap(i)}
          siblingActions={actions}
          allowUnits
          onDuplicate={(copy) => onAdd(copy)}
        />
      ))}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => onAdd()} className="gap-1.5 text-xs">
          <Plus className="h-3 w-3" />
          {t('actions.actionList.addAction')}
        </Button>
        {workflow && (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => {
              // A list that cannot take a slide change starts on the first template it can take.
              const first = WORKFLOW_TEMPLATES.find((tpl) => workflow.inSlide || !needsSlide(tpl, tpl.hasTiming ? 'close' : 'now'))
              openWorkflow(workflow.key, first?.id)
            }}
          >
            <Sparkles className="h-3 w-3" />
            {t('actions.workflow.button')}
          </Button>
        )}
      </div>
      {workflow && <WorkflowTemplateDialog context={workflow} open={workflowOwner === workflow.key} onOpenChange={(o) => !o && closeWorkflow()} />}
    </div>
  )
}
