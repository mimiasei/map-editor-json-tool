import type { Action } from '@/types/scenario'
import { ACTION_REGISTRY } from '@/schema/actions'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { resolveCastleFaction, getBuildingOptions, getBuildingLevelNames } from '@/lib/building-options'
import { useMemo, useState } from 'react'
import type { ParamDef } from '@/schema/conditions'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { MapPin, Trash2, ExternalLink, Copy } from '@/components/ui/icons'
import PlayerSelect from '@/components/common/PlayerSelect'
import SidCombobox from '@/components/common/SidCombobox'
import DialogSidField from '@/components/common/DialogSidField'
import EntityCombobox from '@/components/common/EntityCombobox'
import { RANDOM_SQUAD_SID, defaultParamValues } from '@/lib/random-squad-template'
import MapEntityCombobox from '@/components/common/MapEntityCombobox'
import HelpTooltip from '@/components/ui/HelpTooltip'
import SquadUnitsField from '@/components/actions/SquadUnitsField'
import { estimateCounts, minUnits } from '@/lib/squad-units'
import ActionPickerDialog, { CUSTOM_ACTION_TYPE } from '@/components/actions/ActionPickerDialog'
import { getActionCategoryIcon } from '@/lib/trigger-visual'
import { useTooltips } from '@/hooks/useGuideData'
import { duplicateAction, definedEntityNames } from '@/lib/action-duplicate'
import { useDialogActionCascadeGuard } from '@/hooks/useDialogActionCascadeGuard'
import { useTranslation } from 'react-i18next'
import { enumOptionLabel } from '@/lib/game-labels'

/** Short values (node index, player, number, enum) keep their width; SID fields take the spare room. */
const FIXED_WIDTH = (p: ParamDef) => !!(p.nodeIndex || p.player || p.type === 'number' || p.type === 'enum')

interface Props {
  action: Action
  onChange: (action: Action) => void
  onRemove: () => void
  /** "Pick from map" button next to mapEntity/hero fields — see ConditionForm's
   *  identical prop for the full explanation. */
  onPickFromMap?: (paramIndex: number, kind: 'mapEntity' | 'hero' | 'node') => void
  /** Narrows the type dropdown to a documented-valid subset for this specific
   *  field (e.g. a dialog's restricted "Global" actions block) — the "Custom /
   *  unknown type" escape hatch stays available regardless, so an already-set
   *  type outside the filter is never made unrepresentable, just not offered
   *  as a fresh pick. */
  typeFilter?: (type: string) => boolean
  /** Shows a Duplicate button; receives an identical copy (entity names it creates are suffixed) for the caller to insert. */
  onDuplicate?: (copy: Action) => void
  /** Actions beside this one that are not yet in the scenario (a draft), so the copy's new names avoid theirs too. */
  siblingActions?: Action[]
  /** Offers "Units" for spawn-squad actions. Only where the zip is built from the scenario and dialogs (the generated squad template
   *  ships there); actions stored in the map's own objects have no such path. */
  allowUnits?: boolean
  /** A workflow template's setup form: only these parameters, no type selector, no Break flag. */
  presetParams?: number[]
  /** Parameters to mark as missing (red outline), used by the workflow setup form. */
  invalidParams?: number[]
}

