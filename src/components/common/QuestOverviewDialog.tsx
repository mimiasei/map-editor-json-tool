// Event Timeline and Quest Flow Diagram as two tabs of one window. Each tab still undocks into its own window.

import { useTranslation } from 'react-i18next'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import { DraggableDialogContent } from '@/components/common/DraggableDialogContent'
import UndockButton from '@/components/panels/UndockButton'
import { TimelineContent } from '@/components/common/TimelineContent'
import { QuestFlowContent } from '@/components/common/QuestFlowContent'
import { useScenarioStore } from '@/store/useScenarioStore'

export type QuestOverviewTab = 'timeline' | 'flow'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  tab: QuestOverviewTab
  onTabChange: (tab: QuestOverviewTab) => void
  /** Called when the user clicks the undock button for the shown tab. Tauri-only. */
  onUndock?: (tab: QuestOverviewTab) => void
  /** Which tabs are already open in a separate window. */
  undocked: Record<QuestOverviewTab, boolean>
}

export default function QuestOverviewDialog({ open, onOpenChange, tab, onTabChange, onUndock, undocked }: Props) {
  const { t } = useTranslation()
  const { scenario, setSelection } = useScenarioStore()
  const tabs: [QuestOverviewTab, string][] = [
    ['timeline', t('common.timelineDialog.eventTimeline')],
    ['flow', t('common.questFlowDialog.questFlowDiagram')],
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DraggableDialogContent
        className="p-0 gap-0 overflow-hidden"
        defaultWidth={Math.round(window.innerWidth * 0.92)}
        defaultHeight={Math.round(window.innerHeight * 0.92)}
        minWidth={700}
        minHeight={500}
        storageKey="quest-overview"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t('layout.toolbar.questOverview')}</DialogTitle>

        <div role="tablist" className="flex shrink-0 items-center gap-1 border-b border-border px-4 pt-2 pr-16">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTabChange(id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs border-b-2 -mb-px whitespace-nowrap transition-colors ${tab === id ? 'border-primary text-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-accent/40'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* UndockButton: stop propagation so clicking it does not start a drag */}
        {onUndock && (
          <div className="group absolute top-3 right-10 z-40" onPointerDown={(e) => e.stopPropagation()}>
            <UndockButton panelId={tab} onUndock={() => onUndock(tab)} disabled={undocked[tab]} />
          </div>
        )}

        {tab === 'timeline' ? (
          <TimelineContent scenario={scenario} onSelect={(type, path) => setSelection(type, path)} onCloseRequested={() => onOpenChange(false)} />
        ) : (
          <QuestFlowContent scenario={scenario} onNavigate={(type, path) => setSelection(type, path)} onCloseRequested={() => onOpenChange(false)} />
        )}
      </DraggableDialogContent>
    </Dialog>
  )
}
