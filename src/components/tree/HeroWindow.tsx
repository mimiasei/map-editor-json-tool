// ─── The game's hero window, as the custom hero editor's "Game view" ─────────
// Layout: every position and size below is the game's own HERO WINDOW prefab (read from the install's level11, Nov 2026),
// in the prefab's units: a 798 x 912 canvas, origin in the middle, y up (see `box`). The art is the game's sprites,
// extracted on demand from the user's own install by the sidecar (the Game skin extraction; never shipped), so without them
// the same layout renders as plain panels. Colours and text are ours: the font is not extracted, and the banner colour is
// one of the game's nine player colours (this editor has no player, so it keeps the first, red).
//
// Not modelled on purpose: the game's filter/sort row is drawn but inert, the portrait's level/energy gauges are empty
// tracks, and the three sub-class slots beside the class icon are empty (the hero JSON carries nothing for them).
// Start artifacts are shown in the backpack: heroes have no artifact field, a generated quest hands them over (see
// hero-start-items.ts), so which doll slot an item ends up in is the game's doing.

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2 } from '@/components/ui/icons'
import { CatalogIcon, heroPortraitPath, thumbnailPath } from '@/lib/catalog/thumbnails'
import { useCatalogEntries } from '@/components/common/EntityCombobox'
import { EntityPickList, HeroSlotPopover } from '@/components/tree/HeroSlotPopover'
import { useHeroArt } from '@/hooks/useHeroArt'
import { HoverTip, RichText } from '@/components/tree/HeroTip'
import { extractUiSkin, heroSprites, type HeroSprite } from '@/lib/ui-skin'
import { getGameDir } from '@/lib/game-dir'
import { isTauri } from '@/lib/native-fs'
import type { EntityEntry } from '@/schema/entities'
import type { HeroSkillEntry, HeroSquadEntry, HeroStats } from '@/types/hero-definition'

type Art = Record<string, HeroSprite> | null

// The grid picker's popover: four cards across.
const PICKER_WIDTH = 640

const CW = 798
const CH = 912

/** A rectangle given the prefab's way: centre (cx, cy) from the window's middle, y up. */
function box(cx: number, cy: number, w: number, h: number): CSSProperties {
  return { position: 'absolute', left: CW / 2 + cx - w / 2, top: CH / 2 - cy - h / 2, width: w, height: h }
}

// Measured on a game screenshot (1.49 px per unit): the first slot row's top is ~30 units below the filter icons' centre and the dark panel's top
// ~23.5 units below it; the grid maths alone put them at ~14.6 and ~19.
const BACKPACK_TOP_GAP = 15

// Picked by the user with the temporary toaster: a soft shadow below the window, following its outline.
const SHADOW = 'drop-shadow(0px 12px 24px rgba(0,0,0,0.6))'

const SERIF = "Georgia, 'Times New Roman', serif"
const CREAM = '#f3e9d2'

// The 14 equipment slots of the doll, as (x, y) from the panel's slot area centre, with the silhouette the game draws in
// each. They hold nothing here (see the header note).
const DOLL_SLOTS: Array<[number, number, string]> = [
  [-112, 167, 'banner'], [0, 167, 'helmet'], [113, 167, 'cloak'],
  [-112, 90, 'rings'], [0, 90, 'armor'], [113, 90, 'rings'],
  [-112, 12, 'righthand'], [0, 12, 'belt'], [113, 12, 'lefthand'],
  [-112, -66, 'sundries'], [113, -66, 'sundries'],
  [-112, -143, 'sundries'], [113, -143, 'sundries'], [0, -101, 'boots'],
]

// The filter icons in the order the game lays them out, as x from the row's left edge, with the sid of the text its hover shows
// (the sword is "Main Hand" and the shield "Off Hand", read off the game's own hover boxes).
const FILTER_ICONS: Array<[number, string, string]> = [
  [10, 'all', 'artifactslot_all'], [34, 'armor', 'artifactslot_armor'], [58, 'helmet', 'artifactslot_head'], [83, 'cloak', 'artifactslot_back'],
  [107, 'belt', 'artifactslot_belt'], [131, 'boots', 'artifactslot_boots'], [156, 'righthand', 'artifactslot_lefthand'],
  [180, 'lefthand', 'artifactslot_righthand'], [204, 'banner', 'artifactslot_unic'], [229, 'rings', 'artifactslot_ring'],
  [253, 'sundries', 'artifactslot_item'],
]

