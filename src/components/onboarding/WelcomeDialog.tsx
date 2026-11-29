// ─── Welcome dialog ──────────────────────────────────────────────────────────
// Shown once on a first launch (after setup and the render offer), and again from the start screen's Tutorials button.
// Two big buttons start the two tutorials. "Create a map" needs New Map, which only the desktop build has.

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Dices, FilePlus } from '@/components/ui/icons'
import { isTauri } from '@/lib/native-fs'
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

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) skip(); else onOpenChange(true) }}>
      <DialogContent className="max-w-[37rem]">
        <div className="space-y-8 py-5">
          <div className="space-y-3 text-center">
            <DialogTitle className="flex flex-col gap-3">
              <span className="text-[11px] font-medium">{t('startScreen.title')}</span>
              {/* Same title as the start screen; its subtitle has a line break that the dialog turns into a space. */}
              <span data-skin-display className="text-[1.65rem] font-bold leading-tight text-secondary dark:text-muted-foreground">{t('startScreen.subtitle').split('\n').join(' ')}</span>
            </DialogTitle>
            <DialogDescription>{t('onboarding.welcomeBody')}</DialogDescription>
          </div>
          <div className={desktop ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
            {desktop && (
              <button
                type="button"
                onClick={() => begin('create')}
                className="flex flex-col items-center gap-3 rounded-lg border border-border bg-background px-6 py-9 text-center transition-colors hover:bg-accent/50"
              >
                <FilePlus className="h-[3.25rem] w-[3.25rem] text-muted-foreground" />
                <span className="text-lg font-semibold">{t('onboarding.createTitle')}</span>
                <span className="text-xs text-muted-foreground">{t('onboarding.createHint')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => begin('generate')}
              className="flex flex-col items-center gap-3 rounded-lg border border-border bg-background px-6 py-9 text-center transition-colors hover:bg-accent/50"
            >
              <Dices className="h-[3.25rem] w-[3.25rem] text-muted-foreground" />
              <span className="text-lg font-semibold">{t('onboarding.generateTitle')}</span>
              <span className="text-xs text-muted-foreground">{t('onboarding.generateHint')}</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="welcome-dont-show" checked={dontShow} onCheckedChange={(c) => setDontShow(c === true)} />
            <Label htmlFor="welcome-dont-show" className="text-xs">{t('onboarding.dontShow')}</Label>
            <div className="flex-1" />
            <Button variant="ghost" size="sm" onClick={openManual}>{t('onboarding.openManual')}</Button>
            <Button variant="ghost" size="sm" onClick={skip}>{t('onboarding.skipDialog')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