export default function ActionForm({ action, onChange, onRemove, onPickFromMap, typeFilter, onDuplicate, siblingActions, allowUnits, presetParams, invalidParams }: Props) {
  const { t } = useTranslation()
  const def = ACTION_REGISTRY[action.a]
  const isCustom = !def
  const { openDialogEditor } = useScenarioStore()
  const cascadeGuard = useDialogActionCascadeGuard()
  const entities = useMapContextStore((s) => s.context?.entities)
  const scenario = useScenarioStore((s) => s.scenario)
  const placedObjects = useMapContextStore((s) => s.context?.placedObjects)
  const catalog = useCatalogStore((s) => s.catalog)
  const tooltips = useTooltips()
  const [pickerOpen, setPickerOpen] = useState(false)
  const entityCoordsMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of entities ?? []) {
      if (e.x !== undefined && e.z !== undefined) map.set(e.sid, t('shared.mapCoords', { x: e.x, z: e.z }))
    }
    return map
  }, [entities])

  const buildingSidIndex = def?.params.findIndex((p) => p.buildingSid) ?? -1
  const castleEntitySid =
    buildingSidIndex >= 0 ? (action.p ?? [])[buildingSidIndex + 2] : undefined
  const castleFaction = useMemo(
    () => resolveCastleFaction(placedObjects, castleEntitySid),
    [placedObjects, castleEntitySid],
  )
  const buildingOptions = useMemo(
    () => getBuildingOptions(catalog, castleFaction),
    [catalog, castleFaction],
  )
  const selectedBuildingSid = buildingSidIndex >= 0 ? (action.p ?? [])[buildingSidIndex] : undefined
  const buildingLevelNames = useMemo(
    () => getBuildingLevelNames(catalog, selectedBuildingSid, castleFaction),
    [catalog, selectedBuildingSid, castleFaction],
  )

  // The spawn actions' army value is optional: blank falls back to the chosen squad template's base value (see withSquadValue).
  const squadSidIndex = def?.params.findIndex((p) => p.squadSid) ?? -1
  const chosenSquad = squadSidIndex >= 0 ? catalog?.squadTemplates.find((tpl) => tpl.id === (action.p ?? [])[squadSidIndex]) : undefined

  const randomSquadEntries = useMemo(() => [{ id: RANDOM_SQUAD_SID, label: t('actions.actionForm.randomSquad') }], [t])

  const updateType = (type: string) => {
    if (type === CUSTOM_ACTION_TYPE) {
      onChange({ a: '', p: [] })
    } else {
      const newDef = ACTION_REGISTRY[type]
      onChange({ a: type, p: newDef ? defaultParamValues(newDef.params) : [] })
    }
  }

  const updateParam = (i: number, val: string) => {
    const p = [...(action.p ?? [])]
    p[i] = val
    const next: Action = { ...action, p }
    // A count belongs to the chosen squad: a new squad keeps it if it still fits, and "Random" has no template to count creatures in.
    if (i === squadSidIndex && action.units !== undefined) {
      const tpl = catalog?.squadTemplates.find((x) => x.id === val)
      if (tpl) next.units = Math.max(action.units, minUnits(tpl))
      else delete next.units
    }
    onChange(next)
  }

  const setUnits = (units: number | undefined) => {
    const next: Action = { ...action, units }
    if (units === undefined) delete next.units
    onChange(next)
  }

  const addParam = () => onChange({ ...action, p: [...(action.p ?? []), ''] })
  const removeParam = (i: number) =>
    onChange({ ...action, p: (action.p ?? []).filter((_, j) => j !== i) })

  const CategoryIcon = getActionCategoryIcon(def?.category ?? '')
  const blurb = def ? (tooltips.actions[def.type]?.summary ?? def.description) : ''

  return (
    <div className="rounded-md border border-border bg-card p-3 space-y-3">
      {/* Type selector */}
      {!presetParams && (
      <div className="flex items-start gap-2">
        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-1">
            <Label className="text-xs">{t('actions.actionForm.actionType')}</Label>
            {!isCustom && <HelpTooltip category="actions" id={action.a} />}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className={`flex min-w-0 items-center gap-3 rounded-md border border-input bg-background px-3 py-2 text-left transition-colors hover:bg-accent/50 ${isCustom ? 'w-72 shrink-0' : 'flex-1'}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <CategoryIcon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{def ? def.label : t('dialogs.dialogConditionForm.customUnknownType')}</span>
                {blurb && <span className="line-clamp-2 text-xs text-muted-foreground">{blurb}</span>}
              </span>
              <span className="shrink-0 rounded-md bg-muted px-2.5 py-1 text-xs font-medium">{t('actions.actionPicker.change')}</span>
            </button>
            <ActionPickerDialog
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              current={isCustom ? undefined : action.a}
              onPick={(type) => updateType(type)}
              typeFilter={typeFilter}
              allowCustom
            />
            {isCustom && (
              <Input
                value={action.a}
                onChange={(e) => onChange({ ...action, a: e.target.value })}
                placeholder={t('dialogs.dialogConditionForm.typeString')}
                className="flex-1"
              />
            )}
          </div>
        </div>
        {onDuplicate && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 mt-4 text-muted-foreground hover:text-primary"
            onClick={() => {
              const taken = definedEntityNames(scenario)
              for (const e of entities ?? []) taken.add(e.sid)
              for (const a of [action, ...(siblingActions ?? [])]) {
                ACTION_REGISTRY[a.a]?.params.forEach((param, i) => {
                  if (param.defines && a.p?.[i]) taken.add(a.p[i])
                })
              }
              onDuplicate(duplicateAction(action, taken))
            }}
            title={t('actions.actionForm.duplicateAction')}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 mt-4 text-muted-foreground hover:text-destructive"
          onClick={() => {
            if (cascadeGuard(action)) onRemove()
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      )}

      {/* Known params */}
      {def && def.params.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {def.params.map((param, i) => {
            if (presetParams && !presetParams.includes(i)) return null
            const valueIndex = def.params.findIndex((x) => x.squadValue)
            // In Units mode the count replaces the strength value, and scaling by difficulty is off so the count stays exact.
            if (action.units !== undefined && i === valueIndex + 1) return null
            if (allowUnits && param.squadValue && chosenSquad) {
              return (
                <SquadUnitsField
                  key={i}
                  template={chosenSquad}
                  creatures={catalog?.creatures ?? []}
                  units={action.units}
                  onUnits={setUnits}
                  strengthInput={
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <Label className="text-xs">{param.label}</Label>
                        <HelpTooltip category="actions" id={action.a} paramIndex={i} />
                      </div>
                      <Input
                        type="number"
                        value={(action.p ?? [])[i] ?? ''}
                        onChange={(e) => updateParam(i, e.target.value)}
                        placeholder={t('actions.actionForm.squadValueDefault', { value: chosenSquad.requiredValue })}
                      />
                      <span className="text-[10px] text-muted-foreground">
                        {t('actions.actionForm.squadValueRange', { min: chosenSquad.requiredValue, max: chosenSquad.maxValue })}
                      </span>
                      {(() => {
                        const counts = estimateCounts(chosenSquad, Number((action.p ?? [])[i]), catalog?.creatures ?? [])
                        if (!counts) return null
                        const scaled = (action.p ?? [])[i + 1] !== 'false'
                        return (
                          <div className="space-y-1.5 rounded-md border border-border bg-background p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold">{t('actions.squadUnits.exampleTitle')}</span>
                              <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-500">{t('actions.squadUnits.estimate')}</span>
                            </div>
                            {counts.map((c) => (
                              <div key={c.sid} className="text-sm">
                                <span className="font-semibold tabular-nums">{`≈ ${c.count}`}</span>{` × ${c.name}`}
                              </div>
                            ))}
                            {scaled && <p className="text-[11px] text-muted-foreground">{t('actions.squadUnits.exampleScaled')}</p>}
                          </div>
                        )
                      })()}
                    </div>
                  }
                />
              )
            }
            const isBuildingLevelParam = buildingSidIndex >= 0 && i === buildingSidIndex + 1
            const buildingLevelOptions =
              isBuildingLevelParam && buildingLevelNames.length > 0
                ? buildingLevelNames.map((name, idx) => ({ value: String(idx + 1), label: name }))
                : undefined
            return (
            <div key={i} className={`space-y-1 min-w-[160px] basis-40 ${FIXED_WIDTH(param) ? 'grow-0' : 'grow'}${invalidParams?.includes(i) ? ' rounded-md p-1.5 ring-1 ring-destructive' : ''}`}>
              <div className="flex items-center gap-1">
                <Label className="text-xs">{param.label}</Label>
                <HelpTooltip category="actions" id={action.a} paramIndex={i} />
              </div>
              {param.player ? (
                <PlayerSelect value={(action.p ?? [])[i] ?? ''} onChange={(v) => updateParam(i, v)} placeholder={param.hint} />
              ) : param.buildingSid && buildingOptions.length > 0 ? (
                <Select
                  value={(action.p ?? [])[i] ?? ''}
                  onValueChange={(v) => updateParam(i, v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={param.hint} />
                  </SelectTrigger>
                  <SelectContent>
                    {buildingOptions.map((b) => (
                      <SelectItem key={b.sid} value={b.sid}>
                        {b.levelNames[0] ?? b.sid}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : buildingLevelOptions ? (
                <Select
                  value={(action.p ?? [])[i] ?? ''}
                  onValueChange={(v) => updateParam(i, v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={param.hint} />
                  </SelectTrigger>
                  <SelectContent>
                    {buildingLevelOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.value} – {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : param.type === 'enum' && param.options ? (
                <Select
                  value={(action.p ?? [])[i] ?? ''}
                  onValueChange={(v) => updateParam(i, v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={param.hint} />
                  </SelectTrigger>
                  <SelectContent>
                    {param.options.map((o) => (
                      <SelectItem key={o} value={o}>
                        {enumOptionLabel(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : param.squadSid ? (
                <EntityCombobox
                  value={(action.p ?? [])[i] ?? ''}
                  onChange={(v) => updateParam(i, v)}
                  category="squadTemplate"
                  placeholder={param.hint}
                  extraEntries={randomSquadEntries}
                />
              ) : param.ref === 'dialog' ? (
                <DialogSidField
                  value={(action.p ?? [])[i] ?? ''}
                  onChange={(v) => updateParam(i, v)}
                  placeholder={param.hint}
                />
              ) : param.ref ? (
                <SidCombobox
                  value={(action.p ?? [])[i] ?? ''}
                  onChange={(v) => updateParam(i, v)}
                  refType={param.ref}
                  placeholder={param.hint}
                />
              ) : param.mapEntity && !param.defines ? (
                <>
                  <div className="flex items-center gap-1">
                    <div className="flex-1 min-w-0">
                      <MapEntityCombobox
                        value={(action.p ?? [])[i] ?? ''}
                        onChange={(v) => updateParam(i, v)}
                        placeholder={param.hint}
                      />
                    </div>
                    {onPickFromMap && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        title={t('common.mapEntityPickField.pickFromMap')}
                        onClick={() => onPickFromMap(i, 'mapEntity')}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  {(() => {
                    const coords = entityCoordsMap.get((action.p ?? [])[i] ?? '')
                    return coords ? (
                      <span className="text-[10px] text-muted-foreground">{coords}</span>
                    ) : null
                  })()}
                </>
              ) : param.entity ? (
                <div className="flex items-center gap-1">
                  <div className="flex-1 min-w-0">
                    <EntityCombobox
                      value={(action.p ?? [])[i] ?? ''}
                      onChange={(v) => updateParam(i, v)}
                      category={param.entity}
                      placeholder={param.hint}
                    />
                  </div>
                  {param.entity === 'hero' && onPickFromMap && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      title={t('actions.actionForm.pickAHeroSpawnerFrom')}
                      onClick={() => onPickFromMap(i, 'hero')}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ) : param.nodeIndex ? (
                <div className="flex items-center gap-1">
                  <Input
                    type="text"
                    value={(action.p ?? [])[i] ?? ''}
                    onChange={(e) => updateParam(i, e.target.value)}
                    placeholder={param.hint}
                    className="flex-1 min-w-0"
                  />
                  {onPickFromMap && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      title={t('actions.actionForm.pickANodeFromThe')}
                      onClick={() => onPickFromMap(i, 'node')}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ) : (
                <Input
                  type={param.type === 'number' ? 'number' : 'text'}
                  value={(action.p ?? [])[i] ?? ''}
                  onChange={(e) => updateParam(i, e.target.value)}
                  placeholder={
                    param.squadValue && chosenSquad
                      ? t('actions.actionForm.squadValueDefault', { value: chosenSquad.requiredValue })
                      : param.hint
                  }
                />
              )}
              {param.squadValue && chosenSquad && (
                <span className="text-[10px] text-muted-foreground">
                  {t('actions.actionForm.squadValueRange', { min: chosenSquad.requiredValue, max: chosenSquad.maxValue })}
                </span>
              )}
              {/* "Edit dialog →" button shown next to any populated dialog-ref param */}
              {param.ref === 'dialog' && (action.p ?? [])[i] && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-center gap-1.5"
                  onClick={() => openDialogEditor((action.p ?? [])[i])}
                >
                  <ExternalLink className="h-4 w-4" />
                  {t('actions.actionForm.editDialog')}
                </Button>
              )}
            </div>
            )
          })}
        </div>
      )}

      {/* Custom: raw params */}
      {isCustom && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs">{t('dialogs.dialogConditionForm.parametersP')}</Label>
            <button
              className="text-xs text-primary hover:underline"
              onClick={addParam}
            >
              {t('dialogs.dialogConditionForm.addParam')}
            </button>
          </div>
          {(action.p ?? []).map((val, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={val}
                onChange={(e) => updateParam(i, e.target.value)}
                placeholder={t('shared.paramN', { n: i + 1 })}
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-muted-foreground hover:text-destructive"
                onClick={() => removeParam(i)}
              >
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Break flag */}
      {!presetParams && (
      <label className="flex items-center gap-2 cursor-pointer">
        <Checkbox
          checked={action.break ?? false}
          onCheckedChange={(checked) =>
            onChange({ ...action, break: checked === true ? true : undefined })
          }
        />
        <span className="text-xs">
          {t('actions.actionForm.breakStopExecutingSubsequentActions')}
        </span>
      </label>
      )}
    </div>
  )
}
