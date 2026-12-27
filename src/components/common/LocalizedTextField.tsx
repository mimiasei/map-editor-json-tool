// ─── Presentational half of the SID+text field pair — see useLocalizedTextField ─
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertTriangle, Info } from '@/components/ui/icons'
import { useRef, type ReactNode } from 'react'
import GameText from '@/components/common/GameText'
import RichTextToolbar from '@/components/common/RichTextToolbar'
import { useTranslation } from 'react-i18next'

interface LocalizedTextFieldProps {
  idPrefix: string
  /** Full label shown when this dialog is managing a localization token,
   *  e.g. "Naming SID", "Description SID". */
  managedSidLabel: string
  /** Full label shown when it isn't, e.g.
   *  "Hero name (written directly, no localization)". */
  unmanagedLabel: string
  /** Optional trailing content after the label, e.g. `for <code>sid</code>`. */
  sidLabelSuffix?: ReactNode
  /** Label for the text input, e.g. "Hero name text". */
  textLabel: string
  sidValue: string
  textValue: string
  autoManageLoc: boolean
  onSidChange: (v: string) => void
  onTextChange: (v: string) => void
  isDuplicate: boolean
  optional?: boolean
  showFirstTimeNote?: boolean
  autoFocus?: boolean
  /** Adds the `border-t pt-3` divider this dialog family uses between
   *  stacked fields — omit for the first field in a section. */
  bordered?: boolean
  /** Hides the SID input (the SID is generated and not meant to be edited). */
  hideSid?: boolean
  /** Shows the formatting buttons (styles, bold, italic, icons) and a preview: for texts the game renders with its markup. */
  richText?: boolean
}

export default function LocalizedTextField({
  idPrefix,
  managedSidLabel,
  unmanagedLabel,
  sidLabelSuffix,
  textLabel,
  sidValue,
  textValue,
  autoManageLoc,
  onSidChange,
  onTextChange,
  isDuplicate,
  optional,
  showFirstTimeNote,
  autoFocus,
  bordered,
  hideSid,
  richText,
}: LocalizedTextFieldProps) {
  const { t } = useTranslation()
  const textRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  const hasMarkup = /<\/?(style|b|i)\b|\[icon:/.test(textValue)
  return (
    <div className={bordered ? 'border-t border-border pt-3 space-y-1.5' : 'space-y-1.5'}>
      {!hideSid && (
        <>
          <Label htmlFor={`${idPrefix}-sid`}>
            {autoManageLoc ? managedSidLabel : unmanagedLabel}
            {sidLabelSuffix}
            {optional && <span className="text-muted-foreground font-normal"> {t('common.localizedTextField.optional')}</span>}
          </Label>
          <Input
            id={`${idPrefix}-sid`}
            value={sidValue}
            onChange={(e) => onSidChange(e.target.value)}
            className="font-mono"
            autoFocus={autoFocus}
          />
        </>
      )}

      {autoManageLoc && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-text`}>{textLabel}{hideSid && optional && <span className="text-muted-foreground font-normal"> {t('common.localizedTextField.optional')}</span>}</Label>
          {richText && <RichTextToolbar inputRef={textRef} value={textValue} onChange={onTextChange} />}
          {richText ? (
            // The game's descriptions contain line breaks, which a single-line input silently drops (the shown text then
            // no longer matches the stored one).
            <Textarea
              id={`${idPrefix}-text`}
              ref={textRef as React.Ref<HTMLTextAreaElement>}
              value={textValue}
              onChange={(e) => onTextChange(e.target.value)}
              autoFocus={hideSid && autoFocus}
              rows={Math.min(6, Math.max(2, textValue.split('\n').length))}
              className="min-h-0 resize-y rounded-lg bg-secondary px-2.5"
            />
          ) : (
            <Input
              id={`${idPrefix}-text`}
              ref={textRef as React.Ref<HTMLInputElement>}
              value={textValue}
              onChange={(e) => onTextChange(e.target.value)}
              autoFocus={hideSid && autoFocus}
            />
          )}
          {richText && hasMarkup && (
            <p className="rounded-md bg-muted/50 px-2 py-1.5 text-sm">
              <GameText text={textValue} />
            </p>
          )}
        </div>
      )}

      {showFirstTimeNote && autoManageLoc && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          {t('common.localizedTextField.aLocalizationTokenWillBe')}
        </p>
      )}

      {isDuplicate && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="ml-2">
            {t('common.localizedTextField.duplicateSid', { sid: sidValue.trim() })}
          </AlertDescription>
        </Alert>
      )}
    </div>
  )
}
