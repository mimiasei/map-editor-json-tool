import type { Condition } from '@/types/scenario'
import ConditionForm from './ConditionForm'
import { Button } from '@/components/ui/button'
import { Plus } from '@/components/ui/icons'
import { CONDITION_REGISTRY } from '@/schema/conditions'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useTranslation } from 'react-i18next'

interface Props {
  conditions: Condition[]
  onAdd: () => void
  onUpdate: (index: number, condition: Condition) => void
  onRemove: (index: number) => void
}

export default function ConditionList({ conditions, onAdd, onUpdate, onRemove }: Props) {
  const { t } = useTranslation()
  const requestPick = useViewBridgeStore((s) => s.requestPick)
  const pickFromMap = (i: number) => (paramIndex: number, kind: 'mapEntity' | 'hero' | 'node') => {
    const condition = conditions[i]
    requestPick({
      kind,
      label: CONDITION_REGISTRY[condition.c]?.params[paramIndex]?.label ?? 'value',
      onResolve: (value) => {
        const p = [...(condition.p ?? [])]
        p[paramIndex] = value
        onUpdate(i, { ...condition, p })
      },
    })
  }
  return (
    <div className="space-y-2">
      {conditions.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('conditions.conditionList.noConditionsTriggerFiresEvery')}</p>
      )}
      {conditions.map((condition, i) => (
        <ConditionForm
          key={i}
          condition={condition}
          onChange={(c) => onUpdate(i, c)}
          onRemove={() => onRemove(i)}
          onPickFromMap={pickFromMap(i)}
        />
      ))}
      <Button variant="outline" size="sm" onClick={onAdd} className="gap-1.5 text-xs">
        <Plus className="h-3 w-3" />
        {t('dialogs.dialogConditionList.addCondition')}
      </Button>
    </div>
  )
}
