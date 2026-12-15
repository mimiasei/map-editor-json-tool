// ─── Random map dialog — "describe the map", the AI plans the zones (issue #332) ────
// The description goes to the text writer (Rust), which returns a validated zone plan. The plan is shown in two screens, Brief and Review
// (PlanFlow), where the player can rename and soften it before it becomes the dialog's game template. Nothing the model wrote reaches the map
// except zone names in the review and the picks from fixed lists the validator accepted.

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { RmgLinkRow } from '@/components/common/rmg-ui'
import { AiMagic } from '@/components/ui/icons'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import PlanFlow from '@/components/common/PlanFlow'
import TextWriterSettingsDialog from '@/components/story/TextWriterSettingsDialog'
import { interactableSubcategoryName } from '@/lib/map-grid/interactable-subcategories'
import { diffPlans, type PlanChange } from '@/lib/rmg/plan-diff'
import { pictureFromUrl } from '@/lib/rmg/plan-picture'
import { describeError, onWriterStatus, planMapFromPrompt, refineMapPlan, textWriterReady, textWriterSupported, type PlanPicture, type TextWriterError } from '@/lib/text-writer'
import { useCatalogStore } from '@/store/useCatalogStore'
import { PLAN_MAP_SIZES, validateZonePlan, zonePlanToGameTemplate, type ZonePlan } from '@/lib/rmg/zone-plan'
import { readBundledGameTemplateJson } from '@/lib/rmg/rmg-template-catalog'
import { presetKey } from '@/lib/map-size'

const PLAN_KEY = 'common.generateRandomMapDialog.plan' as const

export interface PlannedTemplate {
  name: string
  json: string
  sizeKey: string
  plan: ZonePlan
  /** The player's description, kept for the story's texts. */
  description: string
  /** Add an intro dialog and a quest to take the goal town once the map is made. */
  withStory: boolean
  /** A game language id for the story's texts besides English, or 'english' for English only. */
  textLang: string
  /** Days the goal town must be held to win (goal kind capture only); 0 wins on taking it. */
  holdDays: number
}

interface Props {
  disabled?: boolean
  onUse: (planned: PlannedTemplate) => void
  /** The panel sits in Generate on map: the plan is kept for the run (no template is built), and the picture behind the map can go to the service with the description. */
  onMap?: { pictureUrl: string | null; /** A painting that has no file behind it (the blank canvas): its picture for the service, made when the plan is asked for. */ getPicture?: () => Promise<PlanPicture> }
}

