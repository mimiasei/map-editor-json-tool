// ─── Map Grid — the settings of a brush tool, in a ToolToaster ────────────────
// One panel for every painting tool, replacing what used to be spread over the toolbar while a tool was armed (Brush/Bucket, the type
// picker, Mode, Size, Disperse and the settings popover). A tool passes only the sections it has; its own sliders and switches come in
// as children.

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Freehand, RectSelect, StepDown, StepUp } from '@/components/ui/icons'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import ToolToaster from './ToolToaster'

export interface PaintKind {
  value: string | number
  label: string
  title?: string
  /** A colour dot before the label (biome, road, zone). */
  swatch?: string
  /** A picture at the right end of the row (list layout). */
  preview?: ReactNode
}

interface Props {
  title: string
  onClose: () => void
  /** The tool's own type choice (biome, level, road, water, city/hero, zone). */
  kinds?: { options: PaintKind[]; value: string | number; onChange: (value: string | number) => void; /** One choice per row, label left and preview right. */ list?: boolean }
  /** Brush | Bucket. */
  bucket?: { value: boolean; onChange: (value: boolean) => void; brushTitle: string; bucketTitle: string }
  /** Freehand | Rectangle (the shared drag mode). */
  shape?: { value: 'freehand' | 'rectangle'; onChange: (value: 'freehand' | 'rectangle') => void }
  /** Size and Disperse, for a freehand brush. `bucketDisperse`: the Bucket also uses Disperse (it fills only the share of the region that is left), so that slider stays while Size goes. */
  brush?: { radius: number; onRadius: (v: number) => void; disperse: number; onDisperse: (v: number) => void; bucketDisperse?: boolean }
  /** Tiles drawn but not yet committed, when the tool stages them. */
  staged?: number
  children?: ReactNode
}

const SEGMENT = 'flex h-7 items-center justify-center gap-1.5 px-2 text-xs transition-colors'
const segmentClass = (on: boolean) => `${SEGMENT} ${on ? 'bg-secondary font-medium text-secondary-foreground' : 'text-foreground/60 hover:bg-accent'}`

function SliderRow({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-xs">{label}</span>
        <span className="tabular-nums text-muted-foreground">{value}</span>
      </div>
      {children}
    </div>
  )
}

// The up/down arrows beside a slider (the old toolbar had them for Size and Disperse): one step per click.
function StepButtons({ upTitle, downTitle, upDisabled, downDisabled, onUp, onDown }: { upTitle: string; downTitle: string; upDisabled: boolean; downDisabled: boolean; onUp: () => void; onDown: () => void }) {
  return (
    <div className="flex shrink-0 flex-col">
      <Button variant="ghost" size="icon" className="h-3 w-5" title={upTitle} disabled={upDisabled} onClick={onUp}>
        <StepUp className="h-3 w-3" />
      </Button>
      <Button variant="ghost" size="icon" className="h-3 w-5" title={downTitle} disabled={downDisabled} onClick={onDown}>
        <StepDown className="h-3 w-3" />
      </Button>
    </div>
  )
}

