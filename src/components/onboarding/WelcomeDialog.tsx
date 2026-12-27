// ─── Welcome dialog ──────────────────────────────────────────────────────────
// Shown once on a first launch (after setup and the render offer), and again from the start screen's Tutorials button.
// Two cards start the two tutorials (each says so, with its step count). "Create a map" needs New Map, which only the desktop build has.

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ArrowRight, BookOpen, Dices, FilePlus, GraduationCap } from '@/components/ui/icons'
import { isTauri } from '@/lib/native-fs'
import { TOURS } from '@/lib/onboarding/tours'
import { useOnboardingStore, type TourId } from '@/store/useOnboardingStore'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function WelcomeDialog({ open, onOpenChange }: Props) {
  const { t } = useTranslation()
  const startTour = useOnboardingStore((s) => s.startTour)
  const setWelcomeDismissed = useOnboardingStore((s) => s.setWelcomeDismissed)
  const [dontShow, setDontShow] = useState(false)
  const desktop = isTauri()

  const begin = (id: TourId) => {
    onOpenChange(false)
    startTour(id)
  }
  // Leaves the welcome as it is (not dismissed for good) and opens the manual.
  const openManual = () => {
    onOpenChange(false)
    window.dispatchEvent(new Event('oe:manual'))
  }
  const skip = () => {
    if (dontShow) setWelcomeDismissed(true)
    onOpenChange(false)
  }

  const cards: { id: TourId; icon: typeof Dices; title: string; hint: string }[] = [
    ...(desktop ? [{ id: 'create' as const, icon: FilePlus, title: t('onboarding.createTitle'), hint: t('onboarding.createHint') }] : []),
    { id: 'generate', icon: Dices, title: t('onboarding.generateTitle'), hint: t('onboarding.generateHint') },
  ]

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) skip(); else onOpenChange(true) }}>
      {/* Radix would focus the first card on open and draw its focus ring around "Create a map", which reads as a recommended choice. */}
      <DialogContent className="max-w-[40rem] gap-0 overflow-hidden p-0 sm:rounded-2xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogDescription className="sr-only">{t('onboarding.welcomeBody')}</DialogDescription>
        <div className="flex flex-col items-center gap-2.5 px-10 pb-7 pt-9 text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
            <GraduationCap className="h-3.5 w-3.5" />{t('onboarding.eyebrow')}
          </span>
          {/* The editor's name is the heading; the game is the subtitle. The start screen's subtitle has a line break that the dialog turns into a space. */}
          <DialogTitle className="flex flex-col items-center gap-2.5">
            <span data-skin-display className="text-4xl font-bold leading-tight text-foreground">{t('startScreen.subtitle').split('\n').join(' ')}</span>
            <span className="text-[15px] font-medium text-primary">{t('startScreen.title')}</span>
          </DialogTitle>
        </div>
        <div className="space-y-3.5 px-8 pb-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">{t('onboarding.sectionTitle')}</p>
          <div className={desktop ? 'grid grid-cols-2 gap-3.5' : 'grid grid-cols-1 gap-3.5'}>
            {cards.map(({ id, icon: Icon, title, hint }) => (
              <button
                key={id}
                type="button"
                onClick={() => begin(id)}
                className="group flex flex-col gap-4 rounded-xl border border-border bg-card p-5 text-left shadow-sm transition-all hover:border-primary/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-xl bg-accent p-3 text-primary"><Icon className="h-8 w-8" /></span>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                    {t('onboarding.steps', { count: TOURS[id].length })}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="text-xl font-bold leading-tight">{title}</div>
                  <div className="text-[13px] text-muted-foreground">{hint}</div>
                </div>
                <span className="flex items-center justify-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-[13px] font-semibold text-primary-foreground transition-colors group-hover:bg-primary/90">
                  {t('onboarding.startTutorial')}<ArrowRight className="h-4 w-4" />
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 border-t border-border bg-muted/50 px-8 py-4">
          <Checkbox id="welcome-dont-show" checked={dontShow} onCheckedChange={(c) => setDontShow(c === true)} />
          <Label htmlFor="welcome-dont-show" className="text-[12.5px] font-medium">{t('onboarding.dontShow')}</Label>
          <div className="flex-1" />
          <Button variant="outline" size="sm" className="gap-2" onClick={openManual}><BookOpen className="h-4 w-4" />{t('onboarding.openManual')}</Button>
          <Button variant="ghost" size="sm" onClick={skip}>{t('onboarding.skipDialog')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
