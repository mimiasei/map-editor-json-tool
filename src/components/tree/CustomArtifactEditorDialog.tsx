// ─── Custom artifact authoring dialog (issue #150, unified in issue #160) ────
// Clones a real artifact/item template (Core/DB/items/items/*.json) under a
// brand-new artifact id, so it gets its own real in-game name/description/
// narrativeDescription/icon — the same "clone a real definition, edit
// identity, mint a new id, ship it" pattern already used for custom map
// objects/heroes/units. Unlike those precedents, every real artifact already
// carries a real icon id (units have none at all; map objects' icon isn't
// user-facing the same way) — so this is the first custom-entity dialog that
// also lets the icon be picked from a visual browser rather than only
// inherited from the base.
//
// Ground placement: if the source artifact has a matching
// Core/DB/map/objects/6_artifacts.json entry (already collected into
// catalog.mapObjects under category 'artifacts' — no separate catalog work
// needed), that entry's own 3D prefab/geometry is cloned verbatim (only `id`
// repointed) so the custom artifact becomes placeable in the official
// Unfrozen map editor too. Magic scroll items have no such entry (they're
// only ever obtained via a scroll-box reward roll) — those clones simply
// ship without one, same as any other optional field.
//
// Issue #160 unified this with Custom Objects/Custom Heroes: a "Clone one
// artifact" / "Build from scratch" mode toggle (SCRATCH_ARTIFACT_BASE is the
// synthetic seed for the latter — no real artifact has blank bonuses/values,
// so there's nothing to clone from), plus item stats (slot_/rarity/
// goodsValue/costBase/costPerLevel/maxLevel/rewardForDestroy/
// upgradeDescription) and `bonuses` (mechanical effects) are now editable —
// see ArtifactBonusesEditor.tsx for the bonus-type coverage/rationale. In
// scratch mode there's no single source artifact to inherit a ground-
// placement mesh from either, so an independent, optional "Ground visual"
// picker lets the user borrow any real artifact's mesh — same "visual
// decoupled from behavior" idea Custom Map Objects' from-scratch mode uses.

import { seedLocalizedField } from '@/lib/clone-texts'
import { describeArtifactEffects } from '@/lib/artifact-effects'
import GameText from '@/components/common/GameText'
import { localName, localNameById } from '@/lib/catalog/local-name'
import { useState, type ReactNode } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AlertTriangle, Check, ChevronRight, Loader2 } from '@/components/ui/icons'
import EntityCombobox from '@/components/common/EntityCombobox'
import { ENTITY_REGISTRIES } from '@/schema/entities'
import { CatalogIcon } from '@/lib/catalog/thumbnails'
import IconBrowserDialog from '@/components/common/IconBrowserDialog'
import ArtifactBonusesEditor from '@/components/tree/ArtifactBonusesEditor'
import { RARITY_OPTIONS } from '@/components/tree/EventBankLogicEditor'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useLocalizedTextField } from '@/hooks/useLocalizedTextField'
import LocalizedTextField from '@/components/common/LocalizedTextField'
import FieldInfo from '@/components/common/FieldInfo'
import { mintCustomSid } from '@/lib/zip-export'
import { isArtifactIdTaken } from '@/lib/custom-artifact-authoring'
import { useTranslation, Trans } from 'react-i18next'
import { rarityName } from '@/lib/game-labels'

interface CustomArtifactEditorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Existing custom artifact id to edit, or null to author a new one. */
  editingId: string | null
  existingSids: string[]
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}
function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback
}
function bonusArr(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v.filter((b) => b && typeof b === 'object') as Record<string, unknown>[]) : []
}

// Confirmed against every real Core/DB/items/items/*.json entry's `slot_` value.
const SLOT_OPTIONS = [
  'armor', 'back', 'belt', 'boots', 'head',
  'item_slot', 'left_hand', 'right_hand', 'ring', 'unic_slot',
]

// "Build from scratch" mode's seed — no real artifact has empty bonuses/zero
// values, so there's nothing genuine to clone from. Mirrors real items'
// field shape (armor.json etc.) minus id/name/description/icon, which the
// identity fields below always override anyway.
const SCRATCH_ARTIFACT_BASE: Record<string, unknown> = {
  bonuses: [],
  costBase: 0,
  costPerLevel: 0,
  goodsValue: 0,
  maxLevel: 1,
  rarity: RARITY_OPTIONS[0],
  rewardForDestroy: 0,
  slot_: SLOT_OPTIONS[0],
  upgradeDescription: '',
}

