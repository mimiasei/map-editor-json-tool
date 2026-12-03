// ─── Map Grid — the steps of a map made from a picture ─────────────────────────
// The flow spans three places (the dialog that made the land, the Map Grid tools, Generate on map). This strip lists the steps in order
// and each one arms the tool it names (or opens the dialog), so nobody has to know where to look. It only reads state; every action is
// the tool's own button.

import { Check, X } from '@/components/ui/icons'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export interface ImageMapGuideProps {
  regionTiles: number
  cities: number
  onTool: (hotkeyId: string) => void
  onFinish: () => void
  onClose: () => void
}

export default function ImageMapGuide({ regionTiles, cities, onTool, onFinish, onClose }: ImageMapGuideProps) {
  const { t } = useTranslation()
  const steps: { id: string; label: string; hint: string; done: boolean; run?: () => void; primary?: boolean }[] = [
    { id: 'land', label: t('mapGrid.mapGridDialog.imageGuide.land'), hint: t('mapGrid.mapGridDialog.imageGuide.landHint'), done: true },
    { id: 'biomes', label: t('mapGrid.mapGridDialog.imageGuide.biomes'), hint: t('mapGrid.mapGridDialog.imageGuide.biomesHint'), done: false, run: () => onTool('toolTerrain') },
    { id: 'regions', label: t('mapGrid.mapGridDialog.imageGuide.regions'), hint: t('mapGrid.mapGridDialog.imageGuide.regionsHint'), done: regionTiles > 0, run: () => onTool('toolRegions') },
    { id: 'cities', label: t('mapGrid.mapGridDialog.imageGuide.cities'), hint: t('mapGrid.mapGridDialog.imageGuide.citiesHint'), done: cities > 0, run: () => onTool('toolSpawner') },
    { id: 'finish', label: t('mapGrid.mapGridDialog.imageGuide.finish'), hint: t('mapGrid.mapGridDialog.imageGuide.finishHint'), done: false, run: onFinish, primary: true },
  ]
  return (
    <div className="flex items-center gap-1.5 border-b border-border bg-muted/40 px-4 py-1 text-xs shrink-0" data-nodrag>
      <span className="mr-1 shrink-0 font-medium">{t('mapGrid.mapGridDialog.imageGuide.title')}</span>
      {steps.map((s, i) => (
        <Button
          key={s.id}
          variant={s.primary ? 'default' : 'outline'}
          size="sm"
          className="h-6 shrink-0 gap-1 px-2 text-xs"
          title={s.hint}
          disabled={!s.run}
          onClick={s.run}
        >
          {s.done ? <Check className="h-3 w-3 text-emerald-600" /> : <span className="tabular-nums text-muted-foreground">{i + 1}</span>}
          {s.label}
        </Button>
      ))}
      <Button variant="ghost" size="icon" className="ml-auto h-6 w-6 shrink-0" title={t('mapGrid.mapGridDialog.imageGuide.close')} onClick={onClose}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
