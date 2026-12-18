/* eslint-disable i18next/no-literal-string -- the dev menu is English only on purpose */
// ─── Dev menu (hold Ctrl+Alt and type l, u, f, f, e) ─────────────────────────
// Deliberately plain and English only: a place for admin features that users never see. First feature: the hero shots for the start screen.

import { useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { isTauri } from '@/lib/native-fs'

/** The start screen's picture frame is 500x165 CSS px and is drawn at up to 2x on a 200% display (it covers the frame one picture pixel per screen pixel), plus 10 px each way so the frame can slide over the picture. Shots are physical pixels of the app window. */
export const HERO_SHOT_WIDTH = 500 * 2 + 10
export const HERO_SHOT_HEIGHT = 165 * 2 + 10

/** `stay`: one shot of the middle of the view as it is, without moving the camera. */
export interface HeroShotsRequest { count: number; stay?: boolean; handled: boolean }

export default function DevMenuDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [count, setCount] = useState(5)
  const [note, setNote] = useState('')

  const start = (stay = false) => {
    // The Map Grid answers by setting `handled`; with no grid open nothing does.
    const request: HeroShotsRequest = { count: stay ? 1 : count, stay, handled: false }
    window.dispatchEvent(new CustomEvent<HeroShotsRequest>('oe:dev-hero-shots', { detail: request }))
    if (request.handled) { setNote(''); onOpenChange(false) } else setNote('Open the Map Grid on a map first: the shots are taken of its current view.')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md space-y-4">
        <DialogTitle>Dev menu</DialogTitle>
        <div className="space-y-2">
          <p className="text-sm font-medium">Hero shots for the start screen</p>
          <p className="text-xs text-muted-foreground">
            Takes {HERO_SHOT_WIDTH}x{HERO_SHOT_HEIGHT} px screenshots (enough to cover the frame on a 200% display) of the Map Grid view, zoom as it is now, at random spots, and saves them in Pictures/Screenshots. The view must be at least that big.
          </p>
          <div className="flex items-center gap-3">
            <Slider min={1} max={30} step={1} value={[count]} onValueChange={(v) => setCount(v[0])} className="flex-1" />
            <span className="w-8 text-right text-sm tabular-nums">{count}</span>
          </div>
          {!isTauri() && <p className="text-xs text-destructive">Desktop build only.</p>}
          {note && <p className="text-xs text-destructive">{note}</p>}
          <div className="flex gap-2">
            <Button onClick={() => start()} disabled={!isTauri()}>Take {count} {count === 1 ? 'shot' : 'shots'}</Button>
            <Button variant="outline" onClick={() => start(true)} disabled={!isTauri()}>One shot here (camera stays)</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