/** Everything the plan screens share: the description, the service's plan, the edits, the refine round trips and the final "use". */
export function usePlanSession({ onMap, onUse, onApplied }: { onMap?: Props['onMap']; onUse: (planned: PlannedTemplate) => void; onApplied?: (planned: PlannedTemplate) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [ready, setReady] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<ZonePlan | null>(null)
  const [step, setStep] = useState<'brief' | 'review'>('brief')
  /** The description the current plan was made from, so the brief can say whether it was edited since. */
  const [planText, setPlanText] = useState('')
  const [withStory, setWithStory] = useState(true)
  const [textLang, setTextLang] = useState('english')
  const [holdDays, setHoldDays] = useState(0)
  const [change, setChange] = useState('')
  const [sendPicture, setSendPicture] = useState(true)
  const catalog = useCatalogStore((st) => st.catalog)
  const [history, setHistory] = useState<ZonePlan[]>([])
  const [changes, setChanges] = useState<PlanChange[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const refreshReady = useCallback(async () => setReady(await textWriterReady()), [])
  useEffect(() => { void refreshReady() }, [refreshReady])
  useEffect(() => {
    if (!busy) return
    let off: (() => void) | undefined
    let cancelled = false
    void onWriterStatus(setStatus).then((fn) => { if (cancelled) fn(); else off = fn })
    return () => { cancelled = true; off?.() }
  }, [busy])

  // a zone picked on the schematic scrolls its card into view
  useEffect(() => { if (selected) document.getElementById(`plan-zone-${selected}`)?.scrollIntoView({ block: 'nearest' }) }, [selected])

  /** Returns the plan so a caller that goes on at once (Create) need not wait for the state to settle. */
  const runPlan = async (): Promise<ZonePlan | null> => {
    setBusy(true)
    setError(null)
    setStatus('')
    try {
      const picture = !sendPicture ? undefined : onMap?.getPicture ? await onMap.getPicture() : onMap?.pictureUrl ? await pictureFromUrl(onMap.pictureUrl) : undefined
      const next = await planMapFromPrompt(text, picture)
      setPlan(next)
      setPlanText(text)
      setSelected(next.zones[0]?.id ?? null)
      setHistory([])
      setChanges(null)
      setStep('review')
      return next
    } catch (e) {
      setError(describeError(e as TextWriterError) ?? t('common.generateRandomMapDialog.plan.failed'))
      return null
    } finally {
      setBusy(false)
    }
  }

  // The whole plan as it stands, with the player's edits, goes back with the wish; the answer replaces it and the last plan is kept for Undo.
  const runRefine = async () => {
    if (!plan) return
    setBusy(true)
    setError(null)
    setStatus('')
    try {
      const next = await refineMapPlan(text, plan, change)
      setHistory((h) => [...h, plan])
      setChanges(diffPlans(plan, next))
      setPlan(next)
      setChange('')
    } catch (e) {
      setError(describeError(e as TextWriterError) ?? t('common.generateRandomMapDialog.plan.failed'))
    } finally {
      setBusy(false)
    }
  }

  const undoRefine = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setPlan(prev)
    setHistory((h) => h.slice(0, -1))
    setChanges(null)
  }

  const toggleBiome = (id: string, biome: string) =>
    setPlan((p) => {
      if (!p) return p
      return { ...p, zones: p.zones.map((z) => {
        if (z.id !== id) return z
        if (z.biomes.includes(biome)) return z.biomes.length > 1 ? { ...z, biomes: z.biomes.filter((b) => b !== biome) } : z
        return z.biomes.length < 3 ? { ...z, biomes: [...z.biomes, biome] } : z
      }) }
    })

  const changeLine = (c: PlanChange): string => {
    const k = 'common.generateRandomMapDialog.plan.refine'
    if (c.kind === 'added' || c.kind === 'removed') return t(`${k}.${c.kind}`, { name: c.name })
    if (c.kind === 'part') return t(`${k}.partChanged`, { part: t(`${k}.part.${c.part}`) })
    const zc = c
    const shown = (v: string) => (zc.field === 'role' ? t(`common.generateRandomMapDialog.plan.role.${v}`, { defaultValue: v }) : zc.field === 'size' ? t(`common.generateRandomMapDialog.plan.size.${v}`, { defaultValue: v }) : v)
    return t(`${k}.zoneField`, { name: zc.name, field: t(`${k}.field.${zc.field}`), from: shown(zc.from), to: shown(zc.to) })
  }

  const applyPlan = async (planNow: ZonePlan | null = plan): Promise<boolean> => {
    if (!planNow) return false
    const checked = validateZonePlan(planNow)
    if ('error' in checked) { setError(checked.error); return false }
    const holdNow = checked.plan.goal.kind === 'capture' ? holdDays : 0
    const done = (p: PlannedTemplate) => { onUse(p); onApplied?.(p) }
    if (onMap) {
      done({ name: checked.plan.title, json: '', sizeKey: '', plan: checked.plan, description: text.trim(), withStory, textLang, holdDays: holdNow })
      return true
    }
    const skeleton = await readBundledGameTemplateJson('Expanse.rmg.json')
    if (!skeleton) { setError(t('common.generateRandomMapDialog.plan.failed')); return false }
    const size = PLAN_MAP_SIZES[checked.plan.mapSize]
    done({ name: checked.plan.title, json: zonePlanToGameTemplate(checked.plan, JSON.parse(skeleton)), sizeKey: presetKey({ sizeX: size, sizeZ: size }), plan: checked.plan, description: text.trim(), withStory, textLang, holdDays: holdNow })
    return true
  }

  const setZone = (id: string, patch: Partial<ZonePlan['zones'][number]>) =>
    setPlan((p) => (p ? { ...p, zones: p.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) } : p))
  const nameOf = (id: string) => plan?.zones.find((z) => z.id === id)?.name ?? id
  const settingsList = plan?.settings
    ? [
        ...(['trees', 'mountains', 'rocks', 'obstacles', 'treasure', 'interactables', 'guards', 'water', 'hills', 'rivers', 'roads', 'mines'] as const).flatMap((k) => (plan.settings?.[k] ? [`${t(`common.generateRandomMapDialog.plan.setting.${k}`)}: ${t(`common.generateRandomMapDialog.plan.level.${plan.settings[k]}`)}`] : [])),
        ...(['richness', 'difficulty'] as const).flatMap((k) => (plan.settings?.[k] ? [`${t(`common.generateRandomMapDialog.plan.setting.${k}`)}: ${t(`common.generateRandomMapDialog.levels.${k}.${plan.settings[k]}` as never)}`] : [])),
        ...(plan.settings.exclude?.length ? [`${t('common.generateRandomMapDialog.plan.setting.exclude')}: ${plan.settings.exclude.map((c) => interactableSubcategoryName(c)).join(', ')}`] : []),
      ]
    : []

  const k = 'common.generateRandomMapDialog.plan'
  const starts = plan ? plan.zones.filter((z) => z.role === 'start').length : 0
  const linkCounts = plan ? (['road', 'guarded', 'portal'] as const).flatMap((kind) => { const n = plan.links.filter((l) => l.kind === kind).length; return n > 0 ? [`${n} ${t(`${k}.link.${kind}`)}`] : [] }) : []
  const supported = textWriterSupported()
  return { text, setText, ready, settingsOpen, setSettingsOpen, busy, status, error, plan, setPlan, step, setStep, planText, withStory, setWithStory, textLang, setTextLang, holdDays, setHoldDays, change, setChange, sendPicture, setSendPicture, catalog, history, changes, selected, setSelected, refreshReady, runPlan, runRefine, undoRefine, toggleBiome, changeLine, applyPlan, setZone, nameOf, settingsList, starts, linkCounts, supported }
}

