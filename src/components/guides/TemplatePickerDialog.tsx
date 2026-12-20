import { useState } from 'react'
import { useTemplateIndex, loadTemplate } from '@/hooks/useGuideData'
import { useGuideStore } from '@/store/useGuideStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { importScenario } from '@/lib/import'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import MessageTemplateForm from '@/components/guides/MessageTemplateForm'
import { EMPTY_MESSAGE, generateMessage, validateMessage, type MessageInput } from '@/lib/message-template'
import { cn } from '@/lib/utils'

const MESSAGE_ID = '__message'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function TemplatePickerDialog({ open, onOpenChange }: Props) {
  const { t } = useTranslation()
  const templateIndex = useTemplateIndex()
  const { dismissedAnnotations, clearDismissedAnnotations } = useGuideStore()
  const { setScenario, setMapName, setDialogFlow, setLocalizationBatch, setTranslations, setCustomHero, setCustomMapObject, setCustomArtifact, setCustomBuff } =
    useScenarioStore()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [message, setMessage] = useState<MessageInput>(EMPTY_MESSAGE)
  const isMessage = selectedId === MESSAGE_ID
  const messageErrors = validateMessage(message)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  void dismissedAnnotations // used for guard below

  // Unlike the file templates this one merges into the open project instead of replacing it.
  const handleAddMessage = () => {
    const { scenario, dialogs, mapName, appendGeneratedContent } = useScenarioStore.getState()
    const result = generateMessage(message, mapName, { quests: scenario.quests.map((q) => q.sid), dialogs: Object.keys(dialogs) })
    setLocalizationBatch(result.localizationTokens)
    setDialogFlow(result.dialogFlow.id, result.dialogFlow)
    appendGeneratedContent(result.quest, [])
    setMessage(EMPTY_MESSAGE)
    setSelectedId(null)
    onOpenChange(false)
  }

  const handleLoad = async () => {
    if (!selectedId) return
    setLoading(true)
    setError(null)

    try {
      const raw = await loadTemplate(selectedId)
      const json = JSON.stringify(raw)
      const result = importScenario(json)

      if (result.scenario) {
        setScenario(result.scenario)
        setMapName(result.mapName)
        for (const [id, flow] of Object.entries(result.dialogs)) {
          setDialogFlow(id, flow)
        }
        if (Object.keys(result.localization).length > 0) {
          setLocalizationBatch(result.localization)
        }
        // Replaces wholesale, so a previous project's languages don't leak in
        setTranslations(result.translations)
        for (const [heroSid, def] of Object.entries(result.customHeroes)) {
          setCustomHero(heroSid, def)
        }
        for (const [id, def] of Object.entries(result.customMapObjects)) {
          setCustomMapObject(id, def)
        }
        for (const [id, def] of Object.entries(result.customArtifacts)) {
          setCustomArtifact(id, def)
        }
        for (const [id, def] of Object.entries(result.customBuffs)) {
          setCustomBuff(id, def)
        }

        // Store template annotations in guide store
        const rawObj = raw as Record<string, unknown>
        if (rawObj._annotations && typeof rawObj._annotations === 'object') {
          useGuideStore.setState({
            templateAnnotations: rawObj._annotations as Record<string, string>,
          })
          // Clear previously dismissed annotations so new template annotations show fresh
          clearDismissedAnnotations()
        }

        onOpenChange(false)
      } else {
        setError(t('guides.templatePickerDialog.loadFailed', { errors: result.errors.join(', ') }))
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }

  const selectedTemplate = templateIndex.templates.find((t) => t.id === selectedId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('guides.templatePickerDialog.title')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!isMessage && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                {t('guides.templatePickerDialog.quickAdd')}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(MESSAGE_ID)}
                  className="text-left rounded-md border border-border p-3 space-y-1 transition-colors hover:border-primary/50 hover:bg-accent/50"
                >
                  <p className="text-sm font-medium">{t('guides.templatePickerDialog.message.name')}</p>
                  <p className="text-xs text-muted-foreground">{t('guides.templatePickerDialog.message.description')}</p>
                </button>
              </div>
            </div>
          )}

          {isMessage && <MessageTemplateForm value={message} onChange={setMessage} />}
          {isMessage && messageErrors.map((key) => (
            <p key={key} className="text-xs text-destructive">{key === 'errorText' ? t('guides.templatePickerDialog.message.errorText') : t('guides.templatePickerDialog.message.errorPortrait')}</p>
          ))}

          {!isMessage && templateIndex.categories.map((cat) => {
            const templates = templateIndex.templates.filter((t) => t.category === cat.id)
            if (templates.length === 0) return null

            return (
              <div key={cat.id}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                  {cat.label}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={cn(
                        'text-left rounded-md border p-3 space-y-1 transition-colors',
                        selectedId === t.id
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:border-primary/50 hover:bg-accent/50'
                      )}
                    >
                      <p className="text-sm font-medium">{t.name}</p>
                      <p className="text-xs text-muted-foreground">{t.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )
          })}

          {error && (
            <p className="text-xs text-destructive">{error}</p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          {isMessage && (
            <Button variant="ghost" data-skin-large onClick={() => setSelectedId(null)}>
              {t('tree.scriptTemplateDialog.back')}
            </Button>
          )}
          <Button variant="ghost" data-skin-large onClick={() => onOpenChange(false)}>
            {t('shared.cancel')}
          </Button>
          {isMessage ? (
            <Button data-skin-large onClick={handleAddMessage} disabled={messageErrors.length > 0}>
              {t('guides.templatePickerDialog.add')}
            </Button>
          ) : (
            <Button data-skin-large onClick={handleLoad} disabled={!selectedTemplate || loading}>
              {loading ? t('guides.templatePickerDialog.loading') : t('guides.templatePickerDialog.load')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
