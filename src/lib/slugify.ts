// ─── Display-name → SID slugification (issue #125 item 6) ───────────────────
// The game always treats objectsProperties.propsName.nameTitle as a
// localization SID lookup, never literal text — a value with no matching
// token renders in-game as "LOC:<value>". Instead of writing the display
// name text straight into nameTitle (the previous, buggy behavior), generate
// a real SID from it and register the text as that SID's localization token.

/** snake_case of up to the first 3 words, suffixed "_name_sid" by default
 *  (issue #130 — distinguishes an auto-generated display-name SID from other
 *  kinds of generated/authored SIDs at a glance). Pass `suffix` to generate a
 *  differently-labeled SID for a different field on the same entity — e.g.
 *  a hero's description gets "_desc_sid" instead, so the two don't read as
 *  the same kind of SID at a glance. Collisions get a numeric suffix
 *  (_2, _3, ...) — no existing convention for this in the codebase to reuse
 *  (RenameEntitySidDialog just rejects duplicates outright). */
export function generateDisplayNameSid(text: string, existingSids: string[], suffix = 'name_sid'): string {
  const words = text
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9]/g, '').toLowerCase())
    .filter((w) => w.length > 0)
    .slice(0, 3)

  const base = `${words.length > 0 ? words.join('_') : 'name'}_${suffix}`
  return dedupeSid(base, existingSids)
}

/** `<entitySid>_<4 random chars>_<suffix>`, e.g. wicked_tower_k3x9_n. The random part keeps two objects that share an entity sid (or a sid renamed later) from colliding, and tells a generated token from a hand-written one. Re-rolls until it is free. */
export function generateNamingSid(entitySid: string, existingSids: string[], suffix = 'n'): string {
  const base = entitySid.trim().replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase() || 'object'
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  for (;;) {
    let hash = ''
    for (let i = 0; i < 4; i++) hash += chars[Math.floor(Math.random() * chars.length)]
    const sid = `${base}_${hash}_${suffix}`
    if (!existingSids.includes(sid)) return sid
  }
}

/** Appends a numeric suffix (_2, _3, ...) until `base` no longer collides with `existingSids`. */
export function dedupeSid(base: string, existingSids: string[]): string {
  if (!existingSids.includes(base)) return base

  let n = 2
  while (existingSids.includes(`${base}_${n}`)) n++
  return `${base}_${n}`
}
