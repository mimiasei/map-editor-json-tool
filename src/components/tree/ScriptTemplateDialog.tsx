// ─── Script Template wizard (issue #149) ───────────────────────────────────────
// Two-step dialog: pick a template, then fill its object-picker slots and
// numeric params. Generated content (one hidden Quest, optionally some
// Counters) is MERGED into the current project via
// useScenarioStore.appendGeneratedContent — unlike TemplatePickerDialog
// (src/components/guides/), which replaces the whole project. Deliberately
// generic over SCRIPT_TEMPLATE_LIST so future templates (beyond Hut of the
// Magi) need no changes here — only a new entry in
// src/schema/script-templates.ts.

import { Fragment, useMemo, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowLeft, Castle, Coins, DoorOpen, Eye, Flag, HelpCircle, Landmark, Layers, MapPin, Search, Sparkles, Sun, Swords } from '@/components/ui/icons'
import type { ComponentType } from 'react'
import { cn } from '@/lib/utils'
import { SCRIPT_TEMPLATE_LIST } from '@/schema/script-templates'
import { WIN_CATEGORY } from '@/lib/script-templates/win-conditions'
import type { ScriptTemplateDef, ScriptTemplateInput } from '@/types/script-template'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import EntityPickerList from '@/components/common/EntityPickerList'
import { useTranslation } from 'react-i18next'
import { templateName, templateDescription, templateSlotLabel, templateSlotDescription, templateParamLabel, templateParamPlaceholder, templateCategory } from '@/lib/script-templates/template-display'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Display only: one icon per template, falling back to Layers for templates added later.
const TEMPLATE_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  'quest-giver': Sparkles,
  'seers-hut': Eye,
  sphinx: HelpCircle,
  'key-lock': DoorOpen,
  'hut-of-the-magi': Castle,
  'win-hold-city': Landmark,
  'win-capture-objects': Flag,
  'win-survive': Sun,
  'win-visit-object': MapPin,
  'win-defeat-squads': Swords,
  'win-gather-resources': Coins,
}

function emptyInput(template: ScriptTemplateDef): ScriptTemplateInput {
  return {
    slots: Object.fromEntries(template.slots.map((s) => [s.id, ['']])),
    params: Object.fromEntries((template.params ?? []).map((p) => [p.id, p.defaultValue])),
    fields: {},
  }
}

