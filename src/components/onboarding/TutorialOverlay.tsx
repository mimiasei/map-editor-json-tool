// ─── Tutorial overlay ────────────────────────────────────────────────────────
// Draws the pulsing ring around the element the current step names, plus a small card with the text. Nothing is dimmed or blocked:
// the user clicks the real element, and a capture-phase listener notices it and moves to the next step. The target is looked up
// by polling, since paint tools and dialogs appear only after an earlier step's click.

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { TOURS, type TourStep } from '@/lib/onboarding/tours'
import { useOnboardingStore } from '@/store/useOnboardingStore'

const RING_PAD = 4
const CARD_WIDTH = 340
const CARD_GAP = 14

function findTarget(step: TourStep): HTMLElement | null {
  for (const selector of step.targets) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) return el
    }
  }
  return null
}

function sameRect(a: DOMRect | null, b: DOMRect | null) {
  if (a === null || b === null) return a === b
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

export default function TutorialOverlay() {
  const { t } = useTranslation()
  const activeTour = useOnboardingStore((s) => s.activeTour)
  const step = useOnboardingStore((s) => s.step)
  const goToStep = useOnboardingStore((s) => s.goToStep)
  const endTour = useOnboardingStore((s) => s.endTour)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const steps = activeTour ? TOURS[activeTour] : null
  const current = steps?.[step] ?? null
  const last = steps !== null && step === steps.length - 1

  useEffect(() => {
    if (!current) return
    const tick = () => {
      const el = findTarget(current)
      const next = el ? el.getBoundingClientRect() : null
      setRect((prev) => (sameRect(prev, next) ? prev : next))
    }
    tick()
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [current])

  useEffect(() => {
    if (!current || !steps) return
    const advance = () => {
      if (last) endTour(true)
      else goToStep(step + 1)
    }
    const onClick = (e: MouseEvent) => {
      if (current.advance !== 'click' || !(e.target instanceof Element)) return
      if (current.targets.some((selector) => e.target instanceof Element && e.target.closest(selector))) advance()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') endTour(false) }
    document.addEventListener('click', onClick, true)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [current, steps, last, step, goToStep, endTour])

  if (!activeTour || !steps || !current) return null

  // Below the target when there is room, otherwise above; centred on it and kept inside the window.
  let cardStyle: React.CSSProperties = { left: '50%', bottom: 24, transform: 'translateX(-50%)' }
  if (rect) {
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - CARD_WIDTH / 2), window.innerWidth - CARD_WIDTH - 8)
    const below = rect.bottom + RING_PAD + CARD_GAP + 200 < window.innerHeight
    cardStyle = below ? { left, top: rect.bottom + RING_PAD + CARD_GAP } : { left, bottom: window.innerHeight - rect.top + RING_PAD + CARD_GAP }
    // A target that fills the window (the map viewport) gets the card at the bottom instead.
    if (rect.height > window.innerHeight * 0.6) cardStyle = { left: '50%', bottom: 24, transform: 'translateX(-50%)' }
  }
  // The step keys are built from the tour table, so the typed key union cannot see them.
  const tx = t as (key: string) => string
  const base = `onboarding.${activeTour}.${current.key}`

  return createPortal(
    <>
      {rect && (
        <div
          aria-hidden
          className="animate-tutorial-pulse pointer-events-none fixed z-[200] rounded-lg border-4 border-amber-400"
          style={{ left: rect.left - RING_PAD, top: rect.top - RING_PAD, width: rect.width + RING_PAD * 2, height: rect.height + RING_PAD * 2 }}
        />
      )}
      {/* pointer-events auto: an open modal dialog sets pointer-events none on the body, which the card would inherit. */}
      <div
        role="dialog"
        aria-label={tx(`${base}Title`)}
        className="fixed z-[201] space-y-3 rounded-lg border border-amber-500/60 bg-card px-6 py-5 text-card-foreground shadow-xl"
        style={{ ...cardStyle, width: CARD_WIDTH, pointerEvents: 'auto' }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">{tx(`${base}Title`)}</h3>
          <span className="shrink-0 text-xs text-muted-foreground">{step + 1} / {steps.length}</span>
        </div>
        <p className="text-xs text-muted-foreground">{tx(`${base}Body`)}</p>
        <div className="flex items-center gap-1 pt-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => endTour(false)}>
            {t('onboarding.skip')}
          </Button>
          <div className="flex-1" />
          {step > 0 && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => goToStep(step - 1)}>
              {t('onboarding.back')}
            </Button>
          )}
          {current.advance === 'next' && (
            <Button size="sm" className="h-7 px-3 text-xs" onClick={() => (last ? endTour(true) : goToStep(step + 1))}>
              {last ? t('onboarding.done') : t('onboarding.next')}
            </Button>
          )}
        </div>
      </div>
    </>,
    document.body,
  )
}
