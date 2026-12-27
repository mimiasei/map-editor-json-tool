// What an artifact gives, as a clear list: one row per effect with its amount large and coloured (green: helps the owner, red: hurts
// them), who it affects and how it grows with upgrades. Read from the artifact's bonuses (see describeArtifactEffects), not from its
// text, which mixes ranges and icon tags.

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { describeArtifactEffects, type ArtifactEffect } from '@/lib/artifact-effects'
import { useCatalogStore } from '@/store/useCatalogStore'
import { localName } from '@/lib/catalog/local-name'
import type { CatalogArtifact } from '@/lib/catalog/types'

const TONE_CLASSES = {
  positive: { amount: 'text-emerald-600 dark:text-emerald-400', row: 'border-emerald-500/25 bg-emerald-500/5' },
  negative: { amount: 'text-red-600 dark:text-red-400', row: 'border-red-500/25 bg-red-500/5' },
  neutral: { amount: 'text-muted-foreground', row: 'border-border bg-card' },
} as const

function EffectRow({ effect }: { effect: ArtifactEffect }) {
  const { t } = useTranslation()
  const tone = TONE_CLASSES[effect.tone]
  const who = effect.target === 'hero' ? null : t(`catalog.gameDatabaseDialog.effectTarget.${effect.target}`)
  return (
    <li className={`flex items-center gap-4 rounded-lg border px-4 py-2.5 ${tone.row}`}>
      <span className={`w-20 shrink-0 text-right text-xl font-bold tabular-nums ${tone.amount}`}>{effect.amount || '•'}</span>
      <span className="min-w-0 flex-1">
        <span className="font-medium">{effect.label}</span>
        {(who || effect.fromLevel) && (
          <span className="ml-2 text-xs text-muted-foreground">
            {[who, effect.fromLevel ? t('catalog.gameDatabaseDialog.effectFromLevel', { level: effect.fromLevel }) : null].filter(Boolean).join(' · ')}
          </span>
        )}
      </span>
      {effect.perLevel && <span className="shrink-0 text-xs text-muted-foreground">{t('catalog.gameDatabaseDialog.effectPerLevel', { amount: effect.perLevel })}</span>}
    </li>
  )
}

export default function ArtifactEffects({ artifact }: { artifact: CatalogArtifact }) {
  const { t } = useTranslation()
  const catalog = useCatalogStore((s) => s.catalog)
  const effects = useMemo(
    () =>
      describeArtifactEffects(artifact.raw, {
        spell: (id) => { const s = catalog?.spells.find((x) => x.id === id); return s ? localName(catalog, 'spells', s) : id },
        skill: (id) => { const s = catalog?.skills.find((x) => x.id === id); return s ? localName(catalog, 'skills', s) : id },
      }),
    [artifact.raw, catalog],
  )
  if (effects.length === 0) return null
  const groups: ['gives' | 'drawbacks' | 'other', ArtifactEffect[]][] = [
    ['gives', effects.filter((e) => e.tone === 'positive')],
    ['drawbacks', effects.filter((e) => e.tone === 'negative')],
    ['other', effects.filter((e) => e.tone === 'neutral')],
  ]
  const maxLevel = typeof artifact.raw?.maxLevel === 'number' ? artifact.raw.maxLevel : undefined
  return (
    <div className="space-y-4">
      {groups.filter(([, list]) => list.length > 0).map(([id, list]) => (
        <div key={id} className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t(`catalog.gameDatabaseDialog.effectGroup.${id}`)}</p>
          <ul className="space-y-1.5">{list.map((e, i) => <EffectRow key={`${e.label}-${i}`} effect={e} />)}</ul>
        </div>
      ))}
      {maxLevel !== undefined && effects.some((e) => e.perLevel) && (
        <p className="text-xs text-muted-foreground">{maxLevel >= 999 ? t('catalog.gameDatabaseDialog.effectNoCap') : t('catalog.gameDatabaseDialog.effectMaxLevel', { level: maxLevel })}</p>
      )}
    </div>
  )
}