// Row by row, in the order of the prefab's children.
const STAT_TILES: Array<{ key: 'offence' | 'spellPower' | 'luck' | 'defence' | 'intelligence' | 'moral'; icon: string }> = [
  { key: 'offence', icon: 'hero_icon_stats_attack' },
  { key: 'spellPower', icon: 'hero_icon_stats_spellpower' },
  { key: 'luck', icon: 'hero_icon_stats_luck' },
  { key: 'defence', icon: 'hero_icon_stats_defence' },
  { key: 'intelligence', icon: 'hero_icon_stats_intelligence' },
  { key: 'moral', icon: 'hero_icon_stats_morale' },
]

const byId = (list: EntityEntry[]) => new Map(list.map((e) => [e.id, e]))

type StatKey = (typeof STAT_TILES)[number]['key']
type GameWindowKey =
  | 'emptyUnit' | 'emptyArtifact' | 'emptySkill' | 'spellBook' | 'biography' | 'biographyPlaceholder' | 'namePlaceholder'
  | 'pickPortrait' | 'pickSpecialization' | 'startLevel'
  | `stats.${StatKey}`

const MAX_SKILLS = 6
const SKILL_SLOTS = 8
const MAX_UNITS = 7
const MAX_ARTIFACTS = 20
const BACKPACK_COLS = 4

// ─── Art helpers ─────────────────────────────────────────────────────────────

function Img({ art, k, at, style }: { art: Art; k: string; at: CSSProperties; style?: CSSProperties }) {
  const s = art?.[k]
  if (!s) return null
  return <img src={s.url} alt="" draggable={false} style={{ ...at, ...style, pointerEvents: 'none' }} />
}

/** A sprite with a 9-slice border (the game's Image "Sliced"), or a plain stretch when it has none. */
function Nine({ art, k, at, scale }: { art: Art; k: string; at: CSSProperties; scale?: number }) {
  const s = art?.[k]
  if (!s) return null
  const [t, r, b, l] = s.border
  if (t + r + b + l === 0) return <Img art={art} k={k} at={at} style={{ objectFit: 'fill' }} />
  const sc = scale ?? (at.width as number) / s.w
  const widths = `${t * sc}px ${r * sc}px ${b * sc}px ${l * sc}px`
  return (
    <div
      style={{
        ...at,
        boxSizing: 'border-box',
        borderStyle: 'solid',
        borderWidth: widths,
        borderImage: `url("${s.url}") ${t} ${r} ${b} ${l} fill / ${widths} stretch`,
        pointerEvents: 'none',
      }}
    />
  )
}

/** Plain stand-in for a panel when the art is not extracted. */
function Plain({ art, at, radius = 8 }: { art: Art; at: CSSProperties; radius?: number }) {
  if (art) return null
  return <div style={{ ...at, background: '#171b22', border: '1px solid #2a313d', borderRadius: radius, pointerEvents: 'none' }} />
}

/** One of the game's square slots (equipment or backpack), at a prefab rectangle. */
function SlotFrame({ art, at, layers }: { art: Art; at: CSSProperties; layers: string[] }) {
  return (
    <>
      <Plain art={art} at={at} radius={6} />
      {layers.map((k) => (
        <Img key={k} art={art} k={k} at={at} />
      ))}
    </>
  )
}

