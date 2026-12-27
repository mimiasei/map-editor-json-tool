// ─── Set a custom display name on a map object and write it to the .map file ─
// Desktop-only test feature — see issue #120. Targets objectsProperties.propsName
// (nameTitle), scoped for now to objects that already have an entity SID —
// this editor's job is scripting, not full map authoring, so it only reaches
// objects it already surfaces elsewhere (the Entity SIDs sidebar).
//
// issue #125 item 6: the game always treats nameTitle as a localization SID
// lookup, never literal text — writing the typed text straight into it (the
// original behavior) rendered in-game as "LOC:<text>" whenever no matching
// token existed, which was always, since nothing ever registered one. Fixed
// by generating a real SID from the text (see slugify.ts) and registering
// the text as that SID's English localization token instead.
//
// issue #132: a city spawner's name doesn't live in propsName at all — the
// game reads objectsProperties.propCities.customCityName instead, which
// follows the exact same "always a SID, never literal text" rule. entity.isCitySpawner
// (set by the caller) routes the write to the right table transparently —
// this dialog's UI and SID-generation logic are otherwise identical either way.
//
// issue #133: redesigned for more user control. The old version hid the SID
// entirely and silently regenerated a brand-new one from the typed text on
// every single save — editing an existing name's text would orphan its old
// localization token forever and repoint the file at a fresh one. Now both
// the naming SID and its text are shown and independently editable, and an
// opt-in checkbox controls whether this dialog manages a localization token
// at all (unchecked writes the SID field's raw value straight into the file,
// same as the original pre-#125 behavior — now a deliberate choice instead
// of an accident). The old "legacy value" warning (`.endsWith('_sid')`,
// which false-fired on any auto-generated SID with a collision suffix like
// `_name_sid_2`) is gone, replaced by a plain first-time note gated on
// genuine first-time state (no prior nameTitle/customCityName at all).
//
// issue #139: heroes no longer use propsName at all. Investigation (see
// plans/testItems-props-reference.md) found propsName is never read by the
// game for a hero-spawner in any of 25 real placements checked — but also
// found a real, working alternative in a shipped map: Fun_and_Graves.map's
// hero spawner points objectsProperties.propHeroes.heroSid at
// "cm_fun_hero_1", a hero DEFINITION file at
// Core/DB/heroes/custom_maps/cm_fun_hero_1.json whose name/description/motto
// are themselves localization SIDs. So for a hero, this dialog now clones
// whichever hero definition the spawner currently uses (from the loaded
// Core.zip catalog, or an already-customized clone), lets the user edit
// name/description/motto on top of that clone, and repoints the spawner's
// heroSid at the (new or existing) clone — everything else about the hero
// (stats, squad, mesh, icon, ...) is carried over untouched. This is a
// stronger basis than the old propsName guess: it replicates a real shipped
// file 1:1 rather than writing to a field nothing seems to read, though it's
// still not verified against the actual running game from here.
//
// issue #141: the SID+text auto-management mechanics (three near-identical
// copies of it below, for name/description/motto) moved into
// useLocalizedTextField/LocalizedTextField once a second dialog
// (HeroEditorDialog) needed the exact same behavior for its own
// name/description/motto fields — same mechanics, same visible copy, just
// no longer duplicated.

import { localNameById } from '@/lib/catalog/local-name'
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertTriangle, Loader2 } from '@/components/ui/icons'
import type { MapEntity } from '@/types/map-context'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { mintCustomHeroSid } from '@/lib/zip-export'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useLocalizedTextField } from '@/hooks/useLocalizedTextField'
import LocalizedTextField from '@/components/common/LocalizedTextField'
import { useTranslation, Trans } from 'react-i18next'

interface SetDisplayNameDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The entity whose object gets the display name. Dialog renders nothing when null. */
  entity: MapEntity | null
  /** Every known entity SID and localization SID — used to avoid a generated
   *  or manually-typed SID colliding with anything else. */
  existingSids: string[]
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

