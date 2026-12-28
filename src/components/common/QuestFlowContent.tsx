import '@xyflow/react/dist/style.css'

import { useMemo, useState, useCallback, type ComponentType } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Panel,
  type NodeTypes,
  type ReactFlowInstance,
  type NodeMouseHandler,
} from '@xyflow/react'
import {
  buildQuestFlow,
  type SubQuestNodeData,
  type FlowNode,
} from '@/lib/quest-flow'
import { SubQuestNode } from './quest-flow/SubQuestNode'
import { QuestGroupNode } from './quest-flow/QuestGroupNode'
import { EndNode } from './quest-flow/EndNode'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { DraggableDialogDragHandle } from '@/components/common/DraggableDialogContent'
import { Badge } from '@/components/ui/badge'
import { Maximize2, X, Zap } from '@/components/ui/icons'
import type { ScenarioFile, SelectionType } from '@/types/scenario'
import { useTranslation } from 'react-i18next'

// ─── nodeTypes must be defined outside the component (React Flow requirement) ─

const NODE_TYPES: NodeTypes = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  subquest:   SubQuestNode   as ComponentType<any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  questGroup: QuestGroupNode as ComponentType<any>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  endNode:    EndNode        as ComponentType<any>,
}

// ─── Info panel shown when a subquest node is selected ────────────────────────

interface InfoPanelProps {
  data: SubQuestNodeData
  onNavigate: (qi: number, sqi: number) => void
  onClose: () => void
}

function InfoPanel({ data, onNavigate, onClose }: InfoPanelProps) {
  const { t } = useTranslation()
  return (
    <div className="rounded-lg border border-border bg-card text-card-foreground shadow-lg p-3 w-56 text-xs">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            {data.isEntry && <Zap className="h-3 w-3 shrink-0" style={{ color: data.color }} />}
            <span className="font-mono font-semibold truncate">{data.sid}</span>
          </div>
          <p className="text-muted-foreground truncate mt-0.5">{data.questSid}</p>
        </div>
        <button
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
          onClick={onClose}
          aria-label={t('ui.close')}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2 mb-3">
        <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
          {t('common.questFlowDialog.triggerCount', { count: data.triggerCount })}
        </Badge>
        {data.isEntry && (
          <Badge variant="outline" className="h-4 px-1.5 text-[10px]" style={{ borderColor: data.color, color: data.color }}>
            {t('common.questFlowDialog.entry')}
          </Badge>
        )}
      </div>

      <Button
        size="sm"
        variant="default"
        className="w-full h-7 text-xs"
        onClick={() => onNavigate(data.questIdx, data.subQuestIdx)}
      >
        {t('common.questFlowDialog.openInEditor')}
      </Button>
    </div>
  )
}

// ─── Content (used by both docked and undocked) ───────────────────────────────

interface QuestFlowContentProps {
  scenario: ScenarioFile
  onNavigate: (type: SelectionType, path: number[]) => void
  /**
   * When true clicking a node fires onNavigate without any "close" side-effect.
   * When false (default / docked) the close-on-nav toggle is shown.
   */
  alwaysOpen?: boolean
  onCloseRequested?: () => void
}

export function QuestFlowContent({ scenario, onNavigate, alwaysOpen, onCloseRequested }: QuestFlowContentProps) {
  const { t, i18n } = useTranslation()
  const [showLabels, setShowLabels]     = useState(true)
  const [closeOnNav, setCloseOnNav]     = useState(true)
  const [selectedId, setSelectedId]     = useState<string | null>(null)
  const [rfInstance, setRfInstance]     = useState<ReactFlowInstance<FlowNode> | null>(null)

  const { nodes, edges } = useMemo(() => buildQuestFlow(scenario), [scenario, i18n.language]) // eslint-disable-line react-hooks/exhaustive-deps

  const displayEdges = useMemo(
    () => showLabels ? edges : edges.map((e) => ({ ...e, label: undefined })),
    [edges, showLabels],
  )

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId && n.type === 'subquest') ?? null,
    [nodes, selectedId],
  )

  const handleNodeClick: NodeMouseHandler<FlowNode> = useCallback((_, node) => {
    if (node.type === 'subquest') setSelectedId(node.id)
  }, [])

  const handlePaneClick = useCallback(() => setSelectedId(null), [])

  const handleNavigate = useCallback((qi: number, sqi: number) => {
    onNavigate('subquest', [qi, sqi])
    setSelectedId(null)
    if (!alwaysOpen && closeOnNav) onCloseRequested?.()
  }, [onNavigate, alwaysOpen, closeOnNav, onCloseRequested])

  const handleFitView = useCallback(() => {
    rfInstance?.fitView({ padding: 0.1 })
  }, [rfInstance])

  const isEmpty = nodes.filter((n) => n.type === 'subquest').length === 0

  return (
    <>
      {/* ── Header — doubles as the drag handle when inside a draggable dialog ── */}
      <DraggableDialogDragHandle className="flex items-center gap-4 px-5 py-3 border-b shrink-0">
        <p className="text-sm font-semibold leading-none">{t('common.questFlowDialog.questFlow')}</p>

        <div className="flex items-center gap-1.5">
          <Switch
            id="show-labels"
            checked={showLabels}
            onCheckedChange={setShowLabels}
            className="scale-90"
          />
          <Label htmlFor="show-labels" className="text-xs text-muted-foreground cursor-pointer">
            {t('common.questFlowDialog.labels')}
          </Label>
        </div>

        {/* Only show the toggle when docked */}
        {!alwaysOpen && (
          <div className="flex items-center gap-1.5">
            <Switch
              id="qf-close-on-nav"
              checked={closeOnNav}
              onCheckedChange={setCloseOnNav}
              className="scale-90"
            />
            <Label htmlFor="qf-close-on-nav" className="text-xs text-muted-foreground cursor-pointer">
              {t('common.questFlowDialog.closeOnNavigate')}
            </Label>
          </div>
        )}

        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1.5 text-xs ml-auto mr-7"
          onClick={handleFitView}
          disabled={isEmpty}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          {t('common.questFlowDialog.fitView')}
        </Button>
      </DraggableDialogDragHandle>

      {/* ── Canvas ── */}
      <div className="flex-1 min-h-0">
        {isEmpty ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {t('common.questFlowDialog.noSubquestsYetAddQuests')}
          </div>
        ) : (
          <ReactFlow
            nodes={nodes}
            edges={displayEdges}
            nodeTypes={NODE_TYPES}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            onInit={setRfInstance}
            onNodeClick={handleNodeClick}
            onPaneClick={handlePaneClick}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={16} size={1} />

            {/* Info panel — top-right of canvas */}
            {selectedNode && selectedNode.type === 'subquest' && (
              <Panel position="top-right">
                <InfoPanel
                  data={selectedNode.data as SubQuestNodeData}
                  onNavigate={handleNavigate}
                  onClose={() => setSelectedId(null)}
                />
              </Panel>
            )}
          </ReactFlow>
        )}
      </div>
    </>
  )
}