export type PlanSession = ReturnType<typeof usePlanSession>

export default function MapPlanPanel({ disabled, onUse, onMap }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [used, setUsed] = useState<string | null>(null)
  const s = usePlanSession({ onMap, onUse, onApplied: (p) => { setUsed(p.name); setOpen(false) } })
  const k = PLAN_KEY
  if (!s.supported) return <p className="text-xs text-muted-foreground">{t('common.generateRandomMapDialog.plan.needsDesktop')}</p>

  return (
    <div className="space-y-1.5">
      {onMap ? (
        <Button type="button" variant="outline" size="sm" className="h-8 w-full justify-start text-sm font-normal" onClick={() => setOpen(true)} disabled={disabled}>
          {t(`${k}.open`)}
        </Button>
      ) : (
        <RmgLinkRow icon={<AiMagic />} title={t(`${k}.open`)} text={t(`${k}.openText`)} onClick={() => setOpen(true)} disabled={disabled} />
      )}
      {!onMap && used && <p className="text-[11px] text-muted-foreground">{t(`${k}.planSet`, { title: used })}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[94vh] w-[97vw] max-w-[1480px] flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>{t(`${k}.workspace.title`)}</DialogTitle>
          </DialogHeader>
          <PlanFlow
            s={s}
            disabled={disabled}
            onMap={onMap}
            dialog={{ crumb: onMap ? t(`${k}.flow.crumbOnMap`) : t(`${k}.flow.crumbRandom`), onClose: () => setOpen(false), useLabel: onMap ? t(`${k}.picture.use`) : t(`${k}.use`) }}
          />
        </DialogContent>
      </Dialog>
      <TextWriterSettingsDialog open={s.settingsOpen} onOpenChange={s.setSettingsOpen} onChanged={() => void s.refreshReady()} />
    </div>
  )
}
