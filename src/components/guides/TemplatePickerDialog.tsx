import { useState } from 'react'
import { useTemplateIndex, loadTemplate } from '@/hooks/useGuideData'
import { useGuideStore } from '@/store/useGuideStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { importScenario } from '@/lib/import'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import MessageTemplateForm from '@/components/guides/MessageTemplateForm'
import ConversationTemplateForm from '@/components/guides/ConversationTemplateForm'
import { AlertTriangle, ArrowLeft, ArrowRight, Coins, GitBranch, MessageSquare, ScrollText } from '@/components/ui/icons'
import { EMPTY_MESSAGE, EMPTY_REWARD, generateMessage, generateReward, validateMessage, validateReward, whenParts, type MessageInput, type RewardInput } from '@/lib/message-template'
import { emptyConversation, generateConversation, treeStats, validateConversation, type ConversationInput } from '@/lib/conversation-template'
import { cn } from '@/lib/utils'

const MESSAGE_ID = '__message'
const CONVERSATION_ID = '__conversation'
const REWARD_ID = '__reward'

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
  const [rewardInput, setRewardInput] = useState<RewardInput>(EMPTY_REWARD)
  const isReward = selectedId === REWARD_ID
  const rewardErrors = validateReward(rewardInput)
  const [conversation, setConversation] = useState<ConversationInput>(emptyConversation)
  const isConversation = selectedId === CONVERSATION_ID
  const conversationErrors = validateConversation(conversation)
  // Both quick templates share the header, footer and back button.
  const isQuick = isMessage || isConversation || isReward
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

  const handleAddReward = () => {
    const { scenario, dialogs, mapName, appendGeneratedContent } = useScenarioStore.getState()
    const result = generateReward(rewardInput, mapName, { quests: scenario.quests.map((q) => q.sid), dialogs: Object.keys(dialogs) })
    setLocalizationBatch(result.localizationTokens)
    setDialogFlow(result.dialogFlow.id, result.dialogFlow)
    appendGeneratedContent(result.quest, [])
    setRewardInput(EMPTY_REWARD)
    setSelectedId(null)
    onOpenChange(false)
  }

  const handleAddConversation = () => {
    const { scenario, dialogs, mapName, appendGeneratedContent } = useScenarioStore.getState()
    const result = generateConversation(conversation, mapName, { quests: scenario.quests.map((q) => q.sid), dialogs: Object.keys(dialogs) })
    setLocalizationBatch(result.localizationTokens)
    setDialogFlow(result.dialogFlow.id, result.dialogFlow)
    appendGeneratedContent(result.quest, [])
    // The closing line the user marked: hand over to the dialog editor so they can add an action to it.
    if (result.focusSlide) useScenarioStore.getState().openDialogEditor(result.dialogFlow.id, result.focusSlide)
    setConversation(emptyConversation())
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
  const P = 'guides.templatePickerDialog.'

  // Layout from the Figma redesign (file "TSE – Template dialogs", screens A and B).
  const exampleCard = (tpl: (typeof templateIndex.templates)[number]) => {
    const selected = selectedId === tpl.id
    return (
      <button
        key={tpl.id}
        type="button"
        onClick={() => setSelectedId(tpl.id)}
        aria-pressed={selected}
        className={cn(
          'flex flex-col gap-2.5 rounded-lg border p-3.5 text-left transition-colors',
          selected ? 'border-2 border-primary bg-accent' : 'border-border bg-card hover:border-primary/50',
        )}
      >
        <span className="flex items-center gap-2.5">
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md', selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
            <ScrollText className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold">{tpl.name}</span>
        </span>
        <span className="text-xs leading-[17px] text-muted-foreground">{tpl.description}</span>
      </button>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0', isConversation ? 'max-w-5xl' : isMessage || isReward ? 'max-w-4xl' : 'max-w-3xl')}>
        <DialogHeader className="flex-row items-center gap-3.5 space-y-0 px-7 py-5 text-left">
          {isQuick && (
            <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => setSelectedId(null)} aria-label={t('tree.scriptTemplateDialog.back')}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div className="space-y-0.5">
            <DialogTitle className="text-xl">{isConversation ? t(`${P}conversation.name`) : isReward ? t(`${P}reward.name`) : isMessage ? t(`${P}message.name`) : t(`${P}title`)}</DialogTitle>
            <DialogDescription>{isConversation ? t(`${P}conversation.subtitle`) : isReward ? t(`${P}reward.subtitle`) : isMessage ? t(`${P}message.subtitle`) : t(`${P}subtitle`)}</DialogDescription>
          </div>
        </DialogHeader>

        <div className="space-y-5 overflow-y-auto px-7 pb-5 pt-1">
          {isConversation ? (
            <ConversationTemplateForm value={conversation} onChange={setConversation} />
          ) : isReward ? (
            <MessageTemplateForm value={rewardInput} onChange={setRewardInput} reward />
          ) : isMessage ? (
            <MessageTemplateForm value={{ ...message, gold: '' }} onChange={setMessage} />
          ) : (
            <>
              <section className="space-y-2.5">
                <p className="flex items-center gap-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t(`${P}addToProject`)}</span>
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">{t(`${P}keepsWork`)}</span>
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(MESSAGE_ID)}
                  className="flex w-full flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/50"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                      <MessageSquare className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold">{t(`${P}message.name`)}</span>
                  </span>
                  <span className="text-xs leading-[17px] text-muted-foreground">{t(`${P}message.description`)}</span>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-accent-foreground">
                    {t(`${P}setUp`)} <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedId(REWARD_ID)}
                  className="flex w-full flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/50"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                      <Coins className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold">{t(`${P}reward.name`)}</span>
                  </span>
                  <span className="text-xs leading-[17px] text-muted-foreground">{t(`${P}reward.description`)}</span>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-accent-foreground">
                    {t(`${P}setUp`)} <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedId(CONVERSATION_ID)}
                  className="flex w-full flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/50"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                      <GitBranch className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold">{t(`${P}conversation.name`)}</span>
                  </span>
                  <span className="text-xs leading-[17px] text-muted-foreground">{t(`${P}conversation.description`)}</span>
                  <span className="flex items-center gap-1.5 text-sm font-medium text-accent-foreground">
                    {t(`${P}setUp`)} <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </button>
                </div>
              </section>

              <div className="h-px bg-border" />

              <section className="space-y-4">
                <p className="flex items-center gap-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t(`${P}startFromExample`)}</span>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">{t(`${P}replacesProject`)}</span>
                </p>
                {templateIndex.categories.map((cat) => {
                  const templates = templateIndex.templates.filter((tpl) => tpl.category === cat.id)
                  if (templates.length === 0) return null
                  return (
                    <div key={cat.id} className="space-y-2.5">
                      <p className="text-xs font-medium text-muted-foreground">{cat.label}</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{templates.map(exampleCard)}</div>
                    </div>
                  )
                })}
                {error && <p className="text-xs text-destructive">{error}</p>}
              </section>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-border bg-card px-7 py-4">
          <div className="min-w-0 flex-1">
            {isConversation ? (
              <>
                <p className="text-xs font-medium">{t(`${P}message.summary`, { when: whenParts(conversation, t) })}</p>
                <p className="text-[11px] text-muted-foreground">
                  {conversationErrors.length > 0
                    ? t(`${P}conversation.${conversationErrors[0]}`)
                    : t(`${P}conversation.summaryAdds`, { slides: treeStats(conversation.root).lines })}
                </p>
              </>
            ) : isReward ? (
              <>
                <p className="text-xs font-medium">{t(`${P}message.summary`, { when: whenParts(rewardInput, t) })}</p>
                <p className="text-[11px] text-muted-foreground">{rewardErrors.length > 0 ? t(`${P}message.${rewardErrors[0]}`) : t(`${P}reward.summaryAdds`)}</p>
              </>
            ) : isMessage ? (
              <>
                <p className="text-xs font-medium">{t(`${P}message.summary`, { when: whenParts(message, t) })}</p>
                <p className="text-[11px] text-muted-foreground">{messageErrors.length > 0 ? t(`${P}message.${messageErrors[0]}`) : t(`${P}message.summaryAdds`)}</p>
              </>
            ) : (
              selectedTemplate && (
                <p className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {t(`${P}replaceWarning`, { name: selectedTemplate.name })}
                </p>
              )
            )}
          </div>
          {isQuick && (
            <Button variant="outline" data-skin-large onClick={() => setSelectedId(null)}>
              {t('tree.scriptTemplateDialog.back')}
            </Button>
          )}
          <Button variant="outline" data-skin-large onClick={() => onOpenChange(false)}>
            {t('shared.cancel')}
          </Button>
          {isConversation ? (
            <Button data-skin-large onClick={handleAddConversation} disabled={conversationErrors.length > 0}>
              {t(`${P}add`)}
            </Button>
          ) : isReward ? (
            <Button data-skin-large onClick={handleAddReward} disabled={rewardErrors.length > 0}>
              {t(`${P}add`)}
            </Button>
          ) : isMessage ? (
            <Button data-skin-large onClick={handleAddMessage} disabled={messageErrors.length > 0}>
              {t(`${P}add`)}
            </Button>
          ) : (
            <Button data-skin-large onClick={handleLoad} disabled={!selectedTemplate || loading}>
              {loading ? t(`${P}loading`) : t(`${P}load`)}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
