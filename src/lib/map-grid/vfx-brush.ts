// The VFX brush's choices: what each icon button paints. Sids are the real entries of Core.zip DB/map/objects/5_fxs.json.

export type VfxKind = 'fog' | 'smoke' | 'fireflies' | 'fire' | 'light' | 'skyLight'
export const VFX_KINDS: readonly VfxKind[] = ['fog', 'smoke', 'fireflies', 'fire', 'light', 'skyLight']

/** The fireflies come in four colours; clicking the button again steps to the next one. `color` tints the button's icon. */
export const FIREFLY_COLORS = [
  { id: 'blue', sid: 'fx_fireflies_blue', color: '#60a5fa' },
  { id: 'purple', sid: 'fx_fireflies_purple', color: '#c084fc' },
  { id: 'red', sid: 'fx_fireflies_red', color: '#f87171' },
  { id: 'yellow', sid: 'fx_fireflies_yellow', color: '#facc15' },
] as const

const SIDS: Record<Exclude<VfxKind, 'fireflies'>, string> = {
  fog: 'fx_fog',
  smoke: 'fx_map_smoke',
  fire: 'fx_map_fire',
  light: 'fx_map_light',
  skyLight: 'fx_light_sky',
}

export function vfxSid(kind: VfxKind, fireflyIndex: number): string {
  return kind === 'fireflies' ? FIREFLY_COLORS[fireflyIndex % FIREFLY_COLORS.length].sid : SIDS[kind]
}
