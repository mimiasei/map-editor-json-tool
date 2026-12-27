// ─── What an artifact grants, read from its bonuses ──────────────────────────
// The artifact's own text mixes ranges, percentages and icon tags ("+4-6 [icon:SP] Spell Power, then +10% ..."), which hides what it
// actually does. DB/items entries carry the numbers as `bonuses[] { type, parameters, upgrade { increment, levelStep }, activationLevel }`;
// this turns them into one row per effect: what changes, by how much, how it grows with upgrades, and whether it helps or hurts the
// owner. Bonus shapes follow artifact-bonus-catalog.ts (checked against all 332 Core.zip artifacts, Dec 2026); a shape that is not
// covered becomes an "other" row that names the raw type instead of being dropped.

import {
  BATTLE_HERO_ATTRIBUTES,
  DAMAGE_MOD_OPTIONS,
  HERO_ATTRIBUTES,
  MAGIC_SCHOOL_OPTIONS_WITH_NEUTRAL,
  UNIT_ATTRIBUTES,
  attributeById,
  type AttributeDef,
} from '@/lib/artifact-bonus-catalog'

type Raw = Record<string, unknown>

export type EffectTone = 'positive' | 'negative' | 'neutral'
/** Who is affected: the owner, the enemy hero, or the owner's creatures. */
export type EffectTarget = 'hero' | 'enemy' | 'creatures' | 'enemyCreatures' | 'city'

export interface ArtifactEffect {
  /** What changes ("Spell Power", "Spell: Fireball is always known"). */
  label: string
  /** The amount as shown ("+4", "−10%", "") — empty for effects without a number. */
  amount: string
  /** How the amount grows ("+2" per upgrade level), when it does. */
  perLevel?: string
  tone: EffectTone
  target: EffectTarget
  /** The artifact level this effect starts at (activationLevel), when above 1. */
  fromLevel?: number
}

export interface EffectNames {
  spell: (id: string) => string
  skill: (id: string) => string
}

// Attributes where a lower number is the better one (a negative cost/cooldown/penalty is a benefit).
const LOWER_IS_BETTER = new Set(['magicCdBonus', 'manaCostBonus', 'landscapePenaltyPerBonus', 'abilityCdBonus', 'inComingDebuffDuration'])

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : undefined
}

const round = (v: number): number => Math.round(v * 1000) / 1000

function signed(value: number, percent: boolean): string {
  const shown = round(percent ? value * 100 : value)
  return `${shown > 0 ? '+' : shown < 0 ? '−' : ''}${Math.abs(shown)}${percent ? '%' : ''}`
}

function toneOf(value: number, lowerIsBetter = false): EffectTone {
  if (value === 0) return 'neutral'
  return (value > 0) !== lowerIsBetter ? 'positive' : 'negative'
}

const humanize = (sid: string): string => sid.replace(/_(artifact|bonus|buff)$/g, '').split('_').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')

