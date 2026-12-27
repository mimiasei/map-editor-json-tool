// Seeds a localized name/description field when the custom hero/artifact/buff/object editor opens.
// An item that is already customized keeps its own token. A clone of a real game item starts with the original's text
// under a new SID: the original's SID belongs to the game's text pool, so reusing it would change the original everywhere.
interface SeedableField {
  reset: (sid: string, text: string) => void
  resetFollowingText: (text: string) => void
}

export function seedLocalizedField(
  field: SeedableField,
  previousSid: string,
  localization: Record<string, string>,
  coreTexts: Record<string, string> | undefined,
  editingExisting: boolean,
  fallbackText?: string,
): void {
  const own = previousSid ? localization[previousSid] : undefined
  if (editingExisting || own !== undefined) {
    field.reset(previousSid, own ?? '')
    return
  }
  const original = (previousSid && coreTexts?.[previousSid.toLowerCase()]) || fallbackText || ''
  if (original) field.resetFollowingText(original)
  else field.reset(previousSid, '')
}
