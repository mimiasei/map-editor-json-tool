// Buttons above a description field that write the game's markup (style tags, bold, italic, inline icons) so nobody has to
// remember it. Works on the field's own input: it wraps the selection or inserts at the caret.
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bold, Italic, Smile } from '@/components/ui/icons'
import { useHeroArt } from '@/hooks/useHeroArt'
import { TEXT_ICON_CODES, TEXT_STYLES, insertText, textIconSpriteKey, wrapSelection, type TextEdit, type TextStyleKey } from '@/lib/game-text-tags'

const STYLE_CLASS: Record<TextStyleKey, string> = {
  positive: 'text-emerald-600 dark:text-emerald-400',
  negative: 'text-red-600 dark:text-red-400',
  highlight: 'text-amber-500',
}

interface Props {
  inputRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  value: string
  onChange: (value: string) => void
}

export default function RichTextToolbar({ inputRef, value, onChange }: Props) {
  const { t } = useTranslation()
  const art = useHeroArt()

  const apply = (edit: (start: number, end: number) => TextEdit) => {
    const input = inputRef.current
    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const next = edit(start, end)
    onChange(next.value)
    // The controlled value is written on the next render, so the selection can only be restored after it.
    requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {TEXT_STYLES.map((s) => (
        <Button
          key={s.id}
          type="button"
          variant="outline"
          size="sm"
          className={`h-7 px-2 text-xs font-semibold ${STYLE_CLASS[s.key]}`}
          title={`<style=${s.id}>`}
          onClick={() => apply((a, b) => wrapSelection(value, a, b, `<style=${s.id}>`, '</style>'))}
        >
          {t(`common.richTextToolbar.${s.key}`)}
        </Button>
      ))}
      <Button type="button" variant="outline" size="sm" className="h-7 w-7 p-0" title={t('common.richTextToolbar.bold')} onClick={() => apply((a, b) => wrapSelection(value, a, b, '<b>', '</b>'))}>
        <Bold className="h-3.5 w-3.5" />
      </Button>
      <Button type="button" variant="outline" size="sm" className="h-7 w-7 p-0" title={t('common.richTextToolbar.italic')} onClick={() => apply((a, b) => wrapSelection(value, a, b, '<i>', '</i>'))}>
        <Italic className="h-3.5 w-3.5" />
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-7 w-7 p-0" title={t('common.richTextToolbar.insertIcon')}>
            <Smile className="h-3.5 w-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-2" align="start">
          <div className="grid grid-cols-5 gap-1">
            {TEXT_ICON_CODES.map((code) => {
              const sprite = art?.[textIconSpriteKey(code)]
              return (
                <button
                  key={code}
                  type="button"
                  title={`[icon:${code}]`}
                  className="flex h-11 w-12 flex-col items-center justify-center gap-0.5 rounded border border-transparent bg-[#1b1d33] text-[10px] text-[#f3e9d2] hover:border-[#d9b673]"
                  onClick={() => apply((a, b) => insertText(value, a, b, `[icon:${code}]`))}
                >
                  {sprite ? <img src={sprite.url} alt="" draggable={false} className="h-5 w-auto" /> : null}
                  <span>{code}</span>
                </button>
              )
            })}
          </div>
          {!art?.[textIconSpriteKey('ATK')] && <p className="mt-2 max-w-60 text-xs text-muted-foreground">{t('common.richTextToolbar.noIconArt')}</p>}
        </PopoverContent>
      </Popover>
    </div>
  )
}