export function describeArtifactEffects(raw: Raw | undefined, names: EffectNames): ArtifactEffect[] {
  const bonuses = Array.isArray(raw?.bonuses) ? (raw?.bonuses as Raw[]) : []
  const out: ArtifactEffect[] = []

  for (const bonus of bonuses) {
    const type = typeof bonus.type === 'string' ? bonus.type : ''
    const p = Array.isArray(bonus.parameters) ? (bonus.parameters as string[]).map(String) : []
    const upgrade = (bonus.upgrade ?? {}) as Raw
    const increment = num(upgrade.increment) ?? 0
    const level = num(bonus.activationLevel)
    const fromLevel = level !== undefined && level > 1 ? level : undefined
    const enemy = bonus.receiverAllegiance === 'enemy'
    const creaturesTarget: EffectTarget = enemy ? 'enemyCreatures' : 'creatures'

    // A numeric bonus on a named attribute, with its growth per upgrade.
    const numeric = (def: AttributeDef, value: number, target: EffectTarget): ArtifactEffect => {
      const percent = def.valueKind === 'percent'
      const lowerBetter = LOWER_IS_BETTER.has(def.id)
      // An effect aimed at the enemy hero is good for the owner when it lowers something good, so it reads the other way round.
      const tone = toneOf(enemy ? -value : value, lowerBetter)
      return {
        label: def.label,
        amount: signed(value, percent),
        perLevel: increment !== 0 ? signed(increment, percent) : undefined,
        tone,
        target,
        fromLevel,
      }
    }
    const flag = (label: string, target: EffectTarget = 'hero'): ArtifactEffect => ({ label, amount: '', tone: 'positive', target, fromLevel })

    if (type === 'heroStat' || type === 'heroStatBattle') {
      const key = p[0]
      const target: EffectTarget = enemy ? 'enemy' : 'hero'
      const battleOnly = type === 'heroStatBattle'
      if (key === 'magicSidSet' && p[1]) { out.push(flag(`Always knows ${names.spell(p[1])}`)); continue }
      if (key === 'magicCostSidSet' && p[1]) {
        const cost = num(p[2])
        out.push(cost !== undefined && cost <= -999 ? flag(`${names.spell(p[1])} costs no mana`) : { label: `${names.spell(p[1])} mana cost`, amount: signed(cost ?? 0, false), tone: toneOf(cost ?? 0, true), target, fromLevel })
        continue
      }
      if (key === 'magicSchoolSet') {
        const school = MAGIC_SCHOOL_OPTIONS_WITH_NEUTRAL.find((s) => s.id === p[1])?.label ?? humanize(p[1] ?? '')
        const amount = num(p[3]) ?? 0
        out.push({ label: `${school} spell level`, amount: signed(amount, false), tone: toneOf(enemy ? -amount : amount), target, fromLevel })
        continue
      }
      // One bonus per school (Ancient Idol lists all five), so the school goes in the label or the same row repeats.
      if (key === 'magicCounterSet') {
        const school = MAGIC_SCHOOL_OPTIONS_WITH_NEUTRAL.find((o) => o.id === p[1])?.label ?? humanize(p[1] ?? '')
        out.push(flag(`Can cast several ${school} spells`))
        continue
      }
      if (key === 'minAllowedMagicRank') { out.push({ label: `Spells of rank ${p[1]} and above are blocked in battle`, amount: '', tone: enemy ? 'positive' : 'neutral', target, fromLevel }); continue }
      const def = attributeById(battleOnly ? BATTLE_HERO_ATTRIBUTES : HERO_ATTRIBUTES, key) ?? attributeById(HERO_ATTRIBUTES, key)
      if (def) {
        if (def.valueKind === 'boolean') { out.push({ ...flag(def.label, target), tone: enemy ? 'negative' : 'positive' }); continue }
        const value = num(p[1])
        if (value !== undefined) { out.push(numeric(def, value, target)); continue }
      }
    }

    if (type === 'unitStat' || type === 'unitBoolStat') {
      if (type === 'unitBoolStat' && p[0] === 'alwaysCounter') { out.push(flag('Creatures always counterattack', creaturesTarget)); continue }
      const mod = DAMAGE_MOD_OPTIONS.find((o) => o.parameters[0] === p[0] && o.parameters[1] === p[1] && o.parameters[2] === p[2])
      if (mod) {
        if (mod.id === 'ignore-magic-resist') { out.push(flag(mod.label, creaturesTarget)); continue }
        const value = num(p[3])
        if (value !== undefined) { out.push({ label: mod.label, amount: signed(value, true), tone: toneOf(value, mod.id === 'incoming-magic'), target: creaturesTarget, fromLevel }); continue }
      }
      const def = attributeById(UNIT_ATTRIBUTES, p[0])
      const value = num(p[1])
      if (def && value !== undefined) { out.push(numeric(def, value, creaturesTarget)); continue }
    }

    if (type === 'sideRes') {
      const value = num(p[1])
      if (value !== undefined) {
        out.push({ label: `${humanize(p[0] ?? 'resource')} each day`, amount: signed(value, false), perLevel: increment !== 0 ? signed(increment, false) : undefined, tone: toneOf(value), target: 'hero', fromLevel })
        continue
      }
    }
    if (type === 'sideFactionRes') { out.push({ label: 'Faction resource each day', amount: signed(num(p[0]) ?? 0, false), tone: 'positive', target: 'hero', fromLevel }); continue }
    if (type === 'cityUnitsIncrementPer') {
      const value = num(p[1])
      if (value !== undefined) { out.push({ label: 'Creature growth in cities', amount: signed(value, true), tone: toneOf(value), target: 'city', fromLevel }); continue }
    }
    if (type === 'heroTemporallyActiveSubSkills' && p[0]) { out.push(flag(`Grants the skill ${names.skill(p[0])}`)); continue }
    if (type === 'heroMagicAddition' && p[0]) { out.push(flag(`Adds the spell ${names.spell(p[0])}`)); continue }
    if (type === 'heroMagicReplace' && p[0] && p[1]) { out.push(flag(`${names.spell(p[0])} becomes ${names.spell(p[1])}`)); continue }
    if (type === 'itemRandomRewardBonus') continue

    // Whatever is left: a combat ability or buff, or a shape the catalog does not cover. Name it rather than hide it.
    const named = p.length > 1 ? humanize(p[p.length - 1]) : humanize(type)
    out.push({ label: type === 'battleSubskillBonus' ? `Combat effect: ${named}` : humanize(type) + (p.length ? `: ${p.join(', ')}` : ''), amount: '', tone: 'neutral', target: enemy ? 'enemy' : 'hero', fromLevel })
  }
  return out
}

/** The effects as short lines for a picker card ("Attack +2", "Spell Power −4"): numbers first, then flags, at most `max` lines. */
export function summarizeArtifactEffects(effects: ArtifactEffect[], max = 3): string {
  // Numbers lead; the all-schools flag rows (Ancient Idol lists five) come last and fold into the "more" count.
  const lines = [...effects.filter((e) => e.amount), ...effects.filter((e) => !e.amount)].map((e) => (e.amount ? `${e.label} ${e.amount}` : e.label))
  const shown = lines.slice(0, max)
  if (lines.length > max) shown[max - 1] = `+${lines.length - max + 1} more`
  return shown.join('\n')
}
