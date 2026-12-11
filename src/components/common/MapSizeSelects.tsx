// Width and height of a map as two dropdowns. The height depends on the width (the width or half of it, see lib/map-size.ts), so it is ghosted until a
// width is chosen, and a width change that leaves the old height invalid makes the map square.

import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useTranslation } from 'react-i18next'
import { MAP_WIDTHS, mapHeightsFor, parseSizeKey, presetKey } from '@/lib/map-size'

interface Props {
  /** `"<width>x<height>"`, or '' while nothing is chosen. */
  sizeKey: string
  onChange: (sizeKey: string) => void
  disabled?: boolean
  /** Replaces the two-column grid around the selects; 'contents' lets the caller's own grid place them. */
  className?: string
  /** Height class of the two dropdowns (default h-8). */
  triggerClassName?: string
}

export default function MapSizeSelects({ sizeKey, onChange, disabled, className, triggerClassName = 'h-8' }: Props) {
  const { t } = useTranslation()
  const size = parseSizeKey(sizeKey)
  const heights = size ? mapHeightsFor(size.sizeX) : []
  return (
    <div className={className ?? "grid grid-cols-2 gap-2"}>
      <div className="space-y-1.5">
        <Label className="text-xs">{t('shared.width')}</Label>
        <Select
          value={size ? String(size.sizeX) : ''}
          onValueChange={(v) => {
            const width = Number(v)
            onChange(presetKey({ sizeX: width, sizeZ: size && mapHeightsFor(width).includes(size.sizeZ) ? size.sizeZ : width }))
          }}
          disabled={disabled}
        >
          <SelectTrigger className={`${triggerClassName} text-sm`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {MAP_WIDTHS.map((w) => <SelectItem key={w} value={String(w)}>{w}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">{t('shared.height')}</Label>
        <Select
          value={size ? String(size.sizeZ) : ''}
          onValueChange={(v) => size && onChange(presetKey({ sizeX: size.sizeX, sizeZ: Number(v) }))}
          disabled={disabled || !size}
        >
          <SelectTrigger className={`${triggerClassName} text-sm`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {heights.map((h) => <SelectItem key={h} value={String(h)}>{h}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