export default function ScriptTemplateDialog({ open, onOpenChange }: Props) {
  const { t, i18n } = useTranslation()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Highlighted in the list but not opened yet; Next (or a double click) opens it.
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [input, setInput] = useState<ScriptTemplateInput>({ slots: {}, params: {}, fields: {} })

  const mapContext = useMapContextStore((s) => s.context)
  const quests = useScenarioStore((s) => s.scenario.quests)
  const counters = useScenarioStore((s) => s.scenario.counters)
  const dialogs = useScenarioStore((s) => s.dialogs)
  const appendGeneratedContent = useScenarioStore((s) => s.appendGeneratedContent)
  const setDialogFlow = useScenarioStore((s) => s.setDialogFlow)
  const setLocalizationBatch = useScenarioStore((s) => s.setLocalizationBatch)
  const setCustomMapObject = useScenarioStore((s) => s.setCustomMapObject)

  const selectedTemplate = SCRIPT_TEMPLATE_LIST.find((tpl) => tpl.id === selectedId) ?? null

  // Picking on the Map Grid: hide this dialog (its state lives here, so it
  // survives being closed — onOpenChange, not handleClose, which resets it),
  // then reopen it once the pick is resolved or cancelled.
  const requestPick = useViewBridgeStore((s) => s.requestPick)
  const requestMapPick = (label: string, onPicked: (sid: string) => void) => {
    onOpenChange(false)
    requestPick({
      kind: 'mapEntity',
      label,
      onResolve: onPicked,
      onFinish: () => onOpenChange(true),
    })
  }

  const requestNodePick = (label: string, onPicked: (node: string) => void) => {
    onOpenChange(false)
    requestPick({
      kind: 'node',
      label,
      onResolve: onPicked,
      onFinish: () => onOpenChange(true),
    })
  }

  const handlePickTemplate = (template: ScriptTemplateDef) => {
    setSelectedId(template.id)
    setInput(emptyInput(template))
  }

  const handleBack = () => {
    setSelectedId(null)
    setPendingId(null)
    setInput({ slots: {}, params: {}, fields: {} })
  }

  const handleClose = (o: boolean) => {
    if (!o) handleBack()
    onOpenChange(o)
  }

  // Slot values as actually typed/picked (drop blank rows before validating —
  // a freshly-added-but-still-empty row shouldn't count as "0 picks" nor as
  // a real pick).
  const cleanedInput: ScriptTemplateInput = useMemo(
    () => ({
      slots: Object.fromEntries(
        Object.entries(input.slots).map(([k, v]) => [k, v.filter((s) => s.trim() !== '')]),
      ),
      params: input.params,
      fields: input.fields,
    }),
    [input],
  )

  const existingSids = useMemo(
    () => ({
      quests: quests.map((q) => q.sid),
      counters: counters.map((c) => c.sid),
      dialogs: Object.keys(dialogs),
    }),
    [quests, counters, dialogs],
  )

  const errors = useMemo(
    () => (selectedTemplate ? selectedTemplate.validate(cleanedInput, mapContext, existingSids) : []),
    // i18n.language: the messages are translated when they are made
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedTemplate, cleanedInput, mapContext, existingSids, i18n.language],
  )

  const previewResult = useMemo(() => {
    if (!selectedTemplate || errors.length > 0) return null
    return selectedTemplate.generate(cleanedInput, mapContext, existingSids)
  }, [selectedTemplate, mapContext, errors.length, cleanedInput, existingSids])

  const triggerCount =
    previewResult?.quest.subQuests.reduce((sum, sq) => sum + sq.triggers.length, 0) ?? 0
  const actionCount =
    previewResult?.quest.subQuests.reduce(
      (sum, sq) => sum + sq.triggers.reduce((s2, t) => s2 + t.actions.length, 0),
      0,
    ) ?? 0

  const handleGenerate = () => {
    if (!previewResult) return
    if (previewResult.localizationTokens && Object.keys(previewResult.localizationTokens).length > 0) {
      setLocalizationBatch(previewResult.localizationTokens)
    }
    if (previewResult.dialogFlow) {
      setDialogFlow(previewResult.dialogFlow.id, previewResult.dialogFlow)
    }
    for (const flow of previewResult.dialogFlows ?? []) setDialogFlow(flow.id, flow)
    // New custom objects join the project (they ship in the publish zip) and the object catalog, so the Map Grid knows them like the import does.
    const customObjects = previewResult.customMapObjects ?? []
    for (const custom of customObjects) setCustomMapObject(custom.id, custom)
    const catalog = useCatalogStore.getState().catalog
    if (catalog && customObjects.length > 0) {
      useCatalogStore.setState({
        catalog: {
          ...catalog,
          mapObjects: [...catalog.mapObjects, ...customObjects.flatMap((custom) => {
            const source = catalog.mapObjects.find((o) => o.id === custom.sourceObjectId)
            return source ? [{ ...source, id: custom.id, name: previewResult.localizationTokens?.[`${custom.id}_name`] ?? source.name, raw: custom.template }] : []
          })],
        },
      })
    }
    // The placements are one undo step: each object goes on its tile and gets the entity sid the quest refers to.
    if (previewResult.placements && previewResult.placements.length > 0) {
      const map = useMapDocumentStore.getState()
      map.applyEditsAsOne((apply) => {
        for (const place of previewResult.placements ?? []) {
          const id = apply({ kind: 'addObject', entityType: 0, sid: place.sid, node: place.node, rotation: place.rotation })
          if (id !== undefined) apply({ kind: 'assignEntitySid', entityType: 0, entityId: id, sid: place.entitySid })
        }
      })
    }
    appendGeneratedContent(previewResult.quest, previewResult.counters ?? [])
    handleClose(false)
  }

  const categories = useMemo(() => Array.from(new Set(SCRIPT_TEMPLATE_LIST.map((tpl) => tpl.category))), [])
  const visibleTemplates = SCRIPT_TEMPLATE_LIST.filter((tpl) => {
    if (category && tpl.category !== category) return false
    const q = search.trim().toLowerCase()
    return !q || `${templateName(tpl)} ${templateDescription(tpl)}`.toLowerCase().includes(q)
  })
  const sd = 'tree.scriptTemplateDialog.'

  // Layout from the Figma redesign (file "TSE – Template dialogs", screens C and D).
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] max-w-2xl grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0">
        <DialogHeader className="flex-row items-center gap-3.5 space-y-0 px-7 py-5 text-left">
          {selectedTemplate && (
            <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={handleBack} aria-label={t(`${sd}back`)}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div className="min-w-0 space-y-0.5">
            <DialogTitle className="text-xl">{selectedTemplate ? templateName(selectedTemplate) : t(`${sd}scriptTemplates`)}</DialogTitle>
            <DialogDescription>
              {selectedTemplate ? templateDescription(selectedTemplate) : t(`${sd}intro`)}
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="space-y-3.5 overflow-y-auto px-7 pb-5 pt-1">
          {!selectedTemplate && (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t(`${sd}search`)} className="pl-9" />
              </div>
              <div className="flex flex-wrap gap-2">
                {[null, ...categories].map((cat) => (
                  <button
                    key={cat ?? 'all'}
                    type="button"
                    onClick={() => setCategory(cat)}
                    aria-pressed={category === cat}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      category === cat ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-muted hover:border-primary/50',
                    )}
                  >
                    {cat === null ? t(`${sd}all`) : templateCategory(cat)}
                  </button>
                ))}
              </div>
              <div className="space-y-2.5">
                {visibleTemplates.map((tpl, i) => {
                  const Icon = TEMPLATE_ICONS[tpl.id] ?? Layers
                  const selected = pendingId === tpl.id
                  const isWin = tpl.category === WIN_CATEGORY
                  // Layout from the Figma design "TSE – Win condition templates": the win conditions are their own section, with a note that they work with one player.
                  const startsGroup = i === 0 || (visibleTemplates[i - 1].category === WIN_CATEGORY) !== isWin
                  const header = startsGroup && (isWin || visibleTemplates.some((x) => x.category === WIN_CATEGORY))
                  return (
                    <Fragment key={tpl.id}>
                    {header && (
                      <div className="flex items-center gap-2.5 pt-1.5">
                        <span className="text-[11px] font-semibold uppercase text-muted-foreground">{t(isWin ? `${sd}winSection` : `${sd}otherSection`)}</span>
                        {isWin && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">{t(`${sd}winSectionNote`)}</span>}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingId(tpl.id)}
                      onDoubleClick={() => handlePickTemplate(tpl)}
                      aria-pressed={selected}
                      className={cn(
                        'flex w-full items-start gap-3.5 rounded-lg border p-3.5 text-left transition-colors',
                        selected ? 'border-2 border-primary bg-accent' : 'border-border bg-card hover:border-primary/50',
                      )}
                    >
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1 space-y-1.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">{templateName(tpl)}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{templateCategory(tpl.category)}</span>
                        </span>
                        <span className="block text-xs leading-[17px] text-muted-foreground">{templateDescription(tpl)}</span>
                        {tpl.tags && tpl.tags.length > 0 && (
                          <span className="flex gap-1.5">
                            {tpl.tags.map((tag) => (
                              <span key={tag} className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground ring-1 ring-border">
                                {tag === 'placesObjects' ? t(`${sd}tagPlacesObjects`) : t(`${sd}tagWritesText`)}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </button>
                    </Fragment>
                  )
                })}
                {visibleTemplates.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t(`${sd}noResults`)}</p>}
              </div>
            </>
          )}

          {selectedTemplate && (
            <div className="space-y-4">
              {selectedTemplate.renderFields ? (
                selectedTemplate.renderFields({
                  input,
                  setInput,
                  mapContext,
                  requestMapPick: mapContext ? requestMapPick : undefined,
                  requestNodePick: mapContext ? requestNodePick : undefined,
                })
              ) : (
                <>
                  {selectedTemplate.slots.map((slot) => (
                    <div key={slot.id} className="space-y-1.5">
                      <Label>{templateSlotLabel(selectedTemplate, slot)}</Label>
                      {slot.description && (
                        <p className="text-xs text-muted-foreground">{templateSlotDescription(selectedTemplate, slot)}</p>
                      )}
                      <EntityPickerList
                        values={input.slots[slot.id] ?? ['']}
                        onChange={(values) =>
                          setInput((s) => ({ ...s, slots: { ...s.slots, [slot.id]: values } }))
                        }
                        addLabel={t(`${sd}addSlot`, { what: templateSlotLabel(selectedTemplate, slot).toLowerCase() })}
                        placeholder={t(`${sd}searchPlacedObjects`)}
                      />
                    </div>
                  ))}

                  {(selectedTemplate.params ?? []).map((param) => (
                    <div key={param.id} className="space-y-1.5">
                      <Label htmlFor={`script-template-param-${param.id}`}>{templateParamLabel(selectedTemplate, param)}</Label>
                      <Input
                        id={`script-template-param-${param.id}`}
                        type="number"
                        min={param.min}
                        max={param.max}
                        value={input.params[param.id] ?? param.defaultValue}
                        onChange={(e) =>
                          setInput((s) => ({
                            ...s,
                            params: { ...s.params, [param.id]: Number(e.target.value) },
                          }))
                        }
                        className="w-32"
                      />
                    </div>
                  ))}

                  {(selectedTemplate.stringParams ?? []).map((param) => (
                    <div key={param.id} className="space-y-1.5">
                      <Label htmlFor={`script-template-field-${param.id}`}>{templateParamLabel(selectedTemplate, param)}</Label>
                      <Input
                        id={`script-template-field-${param.id}`}
                        value={input.fields[param.id] ?? ''}
                        placeholder={templateParamPlaceholder(selectedTemplate, param)}
                        onChange={(e) =>
                          setInput((s) => ({
                            ...s,
                            fields: { ...s.fields, [param.id]: e.target.value },
                          }))
                        }
                      />
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-border bg-card px-7 py-4">
          <div className="min-w-0 flex-1">
            {selectedTemplate ? (
              <>
                {previewResult && (
                  <p className="text-xs font-medium">
                    {t(previewResult.quest.hidden ? `${sd}footerSummaryHidden` : `${sd}footerSummary`, {
                      triggers: t(`${sd}triggerCount`, { count: triggerCount }),
                      actions: t(`${sd}actionCount`, { count: actionCount }),
                    })}
                  </p>
                )}
                {/* The first thing still missing, as in the Message template; the rest follow once it is fixed. */}
                <p className={cn('text-[11px]', errors.length > 0 ? 'text-destructive' : 'text-muted-foreground')}>
                  {errors[0] ?? t(`${sd}readyHint`)}
                </p>
              </>
            ) : (
              pendingId && (
                <>
                  <p className="text-xs font-medium">{t(`${sd}selected`, { name: templateName(SCRIPT_TEMPLATE_LIST.find((tpl) => tpl.id === pendingId)!) })}</p>
                  <p className="text-[11px] text-muted-foreground">{t(`${sd}nextHint`)}</p>
                </>
              )
            )}
          </div>
          {selectedTemplate && (
            <Button variant="outline" data-skin-large onClick={handleBack}>
              {t(`${sd}back`)}
            </Button>
          )}
          <Button variant="outline" data-skin-large onClick={() => handleClose(false)}>
            {t('shared.cancel')}
          </Button>
          {selectedTemplate ? (
            <Button data-skin-large onClick={handleGenerate} disabled={!previewResult}>
              {t(`${sd}addToProject`)}
            </Button>
          ) : (
            <Button data-skin-large disabled={!pendingId} onClick={() => handlePickTemplate(SCRIPT_TEMPLATE_LIST.find((tpl) => tpl.id === pendingId)!)}>
              {t(`${sd}next`)}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