function ArtifactSection({ title, info, children }: { title: string; info?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-[18px]">
      <div className="flex items-center gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        {info && <FieldInfo text={info} />}
      </div>
      {children}
    </section>
  )
}

export default function CustomArtifactEditorDialog({
  open,
  onOpenChange,
  editingId,
  existingSids,
}: CustomArtifactEditorDialogProps) {
  const { t } = useTranslation()
  const localization = useScenarioStore((s) => s.localization)
  const setLocalizationToken = useScenarioStore((s) => s.setLocalizationToken)
  const removeLocalizationToken = useScenarioStore((s) => s.removeLocalizationToken)
  const renameLocalizationToken = useScenarioStore((s) => s.renameLocalizationToken)
  const customArtifacts = useScenarioStore((s) => s.customArtifacts)
  const setCustomArtifact = useScenarioStore((s) => s.setCustomArtifact)
  const removeCustomArtifact = useScenarioStore((s) => s.removeCustomArtifact)
  const mapName = useScenarioStore((s) => s.mapName)
  const catalog = useCatalogStore((s) => s.catalog)

  const existingDefinition = editingId ? customArtifacts[editingId] : undefined

  const [mode, setMode] = useState<'clone' | 'scratch'>('clone')
  const [sourceArtifactId, setSourceArtifactId] = useState('')
  const [sourcePickerValue, setSourcePickerValue] = useState('')
  // Scratch mode only — an independent, optional pick supplying the ground-
  // placement mesh, since there's no single source artifact to inherit one
  // from (mirrors Custom Map Objects' "visual" pick in from-scratch mode).
  const [groundVisualId, setGroundVisualId] = useState('')
  const [groundVisualPickerValue, setGroundVisualPickerValue] = useState('')
  const [id, setId] = useState('')
  const [icon, setIcon] = useState('')
  const [slot, setSlot] = useState('')
  const [rarity, setRarity] = useState('')
  const [goodsValue, setGoodsValue] = useState(0)
  const [costBase, setCostBase] = useState(0)
  const [costPerLevel, setCostPerLevel] = useState(0)
  const [maxLevel, setMaxLevel] = useState(1)
  const [rewardForDestroy, setRewardForDestroy] = useState(0)
  const [bonuses, setBonuses] = useState<Record<string, unknown>[]>([])
  const [initialized, setInitialized] = useState(false)
  // Same reasoning as CustomObjectEditorDialog: tracks whether this open has
  // already pulled sourceArtifactId/mode from existingDefinition once —
  // without it, "Change base" would immediately get re-synced right back.
  const [synced, setSynced] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [iconBrowserOpen, setIconBrowserOpen] = useState(false)

  const baseCatalogArtifact = catalog?.artifacts.find((a) => a.id === sourceArtifactId)
  const baseMapObject = catalog?.mapObjects.find((o) => o.category === 'artifacts' && o.id === sourceArtifactId)
  const groundVisualCatalogObject = catalog?.mapObjects.find((o) => o.category === 'artifacts' && o.id === groundVisualId)

  // Absent only in a genuinely fresh pick — once a mode is chosen (clone +
  // base picked, or scratch), there's always something to seed from: either
  // a real artifact's raw definition, or SCRATCH_ARTIFACT_BASE.
  const templateBase: Record<string, unknown> | null =
    existingDefinition?.template ?? (mode === 'clone' ? baseCatalogArtifact?.raw ?? null : SCRATCH_ARTIFACT_BASE)
  const mapObjectTemplateBase: Record<string, unknown> | undefined =
    existingDefinition?.mapObjectTemplate ?? (mode === 'clone' ? baseMapObject?.raw : groundVisualCatalogObject?.raw)
  const baseDisplayName = baseCatalogArtifact ? localName(catalog, 'artifacts', baseCatalogArtifact) : sourceArtifactId
  const groundVisualDisplayName = localNameById(catalog, 'mapObjects', groundVisualId, catalog?.mapObjects.find((o) => o.id === groundVisualId)?.name ?? groundVisualId)
  const catalogMissing = mode === 'clone' && !!sourceArtifactId && !existingDefinition && !baseCatalogArtifact
  // Once true, the full form renders — either a base/definition to seed from
  // exists, or "Build from scratch" was explicitly chosen (which needs none).
  const readyToEdit = mode === 'scratch' || !!sourceArtifactId || !!existingDefinition

  const previousNameSid = str(templateBase?.name)
  const previousDescSid = str(templateBase?.description)
  const previousNarrativeSid = str(templateBase?.narrativeDescription)
  const previousUpgradeDescSid = str(templateBase?.upgradeDescription)

  const nameField = useLocalizedTextField({
    autoManageLoc: true,
    existingSids: existingSids.filter((s) => s !== previousNameSid),
  })
  const descField = useLocalizedTextField({
    autoManageLoc: true,
    existingSids: existingSids.filter((s) => s !== previousDescSid),
    suffix: 'desc_sid',
    optional: true,
  })
  const narrativeField = useLocalizedTextField({
    autoManageLoc: true,
    existingSids: existingSids.filter((s) => s !== previousNarrativeSid),
    suffix: 'narrative_sid',
    optional: true,
  })
  const upgradeDescField = useLocalizedTextField({
    autoManageLoc: true,
    existingSids: existingSids.filter((s) => s !== previousUpgradeDescSid),
    suffix: 'upgrade_desc_sid',
    optional: true,
  })

  // Seed once per pick — mirrors CustomObjectEditorDialog exactly, gated on
  // readyToEdit (not templateBase directly) so scratch mode's synthetic base
  // seeds the form immediately, same as clone mode picking a real one.
  if (open && templateBase && readyToEdit && !initialized) {
    seedLocalizedField(nameField, previousNameSid, localization, catalog?.coreTexts, !!existingDefinition, baseCatalogArtifact?.name)
    seedLocalizedField(descField, previousDescSid, localization, catalog?.coreTexts, !!existingDefinition)
    narrativeField.reset(previousNarrativeSid, previousNarrativeSid ? (localization[previousNarrativeSid] ?? '') : '')
    upgradeDescField.reset(previousUpgradeDescSid, previousUpgradeDescSid ? (localization[previousUpgradeDescSid] ?? '') : '')
    setIcon(str(templateBase.icon, baseCatalogArtifact?.icon ?? ''))
    setSlot(str(templateBase.slot_, SLOT_OPTIONS[0]))
    setRarity(str(templateBase.rarity, RARITY_OPTIONS[0]))
    setGoodsValue(num(templateBase.goodsValue))
    setCostBase(num(templateBase.costBase))
    setCostPerLevel(num(templateBase.costPerLevel))
    setMaxLevel(num(templateBase.maxLevel, 1))
    setRewardForDestroy(num(templateBase.rewardForDestroy))
    setBonuses(bonusArr(templateBase.bonuses))
    setId(
      existingDefinition?.id ??
        mintCustomSid(mapName, 'artifact', [
          ...Object.keys(customArtifacts),
          ...(catalog?.artifacts.map((a) => a.id) ?? []),
        ]),
    )
    setError(null)
    setInitialized(true)
  }

  if (open && existingDefinition && !synced) {
    setSourceArtifactId(existingDefinition.sourceArtifactId)
    setSourcePickerValue(existingDefinition.sourceArtifactId)
    setMode(existingDefinition.sourceArtifactId ? 'clone' : 'scratch')
    setSynced(true)
  }
  if (!open && (initialized || sourceArtifactId || synced)) {
    setInitialized(false)
    setSourceArtifactId('')
    setSourcePickerValue('')
    setGroundVisualId('')
    setGroundVisualPickerValue('')
    setMode('clone')
    setSynced(false)
  }

  const handleChangeBase = () => {
    setSourceArtifactId('')
    setSourcePickerValue('')
    setInitialized(false)
  }

  const handlePickSource = (value: string) => {
    setSourcePickerValue(value)
    // Same reasoning as CustomObjectEditorDialog's handlePickSource: only
    // lock in a pick that resolves to a real artifact id, checking whichever
    // list EntityCombobox is actually offering (catalog vs. static fallback).
    const knownIds = catalog
      ? catalog.artifacts.map((a) => a.id)
      : ENTITY_REGISTRIES.artifact.map((a) => a.id)
    if (knownIds.includes(value)) {
      setSourceArtifactId(value)
    }
  }

  const handlePickGroundVisual = (value: string) => {
    setGroundVisualPickerValue(value)
    const knownIds = catalog?.mapObjects.filter((o) => o.category === 'artifacts').map((o) => o.id) ?? []
    if (knownIds.includes(value)) {
      setGroundVisualId(value)
    }
  }

  const trimmedId = id.trim()
  const idTaken =
    trimmedId !== (existingDefinition?.id ?? '') && isArtifactIdTaken(trimmedId, catalog, customArtifacts)

  const canSave =
    readyToEdit &&
    !catalogMissing &&
    trimmedId !== '' &&
    !idTaken &&
    nameField.trimmedSid !== '' &&
    !!icon

  const manageToken = (previous: string, next: string, text: string) => {
    if (!next) {
      if (previous) removeLocalizationToken(previous)
      return
    }
    if (previous && previous !== next) {
      renameLocalizationToken(previous, next, text)
    } else {
      setLocalizationToken(next, text)
    }
  }

  const handleSave = () => {
    if (!canSave || !templateBase) return
    setSaving(true)
    setError(null)
    try {
      const template: Record<string, unknown> = {
        ...templateBase,
        id: trimmedId,
        name: nameField.trimmedSid,
        description: descField.trimmedSid,
        narrativeDescription: narrativeField.trimmedSid,
        icon,
        slot_: slot,
        rarity,
        goodsValue,
        costBase,
        costPerLevel,
        maxLevel,
        rewardForDestroy,
        upgradeDescription: upgradeDescField.trimmedSid,
        bonuses,
      }
      const mapObjectTemplate = mapObjectTemplateBase
        ? { ...mapObjectTemplateBase, id: trimmedId }
        : undefined

      // Renaming an already-customized artifact's id — drop the stale entry
      // so it doesn't linger as an orphaned, unreferenced customArtifacts key.
      if (existingDefinition && existingDefinition.id !== trimmedId) {
        removeCustomArtifact(existingDefinition.id)
      }
      setCustomArtifact(trimmedId, {
        id: trimmedId,
        // "Build from scratch" records no specific source artifact — the
        // item's numbers/bonuses were built by hand, not cloned from one.
        sourceArtifactId: mode === 'scratch' ? '' : sourceArtifactId,
        template,
        mapObjectTemplate,
      })

      manageToken(previousNameSid, nameField.trimmedSid, nameField.trimmedText)
      manageToken(previousDescSid, descField.trimmedSid, descField.trimmedText)
      manageToken(previousNarrativeSid, narrativeField.trimmedSid, narrativeField.trimmedText)
      manageToken(previousUpgradeDescSid, upgradeDescField.trimmedSid, upgradeDescField.trimmedText)

      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const iconBrowserOptions = (catalog?.artifacts ?? []).map((a) => ({ id: a.icon, label: a.name }))

  const typeNames = {
    spell: (sid: string) => { const sp = catalog?.spells.find((x) => x.id === sid); return sp ? localName(catalog, 'spells', sp) : sid },
    skill: (sid: string) => { const sk = catalog?.skills.find((x) => x.id === sid); return sk ? localName(catalog, 'skills', sk) : sid },
  }
  const previewEffects = describeArtifactEffects({ bonuses }, typeNames)
  const sidRow = (label: string, field: { sidValue: string; handleSidChange: (v: string) => void }) => (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Input value={field.sidValue} onChange={(e) => field.handleSidChange(e.target.value)} className="h-8 font-mono text-xs" />
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o) }}>
      <DialogContent
        className="flex max-h-[92vh] w-[min(920px,calc(100vw-24px))] max-w-none flex-col gap-0 overflow-hidden p-0"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="space-y-3 px-6 pb-4 pr-14 pt-5 text-left">
          <DialogTitle className="text-xl">{existingDefinition ? t('tree.customArtifactEditorDialog.editCustomArtifact') : t('tree.customArtifactEditorDialog.newCustomArtifact')}</DialogTitle>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              {mode === 'clone' && sourceArtifactId ? (
                <>
                  <Trans i18nKey={existingDefinition ? 'shared.basedOnCustomized' : 'shared.basedOn'} values={{ name: baseDisplayName }} components={{ v: <span className="font-medium text-foreground" /> }} />
                  <button
                    type="button"
                    onClick={handleChangeBase}
                    className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-1 pr-2.5 hover:bg-accent"
                    title={t('tree.customArtifactEditorDialog.clickToChangeTheBase')}
                  >
                    <CatalogIcon iconId={baseCatalogArtifact?.icon} name={baseDisplayName} size={20} />
                    <span className="font-semibold text-primary">{t('mapGrid.mapGridDialog.change')}</span>
                  </button>
                </>
              ) : readyToEdit ? t('tree.customArtifactEditorDialog.buildingFromScratchItemStats') : null}
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5" role="group" aria-label={t('shared.mode')}>
              <button
                type="button"
                aria-pressed={mode === 'clone'}
                onClick={() => setMode('clone')}
                className={`rounded-md px-3 py-1.5 text-xs ${mode === 'clone' ? 'border border-border bg-card font-semibold shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground'}`}
              >
                {t('tree.customArtifactEditorDialog.cloneOneArtifact')}
              </button>
              <button
                type="button"
                aria-pressed={mode === 'scratch'}
                onClick={() => { setMode('scratch'); setSourceArtifactId(''); setSourcePickerValue('') }}
                className={`rounded-md px-3 py-1.5 text-xs ${mode === 'scratch' ? 'border border-border bg-card font-semibold shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground'}`}
              >
                {t('shared.buildFromScratch')}
              </button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 pb-5">
          {!readyToEdit && (
            <p className="text-xs text-muted-foreground">
              {t('tree.customArtifactEditorDialog.clonesARealArtifactsDefinition')}
            </p>
          )}

          {mode === 'clone' && !sourceArtifactId && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <Label>{t('tree.customArtifactEditorDialog.baseArtifact')}</Label>
                <FieldInfo text={t('tree.customArtifactEditorDialog.theRealArtifactWhoseDefinition')} />
              </div>
              <EntityCombobox grid
                value={sourcePickerValue}
                onChange={handlePickSource}
                category="artifact"
                placeholder={t('tree.customArtifactEditorDialog.searchForAnArtifactTo')}
              />
            </div>
          )}

          {mode === 'scratch' && readyToEdit && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <Label>{t('tree.customArtifactEditorDialog.groundVisualOptional')}</Label>
                <FieldInfo text={t('tree.customArtifactEditorDialog.borrowAnotherRealArtifacts3D')} />
              </div>
              {groundVisualId ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{groundVisualDisplayName}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => { setGroundVisualId(''); setGroundVisualPickerValue('') }}
                    className="shrink-0 text-xs text-muted-foreground underline hover:text-foreground"
                  >
                    {t('mapGrid.mapGridDialog.change')}
                  </button>
                </div>
              ) : (
                <EntityCombobox grid
                  value={groundVisualPickerValue}
                  onChange={handlePickGroundVisual}
                  category="artifact"
                  placeholder={t('tree.customArtifactEditorDialog.searchForAnArtifactTo2')}
                />
              )}
            </div>
          )}

          {catalogMissing && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="ml-2">
                {t('tree.customArtifactEditorDialog.loadTheCoreZipCatalog')}
              </AlertDescription>
            </Alert>
          )}

          {readyToEdit && (
            <div className="grid gap-5 md:grid-cols-[280px_minmax(0,1fr)]">
              {/* ── Left: what the item will look like, its icon, the technical fields ── */}
              <div className="space-y-3.5">
                <div className="space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t('tree.customArtifactEditorDialog.livePreview')}</p>
                  <div className="space-y-3 rounded-xl bg-[#1b1d33] p-4 text-[#e6e8fa]">
                    <div className="flex items-center gap-3">
                      <div className="flex h-[60px] w-[60px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#c9a64e] bg-[#33365a]">
                        <CatalogIcon iconId={icon} name={baseDisplayName} size={56} />
                      </div>
                      <div className="min-w-0 space-y-1.5">
                        <p className="break-words text-[15px] font-semibold leading-tight text-[#e8c766]">{nameField.trimmedText || '—'}</p>
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                          <span className="rounded-full bg-[#33365a] px-2 py-0.5 text-[#e8c766]">{rarityName(rarity.charAt(0).toUpperCase() + rarity.slice(1))}</span>
                          <span className="rounded-full bg-[#33365a] px-2 py-0.5 text-[#c9ccee]">{slot}</span>
                        </div>
                      </div>
                    </div>
                    {(previewEffects.length > 0 || descField.trimmedText) && <div className="h-px bg-[#3a3d63]" />}
                    {previewEffects.length > 0 && (
                      <ul className="space-y-1 text-xs font-medium">
                        {previewEffects.map((e, i) => (
                          <li key={i} className="flex gap-2"><span className="text-[#c9a64e]">•</span><span>{e.amount ? `${e.label} ${e.amount}` : e.label}</span></li>
                        ))}
                      </ul>
                    )}
                    {descField.trimmedText && <p className="text-xs text-[#a9add6]"><GameText text={descField.trimmedText} onDark /></p>}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIconBrowserOpen(true)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-left hover:bg-accent/50"
                  title={t('tree.customArtifactEditorDialog.the2DIconShownIn')}
                >
                  <CatalogIcon iconId={icon} name={baseDisplayName} size={44} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{t('shared.icon')}</span>
                    <span className="block text-[11px] text-muted-foreground">{t('shared.clickToChange')}</span>
                  </span>
                </button>

                <details className="group rounded-xl border border-border bg-card p-3.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold">
                    {t('tree.customArtifactEditorDialog.advanced')}
                    <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <Label htmlFor="artifact-editor-id">{t('shared.id')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.theUniqueIdThisCustom')} />
                      </div>
                      <Input id="artifact-editor-id" value={id} onChange={(e) => setId(e.target.value)} className="h-8 font-mono text-xs" />
                    </div>
                    {sidRow(t('shared.namingSID'), nameField)}
                    {sidRow(t('shared.descriptionSID'), descField)}
                    {sidRow(t('tree.customArtifactEditorDialog.narrativeDescriptionSID'), narrativeField)}
                    {sidRow(t('tree.customArtifactEditorDialog.upgradeDescriptionSID'), upgradeDescField)}
                  </div>
                </details>
                {idTaken && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription className="ml-2">{t('tree.customArtifactEditorDialog.isAlreadyUsedByAnother', { trimmedId })}</AlertDescription>
                  </Alert>
                )}
              </div>

              {/* ── Right: the form, in sections ── */}
              <div className="min-w-0 space-y-3.5">
                <ArtifactSection title={t('tree.customArtifactEditorDialog.nameAndDescription')}>
                  <LocalizedTextField
                    idPrefix="artifact-editor-name"
                    managedSidLabel={t('shared.namingSID')}
                    unmanagedLabel={t('tree.customArtifactEditorDialog.artifactNameWrittenDirectlyNo')}
                    textLabel={t('tree.customArtifactEditorDialog.artifactNameText')}
                    sidValue={nameField.sidValue}
                    textValue={nameField.textValue}
                    autoManageLoc
                    onSidChange={nameField.handleSidChange}
                    onTextChange={nameField.handleTextChange}
                    isDuplicate={nameField.trimmedSid !== previousNameSid && nameField.trimmedSid !== '' && existingSids.includes(nameField.trimmedSid)}
                    hideSid
                  />
                  <LocalizedTextField
                    idPrefix="artifact-editor-desc"
                    managedSidLabel={t('shared.descriptionSID')}
                    unmanagedLabel={t('tree.customArtifactEditorDialog.descriptionWrittenDirectlyNoLocalization')}
                    textLabel={t('shared.descriptionText')}
                    richText
                    sidValue={descField.sidValue}
                    textValue={descField.textValue}
                    autoManageLoc
                    onSidChange={descField.handleSidChange}
                    onTextChange={descField.handleTextChange}
                    isDuplicate={descField.trimmedSid !== previousDescSid && descField.trimmedSid !== '' && existingSids.includes(descField.trimmedSid)}
                    optional
                    hideSid
                  />
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                      <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
                      {t('tree.customArtifactEditorDialog.moreTexts')}
                      <span className="font-normal">{t('common.localizedTextField.optional')}</span>
                    </summary>
                    <div className="mt-3 space-y-3">
                      <LocalizedTextField
                        idPrefix="artifact-editor-narrative"
                        managedSidLabel={t('tree.customArtifactEditorDialog.narrativeDescriptionSID')}
                        unmanagedLabel={t('tree.customArtifactEditorDialog.narrativeDescriptionWrittenDirectlyNo')}
                        textLabel={t('tree.customArtifactEditorDialog.narrativeDescriptionText')}
                        richText
                        sidValue={narrativeField.sidValue}
                        textValue={narrativeField.textValue}
                        autoManageLoc
                        onSidChange={narrativeField.handleSidChange}
                        onTextChange={narrativeField.handleTextChange}
                        isDuplicate={narrativeField.trimmedSid !== previousNarrativeSid && narrativeField.trimmedSid !== '' && existingSids.includes(narrativeField.trimmedSid)}
                        optional
                        hideSid
                      />
                      <LocalizedTextField
                        idPrefix="artifact-editor-upgrade-desc"
                        managedSidLabel={t('tree.customArtifactEditorDialog.upgradeDescriptionSID')}
                        unmanagedLabel={t('tree.customArtifactEditorDialog.upgradeDescriptionWrittenDirectlyNo')}
                        textLabel={t('tree.customArtifactEditorDialog.upgradeDescriptionText')}
                        richText
                        sidValue={upgradeDescField.sidValue}
                        textValue={upgradeDescField.textValue}
                        autoManageLoc
                        onSidChange={upgradeDescField.handleSidChange}
                        onTextChange={upgradeDescField.handleTextChange}
                        isDuplicate={upgradeDescField.trimmedSid !== previousUpgradeDescSid && upgradeDescField.trimmedSid !== '' && existingSids.includes(upgradeDescField.trimmedSid)}
                        optional
                        hideSid
                      />
                    </div>
                  </details>
                </ArtifactSection>

                <ArtifactSection title={t('tree.customArtifactEditorDialog.itemStats')}>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <div className="flex h-5 items-center"><Label>{t('common.artifactBanDialog.slot')}</Label></div>
                      <Select value={slot} onValueChange={setSlot}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {SLOT_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex h-5 items-center"><Label>{t('common.artifactBanDialog.rarity')}</Label></div>
                      <Select value={rarity} onValueChange={setRarity}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {RARITY_OPTIONS.map((r) => <SelectItem key={r} value={r}>{rarityName(r.charAt(0).toUpperCase() + r.slice(1))}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex h-5 items-center gap-1">
                        <Label>{t('tree.customArtifactEditorDialog.maxLevel')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.howManyTimesThisItem')} />
                      </div>
                      <Input type="number" value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value) || 1)} className="h-9 text-sm" />
                    </div>
                  </div>
                </ArtifactSection>

                <ArtifactSection title={t('tree.customArtifactEditorDialog.bonuses')} info={t('tree.customArtifactEditorDialog.theMechanicalEffectsThisItem')}>
                  <ArtifactBonusesEditor bonuses={bonuses} onChange={setBonuses} />
                </ArtifactSection>

                <ArtifactSection title={t('tree.customArtifactEditorDialog.valueAndCost')}>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <Label>{t('tree.customArtifactEditorDialog.goodsValue')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.saleScrollMarketValue')} />
                      </div>
                      <Input type="number" value={goodsValue} onChange={(e) => setGoodsValue(Number(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <Label>{t('tree.customArtifactEditorDialog.rewardForDestroy')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.goldGrantedWhenThisItem')} />
                      </div>
                      <Input type="number" value={rewardForDestroy} onChange={(e) => setRewardForDestroy(Number(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <Label>{t('tree.customArtifactEditorDialog.costBase')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.shopRewardPoolBaseCost')} />
                      </div>
                      <Input type="number" value={costBase} onChange={(e) => setCostBase(Number(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        <Label>{t('tree.customArtifactEditorDialog.costPerLevel')}</Label>
                        <FieldInfo text={t('tree.customArtifactEditorDialog.addedToCostBasePer')} />
                      </div>
                      <Input type="number" value={costPerLevel} onChange={(e) => setCostPerLevel(Number(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                  </div>
                </ArtifactSection>

                {!mapObjectTemplateBase && (
                  <p className="text-xs text-muted-foreground">
                    {t('tree.customArtifactEditorDialog.thisBaseArtifactHasNo')}
                  </p>
                )}
              </div>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="ml-2">{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter className="items-center border-t border-border bg-muted/40 px-6 py-3 sm:justify-between sm:space-x-0">
          <span className="flex items-center gap-2 text-xs font-medium text-green-700">
            {canSave && !saving && (<><Check className="h-3.5 w-3.5" />{t('tree.customArtifactEditorDialog.readyToSave')}</>)}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" data-skin-large onClick={() => onOpenChange(false)} disabled={saving}>
              {t('shared.cancel')}
            </Button>
            <Button data-skin-large onClick={handleSave} disabled={!canSave || saving}>
              {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('shared.save')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      <IconBrowserDialog
        open={iconBrowserOpen}
        onOpenChange={setIconBrowserOpen}
        title={t('tree.customArtifactEditorDialog.chooseAnArtifactIcon')}
        options={iconBrowserOptions}
        currentIconId={icon}
        onPick={setIcon}
      />
    </Dialog>
  )
}