/** Scales the 912-high canvas down to what the dialog can show. */
function useFitScale(): number {
  const [h, setH] = useState(() => window.innerHeight)
  useEffect(() => {
    const on = () => setH(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // Follows the window height, never wider than the dialog (940px) and never below 0.9, the size the user picked as the smallest.
  return Math.max(0.9, Math.min(940 / CW, h / CH))
}

// ─── The window ──────────────────────────────────────────────────────────────

export interface HeroWindowProps {
  name: string
  onNameChange: (text: string) => void
  description: string
  onDescriptionChange: (text: string) => void
  /** The faction's name (the faction panel) and the class type's name, joined in the sub-header. */
  factionLabel: string
  classLabel: string
  classType: 'might' | 'magic'
  /** The hero's faction id, which picks the class badge (might_<faction>_icon). */
  fraction: string
  icon: string
  onPickPortrait: () => void
  level: number
  onLevelChange: (level: number) => void
  stats: HeroStats
  onStatsChange: (stats: HeroStats) => void
  squad: HeroSquadEntry[]
  onSquadChange: (rows: HeroSquadEntry[]) => void
  skills: HeroSkillEntry[]
  onSkillsChange: (rows: HeroSkillEntry[]) => void
  artifacts: { sid: string }[]
  onArtifactsChange: (rows: { sid: string }[]) => void
  specialization: string
  specializationOptions: EntityEntry[]
  onSpecializationChange: (id: string) => void
  /** The game's texts by lower-cased sid (class and slot names, mana and movement). */
  texts: Record<string, string>
  /** The class's description and the hint to click for its elite classes, joined. */
  classDescription: string
  /** The chosen specialization's name and description, numbers filled in. */
  specName: string
  specDescription: string
  /** The start-spell list editor (shared with the form), shown from the spell book button. */
  spellsEditor: ReactNode
}

export default function HeroWindow(p: HeroWindowProps) {
  const { t } = useTranslation()
  const art = useHeroArt()
  const scale = useFitScale()
  const [bioOpen, setBioOpen] = useState(false)

  // The faction's own class badge once it is extracted; until then the generic warrior sprite (might only).
  const classBadge = thumbnailPath(`${p.classType}_${p.fraction}_icon`)
  const creatures = useCatalogEntries('creature')
  const artifactEntries = useCatalogEntries('artifact')
  const skillEntries = useCatalogEntries('skill')
  const creatureById = useMemo(() => byId(creatures), [creatures])
  const artifactById = useMemo(() => byId(artifactEntries), [artifactEntries])
  const skillById = useMemo(() => byId(skillEntries), [skillEntries])
  const specLabel = p.specializationOptions.find((s) => s.id === p.specialization)?.label ?? ''

  const gw = (key: GameWindowKey) => t(`tree.heroEditorDialog.gameWindow.${key}` as const)

  const setUnit = (i: number, patch: Partial<HeroSquadEntry>) =>
    p.onSquadChange(p.squad.map((row, j) => (j === i ? { ...row, ...patch } : row)))
  const setSkill = (i: number, patch: Partial<HeroSkillEntry>) =>
    p.onSkillsChange(p.skills.map((row, j) => (j === i ? { ...row, ...patch } : row)))

  const numberBox = (value: number, onChange: (n: number) => void, close: () => void, min = 0) => (
    <Input
      type="number"
      autoFocus
      min={min}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      onKeyDown={(e) => { if (e.key === 'Enter') close() }}
      className="h-8 text-xs"
    />
  )

  // Prefab coordinates of the three big panels.
  const equipmentAt = box(-164, -74, 324, 443)
  const inventoryAt = box(164, -74, 324, 443)

  return (
    <div className="flex flex-col items-center gap-2">
      <div style={{ width: CW * scale, height: CH * scale, filter: SHADOW }}>
        <div style={{ position: 'relative', width: CW, height: CH, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {/* ── Body: the crown (top 348 units of Back only, as the prefab masks it), the colour strip, the frame ── */}
          <Img art={art} k="hero_back" at={box(0, 0, 736, 858)} />
          <Plain art={art} at={box(0, 0, 736, 858)} radius={14} />
          <Nine art={art} k="hero_backcolored_0" at={box(0, -69, 653, 463)} />
          <Img art={art} k="hero_top" at={box(0, 0, 736, 858)} />

          {/* ── Info header: stats panel, class, stats, faction, skills ── */}
          <Img art={art} k="hero_stats_back" at={box(0, 240, 654, 183)} />
          <Plain art={art} at={box(0, 240, 654, 183)} />
          {classBadge
            ? <img src={classBadge} alt="" draggable={false} style={{ ...box(-118, 296.5, 50, 50), objectFit: 'contain', pointerEvents: 'none' }} />
            : p.classType === 'might' && <Img art={art} k="hero_icon_class_warrior" at={box(-118, 296.5, 50, 50)} />}
          <HoverTip at={box(-118, 296.5, 50, 50)} title={p.classLabel.toUpperCase()} width={300}>
            <RichText text={p.classDescription} art={art} />
          </HoverTip>
          {[0, 1, 2].map((i) => (
            <Img key={i} art={art} k="hero_specialization_slot" at={box(-87 + 24.5 + i * 50, 296.5, 49, 49)} style={{ opacity: 0.55 }} />
          ))}
          {STAT_TILES.map(({ key, icon }, i) => {
            const at = box(-138 + 33 + (i % 3) * 70, 261.5 - 16 - Math.floor(i / 3) * 36, 66, 32)
            return (
              <div key={key}>
                <Nine art={art} k="hero_stats_back_1" at={at} scale={0.5} />
                <Plain art={art} at={at} radius={6} />
                <Img art={art} k={icon} at={{ ...at, left: (at.left as number) + 6, width: 20, height: 20, top: (at.top as number) + 6, objectFit: 'contain' }} />
                <div style={{ ...at, left: (at.left as number) + 28, width: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', color: CREAM, fontFamily: SERIF, fontSize: 16, fontWeight: 700, pointerEvents: 'none' }}>
                  {p.stats[key]}
                </div>
              </div>
            )
          })}
          <Img art={art} k="hero_stats_ornament_1" at={box(-35, 184, 205, 29)} />
          {Array.from({ length: SKILL_SLOTS }, (_, i) => {
            const at = box(80 + 28 + (i % 4) * 62.7, 323.5 - 41 - Math.floor(i / 4) * 86, 56, 82)
            const row = p.skills[i]
            const entry = row ? skillById.get(row.sid) : undefined
            const usable = i < MAX_SKILLS
            return (
              <div key={i} style={{ opacity: usable ? 1 : 0.4 }}>
                <Img art={art} k="hero_skills_slot" at={at} />
                <Plain art={art} at={at} radius={6} />
                {row && (
                  <div style={{ ...at, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                    <CatalogIcon size={40} iconId={entry?.icon} name={entry?.label ?? row.sid} />
                    <span style={{ color: CREAM, fontFamily: SERIF, fontSize: 12, fontWeight: 700, textShadow: '0 1px 2px #000' }}>{row.skillLevel}</span>
                  </div>
                )}
                {usable && (
                  <HeroSlotPopover at={at} title={row ? (entry?.label ?? row.sid) : gw('emptySkill')} width={PICKER_WIDTH}>
                    {(close) => (
                      <EntityPickList
                        category="skill"
                        excludeIds={p.skills.map((k) => k.sid)}
                        value={row?.sid ?? ''}
                        onPick={(id) => (row ? setSkill(i, { sid: id }) : p.onSkillsChange([...p.skills, { sid: id, skillLevel: 1 }]))}
                        onRemove={row ? () => p.onSkillsChange(p.skills.filter((_, j) => j !== i)) : undefined}
                        close={close}
                        footer={row && (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-muted-foreground">{t('mapGrid.mapGridDialog.level')}</span>
                            <Input type="number" min={1} max={3} value={row.skillLevel} onChange={(e) => setSkill(i, { skillLevel: Number(e.target.value) || 1 })} className="h-8 w-16 text-xs" />
                          </div>
                        )}
                      />
                    )}
                  </HeroSlotPopover>
                )}
              </div>
            )
          })}
          {STAT_TILES.map(({ key }, i) => (
            <HeroSlotPopover
              key={key}
              at={box(-138 + 33 + (i % 3) * 70, 261.5 - 16 - Math.floor(i / 3) * 36, 66, 32)}
              title={gw(`stats.${key}` as const)}
              width={180}
            >
              {(close) => (
                <div className="space-y-1.5">
                  <div className="text-xs text-muted-foreground">{gw(`stats.${key}` as const)}</div>
                  {numberBox(p.stats[key], (n) => p.onStatsChange({ ...p.stats, [key]: n }), close)}
                </div>
              )}
            </HeroSlotPopover>
          ))}

          {/* ── Equipment panel ── */}
          <Plain art={art} at={equipmentAt} />
          <Nine art={art} k="hero_equipment_back" at={equipmentAt} />
          <Nine art={art} k="hero_window_modalwindow_darkgrey_back" at={box(-164, -88, 314, 392)} scale={0.5} />
          <Nine art={art} k="hero_equipment_darkback" at={box(-164, -88, 314, 392)} />
          <Img art={art} k="hero_equipment_herodoll" at={box(-166, -87, 172, 362)} />
          {DOLL_SLOTS.map(([x, y, type], i) => (
            <SlotFrame
              key={i}
              art={art}
              at={box(-164 + x, -100 + y, 66, 66)}
              layers={['hero_inventoryslot_base', 'hero_equipment_slot_back', 'hero_equipment_slot_ornament', `hero_equipment_icon_${type}`, 'hero_equipment_slot_top']}
            />
          ))}
          {/* Spell book: the game's book button, here the start spells. */}
          <HeroSlotPopover at={box(-251, 126, 84, 50)} title={gw('spellBook')} width={340}>
            {() => <div className="space-y-2"><div className="text-xs font-medium">{gw('spellBook')}</div>{p.spellsEditor}</div>}
          </HeroSlotPopover>
          <Img art={art} k="hero_icon_book_default" at={box(-251, 126, 84, 50)} style={{ objectFit: 'contain' }} />
          <button
            type="button"
            title={gw('biography')}
            aria-pressed={bioOpen}
            onClick={() => setBioOpen((o) => !o)}
            style={{ ...box(-304, 126, 32, 32), background: 'transparent', border: 0, padding: 0, cursor: 'pointer', opacity: bioOpen ? 1 : 0.85 }}
          >
            {art?.hero_biographyicon ? <img src={art.hero_biographyicon.url} alt="" draggable={false} style={{ width: '100%', height: '100%' }} /> : <span style={{ color: CREAM }}>{'i'}</span>}
          </button>

          {/* Mana and movement points. The game's numbers come from code, not data: mana here is 10 per Knowledge and movement a
              flat 175, both read off one screenshot (Knowledge 1: 10/10 and 175/175). */}
          {([
            ['hero_mana', -196, p.stats.intelligence * 10, 'hero_ui_mana'],
            ['hero_movement', -96, 175, 'hero_ui_movement'],
          ] as const).map(([icon, x, value, sid]) => (
            <div key={sid}>
              <Img art={art} k={icon} at={box(x, 126, 22, 22)} style={{ objectFit: 'contain', filter: icon === 'hero_movement' ? 'sepia(1) saturate(2.2) brightness(0.75)' : undefined }} />
              <div style={{ ...box(x + 46, 126, 66, 24), display: 'flex', alignItems: 'center', color: CREAM, fontFamily: SERIF, fontSize: 17, pointerEvents: 'none' }}>
                {value}/{value}
              </div>
              <HoverTip at={box(x + 22, 126, 110, 28)} title={p.texts[sid]} width={300}>
                <RichText text={p.texts[`${sid}_description`] ?? ''} art={art} />
              </HoverTip>
            </div>
          ))}

          {/* ── Portrait ── */}
          <Img art={art} k="hero_portrait_progressbar_beck" at={box(-316.5, 245, 42, 123)} />
          <Img art={art} k="hero_portrait_progressbar_beck" at={box(-173.5, 245, 42, 123)} />
          <Img art={art} k="hero_portrait_back" at={box(-244.5, 255, 166, 166)} />
          <Plain art={art} at={box(-244.5, 255, 150, 150)} radius={75} />
          <div style={{ ...box(-244.5, 255, 150, 150), borderRadius: '50%', overflow: 'hidden', pointerEvents: 'none' }}>
            <CatalogIcon iconId={p.icon} name={p.name} src={heroPortraitPath(p.icon)} size={150} style={{ objectFit: 'cover' }} />
          </div>
          <button
            type="button"
            title={gw('pickPortrait')}
            onClick={p.onPickPortrait}
            style={{ ...box(-244.5, 255, 150, 150), borderRadius: '50%', background: 'transparent', border: 0, cursor: 'pointer' }}
          />
          <Img art={art} k="hero_portrait_specialization_back" at={box(-241.5, 175, 62, 62)} />
          {p.specialization && (
            <div style={{ ...box(-241.5, 175, 50, 50), borderRadius: '50%', overflow: 'hidden', pointerEvents: 'none' }}>
              <img
                src={(art?.[`hero_specicon_${p.specialization}`] ?? art?.hero_specicon_default_specialization)?.url}
                alt=""
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          )}
          <HeroSlotPopover
            at={box(-241.5, 175, 56, 56)}
            title={specLabel || gw('pickSpecialization')}
            width={PICKER_WIDTH}
            tip={p.specialization && p.specName ? { title: p.specName, body: <RichText text={p.specDescription} art={art} />, width: 300 } : undefined}
          >
            {(close) => (
              <EntityPickList
                entries={p.specializationOptions}
                iconFor={(e) => (
                  <img
                    src={(art?.[`hero_specicon_${e.id}`] ?? art?.hero_specicon_default_specialization)?.url}
                    alt=""
                    draggable={false}
                    style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }}
                  />
                )}
                tipFor={(e) => (e.description ? { title: e.label, body: <RichText text={e.description} art={art} />, art: (art?.[`hero_specicon_${e.id}`] ?? art?.hero_specicon_default_specialization)?.url } : undefined)}
                value={p.specialization}
                onPick={p.onSpecializationChange}
                onRemove={() => p.onSpecializationChange('')}
                close={close}
              />
            )}
          </HeroSlotPopover>
          <Img art={art} k="hero_portrait_round_back" at={box(-187.5, 196, 36, 36)} />
          <div style={{ ...box(-187.5, 196, 36, 36), display: 'flex', alignItems: 'center', justifyContent: 'center', color: CREAM, fontFamily: SERIF, fontSize: 17, fontWeight: 700, pointerEvents: 'none' }}>
            {p.level}
          </div>
          <HeroSlotPopover at={box(-187.5, 196, 36, 36)} title={gw('startLevel')} width={180}>
            {(close) => (
              <div className="space-y-1.5">
                <div className="text-xs text-muted-foreground">{gw('startLevel')}</div>
                {numberBox(p.level, (n) => p.onLevelChange(Math.max(1, n)), close, 1)}
              </div>
            )}
          </HeroSlotPopover>

          {/* ── Header and sub-header ── */}
          <Img art={art} k="hero_subheader_back" at={box(0, 341, 382, 30)} />
          <Img art={art} k="hero_subheader" at={box(0, 341, 382, 30)} />
          <Plain art={art} at={box(0, 341, 382, 30)} radius={4} />
          <Img art={art} k="hero_header_0" at={box(0, 374, 600, 40)} />
          <Plain art={art} at={box(0, 374, 600, 40)} radius={4} />
          <Img art={art} k="hero_header_decor" at={box(0, 402, 284, 21)} />
          <input
            value={p.name}
            onChange={(e) => p.onNameChange(e.target.value)}
            placeholder={gw('namePlaceholder')}
            aria-label={gw('namePlaceholder')}
            spellCheck={false}
            style={{ ...box(0, 376, 420, 40), background: 'transparent', border: 0, outline: 'none', textAlign: 'center', color: CREAM, fontFamily: SERIF, fontSize: 24, fontWeight: 700, letterSpacing: 1, textShadow: '0 2px 3px #000' }}
          />
          <div style={{ ...box(0, 341, 382, 30), display: 'flex', alignItems: 'center', justifyContent: 'center', color: CREAM, fontFamily: SERIF, fontSize: 14, letterSpacing: 0.5, pointerEvents: 'none' }}>
            {p.classLabel}
          </div>

          {/* ── Backpack ── */}
          <Plain art={art} at={inventoryAt} />
          <Nine art={art} k="hero_inventory_back" at={inventoryAt} />
          <Nine art={art} k="hero_window_modalwindow_darkgrey_back" at={box(164, -77.25, 316, 361.5)} scale={0.5} />
          <Nine art={art} k="hero_equipmentinventory_panel_frame" at={box(164, -77.25, 316, 361.5)} scale={0.5} />
          {FILTER_ICONS.map(([x, type, sid]) => (
            <div key={type}>
              <Img art={art} k={`hero_inventory_icon_filter${type}_default`} at={box(7.5 + x, 127, 20, 20)} style={{ opacity: 0.8 }} />
              <HoverTip at={box(7.5 + x, 127, 22, 22)} title={p.texts[sid]} place="above" width={150} />
            </div>
          ))}
          <Img art={art} k="hero_inventory_icon_rankingbylevel_hightolow_default" at={box(288, 127, 20, 20)} style={{ opacity: 0.8 }} />
          <HoverTip at={box(288, 127, 22, 22)} title={p.texts.hero_window_ui_artifactslot_sort_1} place="above" width={170} />
          <Img art={art} k="hero_inventory_icon_massediting_default" at={box(310, 127, 20, 20)} style={{ opacity: 0.8 }} />
          <HoverTip at={box(310, 127, 22, 22)} title={p.texts.hero_window_mass_select} place="above" width={150} />
          {Array.from({ length: MAX_ARTIFACTS }, (_, i) => {
            const at = box(160 - 136.5 + 33 + (i % BACKPACK_COLS) * 69, -73 + 185 - 33 - BACKPACK_TOP_GAP - Math.floor(i / BACKPACK_COLS) * 69, 66, 66)
            const row = p.artifacts[i]
            const entry = row ? artifactById.get(row.sid) : undefined
            return (
              <div key={i}>
                <SlotFrame art={art} at={at} layers={['hero_inventory_slot']} />
                {row && (
                  <div style={{ ...at, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                    <CatalogIcon size={54} iconId={entry?.icon} name={entry?.label ?? row.sid} />
                  </div>
                )}
                <HeroSlotPopover at={at} title={row ? (entry?.label ?? row.sid) : gw('emptyArtifact')} width={PICKER_WIDTH}>
                  {(close) => (
                    <EntityPickList
                      category="artifact"
                      excludeIds={p.artifacts.map((a) => a.sid)}
                      value={row?.sid ?? ''}
                      onPick={(id) => (row ? p.onArtifactsChange(p.artifacts.map((a, j) => (j === i ? { sid: id } : a))) : p.onArtifactsChange([...p.artifacts, { sid: id }]))}
                      onRemove={row ? () => p.onArtifactsChange(p.artifacts.filter((_, j) => j !== i)) : undefined}
                      close={close}
                    />
                  )}
                </HeroSlotPopover>
              </div>
            )
          })}

          {/* ── Army row ── */}
          <Plain art={art} at={box(-2, -357, 596, 100)} />
          {Array.from({ length: MAX_UNITS }, (_, i) => {
            const at = box(-259 + i * 84.67, -357, 80, 94)
            const frameAt = box(-259 + i * 84.67, -357, 86, 100)
            const row = p.squad[i]
            const entry = row ? creatureById.get(row.sid) : undefined
            return (
              <div key={i}>
                <Img art={art} k="hero_hud_downbar_unitslot" at={at} />
                <Plain art={art} at={at} radius={6} />
                {/* The empty-slot frame is opaque, so it goes under the portrait (it was hiding it when drawn after). */}
                <Img art={art} k="hero_frame_unit_empty_default" at={frameAt} />
                {row && (
                  <div style={{ ...box(-259 + i * 84.67, -357, 72, 86), borderRadius: 8, overflow: 'hidden', pointerEvents: 'none' }}>
                    <CatalogIcon size={72} height={86} iconId={entry?.icon} name={entry?.label ?? row.sid} style={{ objectFit: 'cover', width: '100%', height: '100%' }} />
                    {/* The game darkens the foot of the portrait so the count stays readable. */}
                    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 34, background: 'linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,0.78))' }} />
                  </div>
                )}
                {row && (
                  <div style={{ ...at, top: (at.top as number) + 74, height: 20, display: 'flex', justifyContent: 'center', color: '#fff', fontSize: 14, fontWeight: 700, textShadow: '0 1px 3px #000, 0 0 3px #000', pointerEvents: 'none' }}>
                    {row.min === row.max ? row.min : `${row.min}–${row.max}`}
                  </div>
                )}
                <HeroSlotPopover at={at} title={row ? (entry?.label ?? row.sid) : gw('emptyUnit')} width={PICKER_WIDTH}>
                  {(close) => (
                    <EntityPickList
                      category="creature"
                      value={row?.sid ?? ''}
                      onPick={(id) => (row ? setUnit(i, { sid: id }) : p.onSquadChange([...p.squad, { sid: id, min: 1, max: 1 }]))}
                      onRemove={row ? () => p.onSquadChange(p.squad.filter((_, j) => j !== i)) : undefined}
                      close={close}
                      footer={row && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.min')}</span>
                          <Input type="number" value={row.min} onChange={(e) => { const min = Number(e.target.value) || 0; setUnit(i, { min, max: Math.max(row.max, min) }) }} className="h-8 w-16 text-xs" />
                          <span className="text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.max')}</span>
                          <Input type="number" value={row.max} onChange={(e) => setUnit(i, { max: Number(e.target.value) || 0 })} onBlur={() => { if (row.max < row.min) setUnit(i, { max: row.min }) }} className="h-8 w-16 text-xs" />
                        </div>
                      )}
                    />
                  )}
                </HeroSlotPopover>
              </div>
            )
          })}

          {/* ── Biography: the description, over the equipment and backpack panels ── */}
          {bioOpen && (
            <>
              <Plain art={art} at={box(0, -73, 656, 446)} />
              <Nine art={art} k="hero_equipment_back" at={box(0, -73, 656, 446)} scale={0.5} />
              <Nine art={art} k="hero_window_modalwindow_darkgrey_back" at={box(0, -73, 582, 374)} scale={0.5} />
              <textarea
                value={p.description}
                onChange={(e) => p.onDescriptionChange(e.target.value)}
                placeholder={gw('biographyPlaceholder')}
                aria-label={gw('biography')}
                style={{ ...box(0, -73, 560, 350), background: 'transparent', border: 0, outline: 'none', resize: 'none', color: CREAM, fontFamily: SERIF, fontSize: 17, lineHeight: 1.5 }}
              />
            </>
          )}
        </div>
      </div>
      {/* An extraction from before the mana/movement/specialization sprites exist still loads, so it needs its own nudge. */}
      {(!art || !art.hero_mana) && <ArtNotice outdated={!!art} />}
    </div>
  )
}

/** Offers the one-click extraction of the game's artwork (desktop build only). */
function ArtNotice({ outdated }: { outdated: boolean }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  if (!isTauri()) return <p className="text-center text-[11px] text-muted-foreground">{t('tree.heroEditorDialog.gameWindow.noArtWeb')}</p>
  const extract = async () => {
    setMessage(null)
    const gameDir = await getGameDir()
    if (!gameDir) {
      setMessage(t('common.themeEditorDialog.gameSkinNoGame'))
      return
    }
    setBusy(true)
    try {
      await extractUiSkin(gameDir)
      // An extractor built before the hero window existed succeeds without these sprites; say so instead of resetting silently.
      if (!(await heroSprites())?.hero_mana) setMessage(t('tree.heroEditorDialog.gameWindow.extractNoHeroArt'))
    } catch (e) {
      setMessage(t('common.themeEditorDialog.gameSkinFailed', { message: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-center gap-1.5 text-center text-xs text-muted-foreground">
      <p>{t(outdated ? 'tree.heroEditorDialog.gameWindow.artOutdated' : 'tree.heroEditorDialog.gameWindow.noArt')}</p>
      <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={extract} disabled={busy}>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {t('tree.heroEditorDialog.gameWindow.extractArt')}
      </Button>
      {message && <p className="text-destructive">{message}</p>}
    </div>
  )
}
