import type { Action } from '@/types/scenario'
import ActionForm from './ActionForm'
import { Button } from '@/components/ui/button'
import { Plus } from '@/components/ui/icons'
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
}

export default function ActionList({ actions, onAdd, onUpdate, onRemove, typeFilter }: Props) {
  const { t } = useTranslation()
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
      </div>
    </div>
  )
}
