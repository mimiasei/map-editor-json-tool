// The interface-language picker, shared by the Settings window and the Theme editor.

import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UI_LANGUAGES, nativeLanguageLabel } from '@/lib/languages'
import { isUiLocaleAvailable } from '@/lib/i18n'
import { useLocaleStore } from '@/store/useLocaleStore'

export default function LanguageSelect() {
  const { t } = useTranslation()
  const uiLocale = useLocaleStore((s) => s.uiLocale)
  const setUiLocale = useLocaleStore((s) => s.setUiLocale)
  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground uppercase tracking-wide">{t('settings.language.label')}</Label>
      <Select value={uiLocale} onValueChange={setUiLocale}>
        <SelectTrigger className="h-8 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {UI_LANGUAGES.filter((l) => isUiLocaleAvailable(l.id)).map((l) => (
            <SelectItem key={l.id} value={l.id}>{nativeLanguageLabel(l.id)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