export default function SetDisplayNameDialog({
  open,
  onOpenChange,
  entity,
  existingSids,
}: SetDisplayNameDialogProps) {
  const { t } = useTranslation()
  const localization = useScenarioStore((s) => s.localization)
  const setLocalizationToken = useScenarioStore((s) => s.setLocalizationToken)
  const removeLocalizationToken = useScenarioStore((s) => s.removeLocalizationToken)
  const renameLocalizationToken = useScenarioStore((s) => s.renameLocalizationToken)
  const customHeroes = useScenarioStore((s) => s.customHeroes)
  const setCustomHero = useScenarioStore((s) => s.setCustomHero)
  const removeCustomHero = useScenarioStore((s) => s.removeCustomHero)
  const mapName = useScenarioStore((s) => s.mapName)
  const catalog = useCatalogStore((s) => s.catalog)

  const [autoManageLoc, setAutoManageLoc] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reverting, setReverting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isHero = entity?.source === 'heroSpawner'

  // ── Hero base definition (issue #139) ───────────────────────────────────────
  // The clone template: an already-customized hero's own stored definition if
  // this spawner has one, else the raw hero JSON straight from the catalog.
  const currentHeroSid = isHero ? (entity?.heroSid ?? '') : ''
  const existingCustomHero = currentHeroSid ? customHeroes[currentHeroSid] : undefined
  const baseHeroSid = existingCustomHero?.sourceHeroSid ?? currentHeroSid
  const baseCatalogHero = catalog?.heroes.find((h) => h.id === baseHeroSid)
  const heroBaseDefinition: Record<string, unknown> | null =
    existingCustomHero?.definition ?? baseCatalogHero?.raw ?? null
  // A hero-spawner entity always resolves to *some* heroSid when a hero is
  // actually assigned (see map-extract.ts) — an empty one means the spawner's
  // hero slot is random/unset, which this dialog has nothing to clone.
  const heroHasNoBase = isHero && !currentHeroSid
  const heroCatalogMissing = isHero && !!currentHeroSid && !heroBaseDefinition
  const heroDisplayName = (sid: string) => localNameById(catalog, 'heroes', sid, catalog?.heroes.find((h) => h.id === sid)?.name ?? sid)

  const previousSid = isHero ? str(heroBaseDefinition?.name) : (entity?.displayName ?? '')
  const previousDescSid = isHero ? str(heroBaseDefinition?.description) : (entity?.description ?? '')
  const previousMottoSid = isHero ? str(heroBaseDefinition?.motto) : ''

  // Hooks must run unconditionally (before the `if (!entity) return null`
  // below), so previousSid/previousDescSid/previousMottoSid above use
  // optional chaining rather than assuming `entity` is set yet.
  const nameField = useLocalizedTextField({
    autoManageLoc,
    existingSids: existingSids.filter((s) => s !== previousSid),
    autoSid: { base: entity?.sid ?? '', suffix: 'n' },
  })
  const descField = useLocalizedTextField({
    autoManageLoc,
    existingSids: existingSids.filter((s) => s !== previousDescSid),
    suffix: 'desc_sid',
    optional: true,
    autoSid: { base: entity?.sid ?? '', suffix: 'd' },
  })
  const mottoField = useLocalizedTextField({
    autoManageLoc,
    existingSids: existingSids.filter((s) => s !== previousMottoSid),
    suffix: 'motto_sid',
    optional: true,
    autoSid: { base: entity?.sid ?? '', suffix: 'm' },
  })

  useEffect(() => {
    if (open && entity) {
      // A hero's current name/description/motto SIDs are the game's own tokens (not in this map's localization): never reuse them for the clone, or its text would replace the base hero's. They get generated SIDs instead.
      const own = (sid: string) => (isHero && !(sid in localization) ? '' : sid)
      nameField.reset(own(previousSid), previousSid ? (localization[previousSid] ?? '') : '')
      descField.reset(own(previousDescSid), previousDescSid ? (localization[previousDescSid] ?? '') : '')
      mottoField.reset(own(previousMottoSid), previousMottoSid ? (localization[previousMottoSid] ?? '') : '')
      // Default matches what's already true of the current value: no prior
      // value, or a prior value already backed by a real token, means this
      // dialog should keep managing it. A prior value with NO token (raw
      // literal text, e.g. written before issue #132's fix, or previously
      // saved with this box unchecked) stays unmanaged until the user opts
      // back in — reopening the dialog must never silently upgrade it.
      // Heroes always start auto-managed (issue #139: nothing to "unmanage"
      // yet the first time a hero is customized).
      setAutoManageLoc(isHero || !previousSid || previousSid in localization)
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entity])

  if (!entity) return null

  const isFirstTime = !previousSid

  const handleAutoManageChange = (checked: boolean) => {
    setAutoManageLoc(checked)
    if (checked) {
      // A raw value with no token behind it must not become a token key unseen: the SID field is hidden now, so make a generated one.
      for (const f of [nameField, descField, mottoField]) if (f.sidValue && !(f.sidValue in localization)) f.regenerateSid()
      nameField.setTextIfEmpty(localization[nameField.sidValue] ?? '')
      descField.setTextIfEmpty(localization[descField.sidValue] ?? '')
      mottoField.setTextIfEmpty(localization[mottoField.sidValue] ?? '')
    }
  }

  const isDuplicateSid =
    nameField.trimmedSid !== previousSid && nameField.trimmedSid !== '' && existingSids.includes(nameField.trimmedSid)
  const isDuplicateDescSid =
    isHero && descField.trimmedSid !== previousDescSid && descField.trimmedSid !== '' && existingSids.includes(descField.trimmedSid)
  const isDuplicateMottoSid =
    isHero && mottoField.trimmedSid !== previousMottoSid && mottoField.trimmedSid !== '' && existingSids.includes(mottoField.trimmedSid)

  const currentText = previousSid ? (localization[previousSid] ?? '') : ''
  const currentDescText = previousDescSid ? (localization[previousDescSid] ?? '') : ''
  const currentMottoText = previousMottoSid ? (localization[previousMottoSid] ?? '') : ''
  const nameUnchanged = autoManageLoc
    ? nameField.trimmedSid === previousSid && nameField.trimmedText === currentText
    : nameField.trimmedSid === previousSid
  const descUnchanged = !isHero || (autoManageLoc
    ? descField.trimmedSid === previousDescSid && descField.trimmedText === currentDescText
    : descField.trimmedSid === previousDescSid)
  const mottoUnchanged = !isHero || (autoManageLoc
    ? mottoField.trimmedSid === previousMottoSid && mottoField.trimmedText === currentMottoText
    : mottoField.trimmedSid === previousMottoSid)
  const isUnchanged = nameUnchanged && descUnchanged && mottoUnchanged

  // With the SID generated, the text is what the user has to give.
  const isEmpty = nameField.trimmedSid === '' || (autoManageLoc && nameField.trimmedText === '')
  const canSave =
    !isEmpty &&
    !isUnchanged &&
    !isDuplicateSid &&
    !isDuplicateDescSid &&
    !isDuplicateMottoSid &&
    !(isHero && (heroHasNoBase || heroCatalogMissing))

  const manageToken = (previous: string, next: string, text: string) => {
    if (!next) {
      if (previous) removeLocalizationToken(previous)
      return
    }
    if (previous && previous !== next) {
      renameLocalizationToken(previous, next, text)
    } else {
      setLocalizationToken(next, text)
    }
  }

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const entityType = Number(entity.type)
      if (!Number.isFinite(entityType)) {
        throw new Error(`Entity has a non-numeric type ("${entity.type}") — cannot target it`)
      }
      if (isHero) {
        if (!heroBaseDefinition) {
          throw new Error('No base hero definition to clone from — load the Core.zip catalog and try again.')
        }
        const heroSidForClone = existingCustomHero
          ? existingCustomHero.heroSid
          : mintCustomHeroSid(mapName, [...Object.keys(customHeroes), ...(catalog?.heroes.map((h) => h.id) ?? [])])

        const definition: Record<string, unknown> = {
          ...heroBaseDefinition,
          id: heroSidForClone,
          name: nameField.trimmedSid,
          description: descField.trimmedSid,
          motto: mottoField.trimmedSid,
        }

        useMapDocumentStore.getState().applyEdit({
          kind: 'setHeroSid',
          entityType,
          entityId: entity.id,
          heroSid: heroSidForClone,
        })

        setCustomHero(heroSidForClone, {
          heroSid: heroSidForClone,
          sourceHeroSid: baseHeroSid,
          definition,
          // Keep the starting artifacts the full hero editor set; this dialog only renames.
          startArtifacts: existingCustomHero?.startArtifacts,
        })

        if (autoManageLoc) {
          manageToken(previousSid, nameField.trimmedSid, nameField.trimmedText)
          manageToken(previousDescSid, descField.trimmedSid, descField.trimmedText)
          manageToken(previousMottoSid, mottoField.trimmedSid, mottoField.trimmedText)
        }
      } else if (entity.isCitySpawner) {
        useMapDocumentStore.getState().applyEdit({
          kind: 'setCityName',
          entityType,
          entityId: entity.id,
          customCityName: nameField.trimmedSid,
        })
        if (autoManageLoc) manageToken(previousSid, nameField.trimmedSid, nameField.trimmedText)
      } else {
        useMapDocumentStore.getState().applyEdit({
          kind: 'setDisplayName',
          entityType,
          entityId: entity.id,
          nameTitle: nameField.trimmedSid,
        })
        if (autoManageLoc) manageToken(previousSid, nameField.trimmedSid, nameField.trimmedText)
      }
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleRevert = async () => {
    if (!existingCustomHero) return
    setReverting(true)
    setError(null)
    try {
      const entityType = Number(entity.type)
      useMapDocumentStore.getState().applyEdit({
        kind: 'setHeroSid',
        entityType,
        entityId: entity.id,
        heroSid: existingCustomHero.sourceHeroSid,
      })
      removeCustomHero(existingCustomHero.heroSid)
      if (previousSid) removeLocalizationToken(previousSid)
      if (previousDescSid) removeLocalizationToken(previousDescSid)
      if (previousMottoSid) removeLocalizationToken(previousMottoSid)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setReverting(false)
    }
  }

  const nameLabel = entity.isCitySpawner ? t('tree.setDisplayNameDialog.cityName') : isHero ? t('tree.setDisplayNameDialog.heroName') : t('tree.setDisplayNameDialog.displayName')
  const dialogTitle = entity.isCitySpawner ? t('tree.setDisplayNameDialog.titleCity') : isHero ? t('tree.setDisplayNameDialog.titleHero') : t('tree.setDisplayNameDialog.titleEntity')
  const busy = saving || reverting

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent
        className="max-w-md"
        // Local draft (up to 3 SID+text pairs for a hero) only commits on
        // "Save to .map" — an accidental click just outside would otherwise
        // silently discard it. Escape and Cancel still close normally.
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {isHero && (heroHasNoBase || heroCatalogMissing) && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="ml-2">
                {heroHasNoBase
                  ? t('tree.setDisplayNameDialog.thisSpawnerHasNoHero')
                  : t('tree.setDisplayNameDialog.loadTheCoreZipCatalog')}
              </AlertDescription>
            </Alert>
          )}

          {isHero && heroBaseDefinition && (
            <>
              <Alert className="border-amber-600/50 bg-amber-50 dark:bg-amber-950/30">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-500 shrink-0" />
                <AlertDescription className="ml-2">
                  {t('tree.setDisplayNameDialog.cloneNotice', { name: heroDisplayName(baseHeroSid) })}
                </AlertDescription>
              </Alert>
              <p className="text-xs text-muted-foreground">
                <Trans i18nKey={existingCustomHero ? 'shared.basedOnCustomized' : 'shared.basedOn'} values={{ name: heroDisplayName(baseHeroSid) }} components={{ v: <span className="font-medium text-foreground" /> }} />
              </p>
            </>
          )}

          {!isHero || heroBaseDefinition ? (
            <>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="set-display-name-auto-loc"
                  checked={autoManageLoc}
                  onCheckedChange={(c) => handleAutoManageChange(c === true)}
                />
                <Label htmlFor="set-display-name-auto-loc" className="cursor-pointer text-sm">
                  {isHero ? t('tree.setDisplayNameDialog.autoManageHero') : t('tree.setDisplayNameDialog.autoManageEntity')}
                </Label>
              </div>

              <LocalizedTextField
                idPrefix="set-display-name"
                managedSidLabel={t('shared.namingSID')}
                unmanagedLabel={t('tree.setDisplayNameDialog.unmanagedLabel', { label: nameLabel })}
                sidLabelSuffix={<Trans i18nKey="tree.setDisplayNameDialog.sidSuffix" values={{ sid: entity.sid }} components={{ sid: <span className="font-mono" /> }} />}
                textLabel={t('tree.setDisplayNameDialog.textLabel', { label: nameLabel })}
                sidValue={nameField.sidValue}
                textValue={nameField.textValue}
                autoManageLoc={autoManageLoc}
                onSidChange={nameField.handleSidChange}
                onTextChange={nameField.handleTextChange}
                isDuplicate={isDuplicateSid}
                showFirstTimeNote={isFirstTime}
                autoFocus
                hideSid={autoManageLoc}
              />

              {isHero && (
                <>
                  <LocalizedTextField
                    idPrefix="set-display-name-desc"
                    managedSidLabel={t('shared.descriptionSID')}
                    unmanagedLabel={t('tree.setDisplayNameDialog.descriptionWrittenDirectlyNoLocalization')}
                    textLabel={t('shared.descriptionText')}
                    richText
                    sidValue={descField.sidValue}
                    textValue={descField.textValue}
                    autoManageLoc={autoManageLoc}
                    onSidChange={descField.handleSidChange}
                    onTextChange={descField.handleTextChange}
                    isDuplicate={isDuplicateDescSid}
                    optional
                    bordered
                    hideSid={autoManageLoc}
                  />

                  <LocalizedTextField
                    idPrefix="set-display-name-motto"
                    managedSidLabel={t('shared.mottoSID')}
                    unmanagedLabel={t('tree.setDisplayNameDialog.mottoWrittenDirectlyNoLocalization')}
                    textLabel={t('shared.mottoText')}
                    sidValue={mottoField.sidValue}
                    textValue={mottoField.textValue}
                    autoManageLoc={autoManageLoc}
                    onSidChange={mottoField.handleSidChange}
                    onTextChange={mottoField.handleTextChange}
                    isDuplicate={isDuplicateMottoSid}
                    optional
                    bordered
                    hideSid={autoManageLoc}
                  />
                </>
              )}
            </>
          ) : null}

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="ml-2">{error}</AlertDescription>
            </Alert>
          )}

          <p className="text-xs text-muted-foreground">
            <Trans i18nKey="shared.writesToMap" components={{ code: <code /> }} />
          </p>
        </div>

        <DialogFooter>
          {isHero && existingCustomHero && (
            <Button
              variant="ghost"
              className="mr-auto text-muted-foreground"
              onClick={handleRevert}
              disabled={busy}
            >
              {reverting && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              {t('tree.setDisplayNameDialog.revertTo', { name: heroDisplayName(existingCustomHero.sourceHeroSid) })}
            </Button>
          )}
          <Button variant="ghost" data-skin-large onClick={() => onOpenChange(false)} disabled={busy}>
            {t('shared.cancel')}
          </Button>
          <Button data-skin-large onClick={handleSave} disabled={!canSave || busy}>
            {saving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
            {t('shared.saveToMap')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
