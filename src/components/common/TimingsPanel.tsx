import { useTranslation } from 'react-i18next'
import { formatDuration, type GenerationTimings } from '@/lib/rmg/stage-timer'

/** The time a generation took, in total and per stage (the stages the progress bar names). */
export default function TimingsPanel({ timings }: { timings: GenerationTimings }) {
  const { t } = useTranslation()
  // Stages under a tenth of a second are noise in a list this long.
  const shown = timings.stages.filter((s) => s.ms >= 100)
  return (
    <div>
      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{t('shared.timeTaken')}</h3>
      <table className="text-xs w-full">
        <tbody>
          <tr className="border-b border-border font-semibold"><td className="py-0.5">{t('shared.total')}</td><td className="py-0.5 text-right tabular-nums">{formatDuration(timings.totalMs)}</td></tr>
          {shown.map((s) => (
            <tr key={s.label} className="border-b border-border/50 text-muted-foreground"><td className="py-0.5">{s.label.replace(/…$/, '')}</td><td className="py-0.5 text-right tabular-nums">{formatDuration(s.ms)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