export default function PaintToaster({ title, onClose, kinds, bucket, shape, brush, staged, children }: Props) {
  const { t } = useTranslation()
  const bucketOn = bucket?.value ?? false
  const showShape = !!shape && !bucketOn
  const showBrush = !!brush && !bucketOn && shape?.value !== 'rectangle'
  const showDisperseOnly = !!brush?.bucketDisperse && bucketOn
  const hasArea = useMapDocumentStore((s) => s.selectionMask !== null)
  const setSelectionMask = useMapDocumentStore((s) => s.setSelectionMask)

  return (
    <ToolToaster title={title} closeTitle={t('mapGrid.mapGridDialog.stopEsc')} onClose={onClose}>
      {hasArea && (
        <div className="flex items-center justify-between gap-2 rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1">
          <span>{t('mapGrid.mapGridDialog.copy.limitedToArea')}</span>
          <Button variant="ghost" size="sm" className="h-5 px-1.5 text-xs" onClick={() => setSelectionMask(null)}>{t('mapGrid.mapGridDialog.copy.deselectArea')}</Button>
        </div>
      )}
      {kinds && (
        <div className={kinds.list ? 'flex flex-col gap-1' : 'flex flex-wrap gap-1'}>
          {kinds.options.map((k) => (
            <button
              key={k.value}
              type="button"
              aria-pressed={kinds.value === k.value}
              title={k.title}
              onClick={() => kinds.onChange(k.value)}
              className={`flex items-center gap-1.5 rounded border px-2 text-xs transition-colors ${kinds.list ? 'min-h-8 w-full py-0.5' : 'h-7'} ${kinds.value === k.value ? 'border-border bg-secondary font-medium text-secondary-foreground' : 'border-transparent text-foreground/60 hover:bg-accent'}`}
            >
              {k.swatch && <span className="inline-block h-2.5 w-2.5 rounded-full border border-border/50" style={{ backgroundColor: k.swatch }} />}
              {k.label}
              {k.preview && <span className="ml-auto">{k.preview}</span>}
            </button>
          ))}
        </div>
      )}

      {bucket && (
        <div className="grid grid-cols-2 overflow-hidden rounded border border-border">
          <button type="button" aria-pressed={!bucket.value} className={segmentClass(!bucket.value)} title={bucket.brushTitle} onClick={() => bucket.onChange(false)}>
            {t('mapGrid.mapGridDialog.brush')}
          </button>
          <button type="button" aria-pressed={bucket.value} className={segmentClass(bucket.value)} title={bucket.bucketTitle} onClick={() => bucket.onChange(true)}>
            {t('mapGrid.mapGridDialog.bucket')}
          </button>
        </div>
      )}

      {showShape && shape && (
        <div className="space-y-1">
          <div className="grid grid-cols-2 overflow-hidden rounded border border-border">
            <button type="button" aria-pressed={shape.value === 'freehand'} className={segmentClass(shape.value === 'freehand')} title={t('mapGrid.mapGridDialog.dragToPaintTileBy')} onClick={() => shape.onChange('freehand')}>
              <Freehand className="h-3.5 w-3.5" />{t('mapGrid.mapGridDialog.copy.shapeFreehand')}
            </button>
            <button type="button" aria-pressed={shape.value === 'rectangle'} className={segmentClass(shape.value === 'rectangle')} title={t('mapGrid.mapGridDialog.dragARectangleShiftSquare')} onClick={() => shape.onChange('rectangle')}>
              <RectSelect className="h-3.5 w-3.5" />{t('mapGrid.mapGridDialog.copy.shapeRectangle')}
            </button>
          </div>
          {shape.value === 'rectangle' && (
            <p className="text-muted-foreground">{t('mapGrid.mapGridDialog.rectHint.square')} · {t('mapGrid.mapGridDialog.rectHint.fromCentre')}</p>
          )}
        </div>
      )}

      {(showBrush || showDisperseOnly) && brush && (
        <>
          {showBrush && <SliderRow label={t('mapGrid.mapGridDialog.size')} value={String(brush.radius)}>
            <div className="flex items-center gap-1">
              <Slider className="flex-1" min={1} max={15} step={1} value={[brush.radius]} onValueChange={([v]) => brush.onRadius(v)} />
              <StepButtons
                upTitle={t('mapGrid.mapGridDialog.biggerBrush')} downTitle={t('mapGrid.mapGridDialog.smallerBrush')}
                upDisabled={brush.radius >= 15} downDisabled={brush.radius <= 1}
                onUp={() => brush.onRadius(Math.min(15, brush.radius + 1))} onDown={() => brush.onRadius(Math.max(1, brush.radius - 1))}
              />
            </div>
          </SliderRow>}
          <SliderRow label={t('mapGrid.mapGridDialog.disperse')} value={`${Math.round(brush.disperse * 100)}%`}>
            <div className="flex items-center gap-1">
              <Slider className="flex-1" min={0} max={1} step={0.1} value={[brush.disperse]} onValueChange={([v]) => brush.onDisperse(Math.round(v * 10) / 10)} />
              <StepButtons
                upTitle={t('mapGrid.mapGridDialog.moreDisperse')} downTitle={t('mapGrid.mapGridDialog.lessDisperse')}
                upDisabled={brush.disperse >= 1} downDisabled={brush.disperse <= 0}
                onUp={() => brush.onDisperse(Math.min(1, Math.round((brush.disperse + 0.1) * 10) / 10))} onDown={() => brush.onDisperse(Math.max(0, Math.round((brush.disperse - 0.1) * 10) / 10))}
              />
            </div>
          </SliderRow>
        </>
      )}

      {children}

      {!!staged && staged > 0 && <p className="text-amber-600">{t('mapGrid.mapGridDialog.staged', { size: staged })}</p>}
    </ToolToaster>
  )
}
