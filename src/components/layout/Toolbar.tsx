import { useEffect } from 'react'
import { useStore } from 'zustand'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useGuideStore } from '@/store/useGuideStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useMapContextStore } from '@/store/useMapContextStore'
import GameArtworkDialog from '@/components/common/GameArtworkDialog'
import SettingsDialog, { type SettingsTab } from '@/components/common/SettingsDialog'
import { StatsContent, MapStatsContent } from '@/components/common/StatsContent'
import UndockButton from '@/components/panels/UndockButton'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { importScenario } from '@/lib/import'
import { exportProjectJson, isScenarioEmpty } from '@/lib/export'
import { exportMapZip } from '@/lib/zip-export'
import { validateScenario } from '@/lib/validate'
import { findMapValidationIssues, describeMapValidationIssue, type MapValidationIssue } from '@/lib/map-grid/map-validation'
import { findPlayerSetupProblems, describePlayerSetupProblem, type PlayerSetupProblem } from '@/lib/map-grid/player-setup-validation'
import { mapHasWinCondition } from '@/lib/map-grid/win-condition-check'
import {
  findUnreachablePlacements, PLAYER_START_SIDS, describeUnreachablePlacement, type UnreachablePlacement,
  findIsolatedPlayerStarts, describeIsolatedPlayerStart, type IsolatedPlayerStart,
} from '@/lib/map-grid/reachability-validation'
import { findGuardRewardMismatches, describeGuardRewardMismatch, scaleGuardEdit, type GuardRewardMismatch } from '@/lib/map-grid/guard-reward'
import { computeZoneEconomy, type ZoneEconomy } from '@/lib/map-grid/zone-economy'
import { checkForUpdate } from '@/lib/updater'
import { buildIconRequests, newlyRequestedIcons } from '@/lib/catalog/icon-requests'
import { openFile, saveFile, saveToPath, isTauri, pickCoreZip, confirmDialog, readTextFileAt, readBinaryFile, pickMapOrScriptPath } from '@/lib/native-fs'
import { openAndLoadMapFile, openMapFromPath, commitMapWithPathPrompt } from '@/lib/map-file'
import { getRecentFiles, recordRecentFile, removeRecentFile, type RecentFile } from '@/lib/recent-files'
import { DraggableDialogContent, DraggableDialogDragHandle } from '@/components/common/DraggableDialogContent'
import NewMapDialog from '@/components/common/NewMapDialog'
import { usePendingPlanStore } from '@/store/usePendingPlanStore'
import GenerateOnMapDialog from '@/components/common/GenerateOnMapDialog'
import { runHistory } from '@/lib/history-actions'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useOnboardingStore } from '@/store/useOnboardingStore'
import { saveMapFile } from '@/lib/map-save'
import { logInfo, logWarn, logError } from '@/lib/logger'
import { Button } from '@/components/ui/button'
import { usePublishNeeded, nudgeToPublishIfNeeded } from '@/hooks/usePublishNeeded'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { AiMagic,
  FilePlus,
  Upload,
  Info,
  ShieldCheck,
  PanelLeft,
  PenLine,
  Braces,
  AlertTriangle,
  Trash2,
  CheckCircle,
  Undo2,
  Redo2,
  Search,
  Workflow,
  Languages,
  Package,
  BookOpen,
  Database,
  Loader2,
  MessageSquare,
  Sun,
  Moon,
  ChevronDown,
  Settings,
  RefreshCw,
  Save,
  Wand2,
  UploadCloud,
  FileInput,
  Dices,
  LayoutGrid,
  Layers,
  ListChecks,
  MoreHorizontal,
  ScrollText,
  MapsSearch,
} from '@/components/ui/icons'
import ToolButton from '@/components/map-grid/ToolButton'
import { cn } from '@/lib/utils'
import { useState, useRef, useMemo, type MouseEvent } from 'react'
import { findEntranceBlockers } from '@/lib/map-grid/entrance-validation'
import { useTheme } from '@/hooks/useTheme'
import ThumbnailExtractDialog from '@/components/common/ThumbnailExtractDialog'
import ImportH3mDialog from '@/components/common/ImportH3mDialog'
import PublishDialog from '@/components/common/PublishDialog'
import AboutDialog from '@/components/common/AboutDialog'
import { useHotkeyCombo } from '@/store/useHotkeyStore'
import { comboLabel } from '@/lib/hotkeys'
import WhatsNewDialog from '@/components/common/WhatsNewDialog'
import PlayerBalancePanel, { DecorationBalanceSection, ZoneEconomySection } from '@/components/common/PlayerBalancePanel'
import { computeDecorationBalance, type DecorationBalance } from '@/lib/map-grid/decoration-balance'
import { computePlayerBalance, type PlayerBalance } from '@/lib/map-grid/player-balance'
import { applyAutoPlayerAreas, hasPlayerAreas, playerCities } from '@/lib/map-grid/auto-player-areas'
import { planRebalance, type RebalanceSuggestion } from '@/lib/map-grid/player-rebalance'
import RebalanceDialog from '@/components/common/RebalanceDialog'
import { BalanceScale, BarChart2, type AppIcon, Eraser, GraduationCap, ImageIcon, Import } from '@/components/ui/icons'

import { useMapGridStore } from '@/store/useMapGridStore'
import { useTranslation } from 'react-i18next'

interface ToolbarProps {
  onSearchOpen?: () => void
  onQuestOverviewOpen?: () => void
  /** Opens the Statistics panel in its own window (desktop). */
  onStatsUndock?: () => void
  statsUndocked?: boolean
  onTemplateOpen?: () => void
  onScriptTemplatesOpen?: () => void
  onStoryBuilderOpen?: () => void
  onGuidesOpen?: () => void
  onDialogBrowserOpen?: () => void
  onGameDatabaseOpen?: () => void
  onMapGridOpen?: () => void
  mapGridOpen?: boolean
  /** Called when the Generate Random Map action is triggered (menu item) —
   *  AppShell renders the actual pane (issue #232: full-pane view, same
   *  swap pattern as Map Grid, not a floating dialog rendered here). */
  onGenerateMapOpen?: () => void
  /** Called when the New action is triggered (button or native menu) */
  onNew?: () => void
  /** Called when the Open/Import action is triggered */
  onOpen?: () => void
  /** Called when the Save action is triggered (Ctrl+S / native menu) */
  onSave?: () => void
  /** Called when Save As is triggered */
  onSaveAs?: () => void
}

/** The delete buttons of one entry in the Validate list: the object itself, and (when known) the objects standing in the way. Clicks do not reach the entry's own jump-to-tile click. */
function IssueDeleteButtons({ onDelete, onDeleteBlockers, blockerCount }: { onDelete: () => void; onDeleteBlockers?: () => void; blockerCount?: number }) {
  const { t } = useTranslation()
  const stop = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); fn() }
  return (
    <span className="flex shrink-0 items-start gap-1">
      {onDeleteBlockers && (blockerCount ?? 0) > 0 && (
        <button type="button" className="rounded px-1 text-xs underline-offset-2 hover:underline" title={t('common.mapValidationErrorDialog.deleteBlockersTitle')} onClick={stop(onDeleteBlockers)}>
          {t('common.mapValidationErrorDialog.deleteBlockers')}
        </button>
      )}
      <button type="button" className="rounded p-0.5 hover:bg-destructive/20" title={t('common.mapValidationErrorDialog.deleteObject')} onClick={stop(onDelete)}>
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </span>
  )
}

// Text tabs of the view switch; the tools themselves are ToolButtons (map-grid/ToolButton.tsx), like the Map Grid's own.
const VIEW_TAB = 'flex h-7 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40'
const VIEW_TAB_ON = 'bg-[hsl(var(--accent)/0.5)] text-foreground'
const VIEW_TAB_OFF = 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'

type CheckTab = 'problems' | 'fairness' | 'stats'

export default function Toolbar({
  onSearchOpen,
  onQuestOverviewOpen,
  onStatsUndock,
  statsUndocked,
  onTemplateOpen,
  onScriptTemplatesOpen,
  onStoryBuilderOpen,
  onGuidesOpen,
  onDialogBrowserOpen,
  onGameDatabaseOpen,
  onMapGridOpen,
  mapGridOpen,
  onGenerateMapOpen,
  onNew,
}: ToolbarProps) {
  const { t, i18n } = useTranslation()
  const {
    scenario,
    isDirty,
    panels,
    currentFileName,
    mapFilePath,
    mapName,
    dialogs,
    localization,
    translations,
    customHeroes,
    customMapObjects,
    customArtifacts,
    customBuffs,
    setScenario,
    markClean,
    markZipPublished,
    setCurrentFile,
    togglePanel,
    setLocalizationDialogOpen,
    setMapName,
    setDialogFlow,
    setLocalizationBatch,
    setTranslations,
    setCustomHero,
    setCustomMapObject,
    setCustomArtifact,
    setCustomBuff,
  } = useScenarioStore()

  const mapIsDirty = useMapDocumentStore((s) => s.mapIsDirty)

  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false)
  const [checkOpen,           setCheckOpen]           = useState(false)
  const [checkTab,            setCheckTab]            = useState<CheckTab>('problems')
  // Same on-demand rule as the placement check: scored when the dialog opens, from the loaded map. The score is the one the random map
  // generator itself uses to pick and warn (computePlayerBalance).
  const [generateOnMapOpen,   setGenerateOnMapOpen]   = useState(false)
  // A boolean selector, so map edits don't re-render the toolbar.
  const hasMap = useMapContextStore((s) => !!s.context)
  const mapContext = useMapContextStore((s) => s.context)
  const setSelection = useScenarioStore((s) => s.setSelection)
  const rmgOpen = useViewBridgeStore((s) => s.rmgOpen)
  const mapFromImageOpen = useViewBridgeStore((s) => s.mapFromImageOpen)
  // The X of the Map Grid shows the start screen with the map still loaded; the map's own tools wait until it is shown again.
  const startScreenOpen = useViewBridgeStore((s) => s.startScreenOpen)
  const goToQuests = useViewBridgeStore((s) => s.goToQuests)
  const viewMapCombo = useHotkeyCombo('viewMap')
  const viewQuestsCombo = useHotkeyCombo('viewQuests')
  // A pick started from the quests editor owns the view switch until it resolves or is cancelled.
  const pickPending = useViewBridgeStore((s) => s.pendingPick !== null)
  const mapView = !!mapGridOpen || rmgOpen || mapFromImageOpen
  const [fairness, setFairness] = useState<PlayerBalance | null>(null)
  const [decorationBalance, setDecorationBalance] = useState<DecorationBalance | null>(null)
  const [zoneEconomy, setZoneEconomy] = useState<ZoneEconomy | null>(null)
  /** Whether the map has Player Areas, and how many player cities it has (the area painter needs two). */
  const [areaState, setAreaState] = useState({ hasAreas: false, cities: 0 })
  const [rebalanceOpen, setRebalanceOpen] = useState(false)
  const [rebalancePlan, setRebalancePlan] = useState<RebalanceSuggestion[]>([])
  const [scenarioSectionOpen, setScenarioSectionOpen] = useState(true)
  const [placementSectionOpen, setPlacementSectionOpen] = useState(true)
  /** Which bulk delete is waiting for its confirmation in the Validate dialog. */
  const [bulkDelete, setBulkDelete] = useState<'blockers' | 'objects' | null>(null)
  // On-demand only (per issue: no continuous/auto-validation while editing)
  // — (re)computed just before the Validate dialog opens, never on every
  // render like the scenario `validation` below. null means either "not
  // checked yet this session" or "no map currently loaded".
  const [mapPlacementCheck, setMapPlacementCheck] = useState<{ issues: MapValidationIssue[]; unreachable: UnreachablePlacement[]; isolated: IsolatedPlayerStart[]; setup: PlayerSetupProblem[] } | null>(null)
  const [placementAutoFixing, setPlacementAutoFixing] = useState(false)
  /** Advisory list next to the placement check: guards that do not fit their object. Needs the catalog, so empty without one. */
  const [guardRewards, setGuardRewards] = useState<GuardRewardMismatch[]>([])
  const [importErrors,        setImportErrors]        = useState<string[]>([])
  const [importWarnings,      setImportWarnings]      = useState<string[]>([])
  const [importFeedbackOpen,  setImportFeedbackOpen]  = useState(false)
  const [thumbnailDialogOpen, setThumbnailDialogOpen] = useState(false)
  const [artworkOpen, setArtworkOpen] = useState(false)
  const [settingsOpen,        setSettingsOpen]        = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  const [publishOpen,         setPublishOpen]         = useState(false)
  const [updateChecking,      setUpdateChecking]      = useState(false)
  const [updateMessage,       setUpdateMessage]       = useState<string | null>(null)
  const [aboutOpen,           setAboutOpen]           = useState(false)
  const [whatsNewOpen,        setWhatsNewOpen]        = useState(false)
  const [newMapOpen,          setNewMapOpen]          = useState(false)
  const openMapFromImage = useViewBridgeStore((s) => s.openMapFromImage)
  const [importH3mOpen,       setImportH3mOpen]       = useState(false)

  const selectNode = useMapGridStore((s) => s.selectNode)
  const requestMapGridFocus = useMapGridStore((s) => s.requestFocus)

  const focusOnTile = (x: number, z: number, node: number) => {
    onMapGridOpen?.()       // prop Toolbar already receives from AppShell
    selectNode(node)
    requestMapGridFocus(x, z)
  }

  // Generate Random Map now renders as a full pane from AppShell (issue
  // #232), not a dialog here — its own warnings arrive via this one-shot
  // store field instead of a direct callback, feeding the same import-
  // feedback dialog New Map/Import H3/Open already use below.
  const pendingGeneratedWarnings = useViewBridgeStore((s) => s.pendingGeneratedWarnings)
  const clearGeneratedWarnings = useViewBridgeStore((s) => s.clearGeneratedWarnings)
  useEffect(() => {
    if (!pendingGeneratedWarnings) return
    setImportWarnings(pendingGeneratedWarnings)
    setImportFeedbackOpen(true)
    clearGeneratedWarnings()
  }, [pendingGeneratedWarnings, clearGeneratedWarnings])

  // A plan came with the picture (Map from image or description): Generate on map opens, picks it up and finishes the map.
  const planWaiting = usePendingPlanStore((st) => st.autoFinish)
  useEffect(() => { if (planWaiting) setGenerateOnMapOpen(true) }, [planWaiting])

  // ── Manual update check ──────────────────────────────────────────────────────
  // The startup check is silent by design, so this is the only way to learn that
  // you're already current — or to re-check after dismissing the banner.
  const handleCheckForUpdates = async () => {
    setUpdateChecking(true)
    setUpdateMessage(null)
    try {
      const outcome = await checkForUpdate()
      switch (outcome.status) {
        case 'update':
          // AppShell owns the banner and dialog — hand the result over.
          window.dispatchEvent(new CustomEvent('oe:update-found', { detail: outcome.update }))
          break
        case 'current':
          setUpdateMessage(`You're on the latest version (${outcome.currentVersion}).`)
          break
        case 'unsupported':
          setUpdateMessage(
            import.meta.env.DEV
              ? t('layout.toolbar.updatesDisabledDev')
              : t('layout.toolbar.updatesDesktopOnly'),
          )
          break
        case 'error':
          setUpdateMessage(`Could not check for updates: ${outcome.message}`)
          break
      }
    } finally {
      setUpdateChecking(false)
    }
  }

  const { theme, toggleTheme, skinLocked } = useTheme()

  // useGuideStore still needed for templateAnnotations hydration on import

  // ── Catalog ──────────────────────────────────────────────────────────────────
  const { catalog, loading: catalogLoading, error: catalogError, load: loadCatalog, loadFromFile: loadCatalogFromFile, loadFromPath: loadCatalogFromPath, clear: clearCatalog } = useCatalogStore()

  // Same source as the artwork banner in AppShell, so the two cannot disagree.
  const pendingIcons = useMemo(
    () => (isTauri() && catalog ? newlyRequestedIcons(buildIconRequests(catalog)).length : 0),
    [catalog],
  )
  const [catalogDialogOpen, setCatalogDialogOpen] = useState(false)
  const catalogFileInputRef = useRef<HTMLInputElement | null>(null)

  const handleCatalogFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    await loadCatalogFromFile(file)
    e.target.value = ''
  }

  const handleCatalogPickFile = async () => {
    if (isTauri()) {
      try {
        const path = await pickCoreZip()
        if (path) {
          await loadCatalogFromPath(path)
          return
        }
      } catch {
        // fallback to file input
      }
    }
    catalogFileInputRef.current?.click()
  }
  // The buttons act on the map's history while the Map Grid is open, on the scenario's otherwise (lib/history-actions.ts).
  const scenarioCanUndo = useStore(useScenarioStore.temporal, (s) => s.pastStates.length > 0)
  const scenarioCanRedo = useStore(useScenarioStore.temporal, (s) => s.futureStates.length > 0)
  const mapCanUndo = useStore(useMapDocumentStore.temporal, (s) => s.pastStates.length > 0)
  const mapCanRedo = useStore(useMapDocumentStore.temporal, (s) => s.futureStates.length > 0)
  const canUndo = mapGridOpen ? mapCanUndo : scenarioCanUndo
  const canRedo = mapGridOpen ? mapCanRedo : scenarioCanRedo

  const handleUndo = () => { runHistory('undo') }
  const handleRedo = () => { runHistory('redo') }

  // ── Import (Open JSON) ────────────────────────────────────────────────────────
  const handleImport = async () => {
    // Opens a .json file only. For .map files use handleOpenMap.
    const result = await openFile()
    if (result) loadImportedJson(result)
  }

  const loadImportedJson = (result: { name: string; path: string; content: string }) => {
    const { scenario: imported, errors, warnings, mapName: mn, dialogs: dl, localization: loc, translations: tr, customHeroes: ch, customMapObjects: cmo, customArtifacts: ca, customBuffs: cb, annotations } = importScenario(result.content)
    if (imported) {
      setScenario(imported)
      setCurrentFile(result.path || null, result.name)
      setMapName(mn)
      // Hydrate dialogs
      for (const [id, flow] of Object.entries(dl)) {
        setDialogFlow(id, flow)
      }
      // Hydrate localization
      if (Object.keys(loc).length > 0) setLocalizationBatch(loc)
      // Hydrate extra languages (absent in files saved before multi-language support)
      setTranslations(tr)
      // Hydrate custom hero identities (absent in files saved before issue #139)
      for (const [heroSid, def] of Object.entries(ch)) setCustomHero(heroSid, def)
      // Hydrate custom map object identities (absent in files saved before issue #146)
      for (const [id, def] of Object.entries(cmo)) setCustomMapObject(id, def)
      // Hydrate custom artifact identities (absent in files saved before issue #150)
      for (const [id, def] of Object.entries(ca)) setCustomArtifact(id, def)
      // Hydrate custom buff identities (absent in files saved before issue #165)
      for (const [id, def] of Object.entries(cb)) setCustomBuff(id, def)
      // Hydrate template annotations
      if (Object.keys(annotations).length > 0) {
        useGuideStore.setState({ templateAnnotations: annotations })
      }
      logInfo(`Imported: ${result.name}`)
      if (result.path) recordRecentFile(result.path, 'json')
    }
    if (errors.length > 0 || warnings.length > 0) {
      logWarn(`Import of ${result.name}: ${errors.length} error(s), ${warnings.length} warning(s)`)
      setImportErrors(errors)
      setImportWarnings(warnings)
      setImportFeedbackOpen(true)
    }
  }

  // ── New Map — same unsaved-changes guard as AppShell's own "New" (scenario-
  // only) handler, since creating a new map discards the currently loaded
  // one immediately once the user actually hits "Create" in the dialog
  // (NewMapDialog → createNewMap → loadParsedMapFile, unconditionally).
  const handleNewMapClick = async () => {
    if (isDirty || mapIsDirty) {
      const ok = await confirmDialog(
        t('layout.toolbar.confirmNewMap'),
        t('layout.toolbar.confirmNewMapTitle'),
      )
      if (!ok) return
    }
    setNewMapOpen(true)
  }

  // ── Map from image — creates a new map like New Map, so the same guard.
  const handleMapFromImageClick = async () => {
    if (isDirty || mapIsDirty) {
      const ok = await confirmDialog(t('layout.toolbar.confirmNewMap'), t('layout.toolbar.confirmNewMapTitle'))
      if (!ok) return
    }
    openMapFromImage()
  }

  // ── Import H3 Map — same unsaved-changes guard as New Map above, since a
  // successful import discards the currently loaded map immediately (loads
  // the converted result via loadParsedMapFile, unconditionally — see
  // import-h3m-file.ts).
  const handleImportH3mClick = async () => {
    if (isDirty || mapIsDirty) {
      const ok = await confirmDialog(
        t('layout.toolbar.confirmImportH3'),
        t('layout.toolbar.confirmImportH3Title'),
      )
      if (!ok) return
    }
    setImportH3mOpen(true)
  }

  // ── Generate Random Map — same unsaved-changes guard as New Map/Import H3
  // Map above, since a successful generation discards the currently loaded
  // map immediately (loads the generated result via loadParsedMapFile,
  // unconditionally — see generate-map-file.ts).
  const handleGenerateMapClick = async () => {
    if (isDirty || mapIsDirty) {
      const ok = await confirmDialog(
        t('layout.toolbar.confirmGenerate'),
        t('layout.toolbar.confirmGenerateTitle'),
      )
      if (!ok) return
    }
    onGenerateMapOpen?.()
  }

  // ── File > Open Recent... — same unsaved-changes guard as New Map above, since opening replaces what is loaded.
  const handleOpenRecentEntry = async (entry: RecentFile) => {
    if (isDirty || mapIsDirty) {
      const ok = await confirmDialog(t('layout.toolbar.confirmOpenRecent', { name: entry.name }), t('layout.toolbar.confirmOpenRecentTitle'))
      if (!ok) return
    }
    try {
      if (entry.kind === 'map') {
        const result = await openMapFromPath(entry.path)
        if (result.warnings.length > 0) {
          setImportWarnings(result.warnings)
          setImportFeedbackOpen(true)
        }
        onMapGridOpen?.()   // a .map opens in the Map Grid, its main workspace
      } else {
        const content = await readTextFileAt(entry.path)
        if (content === null) throw new Error(`Could not read ${entry.path}. It may have been moved or deleted.`)
        loadImportedJson({ name: entry.name, path: entry.path, content })
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      logError(`Failed to open recent file: ${msg}`)
      // The menu can't offer an X per entry, so a file that is gone drops off the list when it fails to open.
      removeRecentFile(entry.path)
      setImportErrors([msg])
      setImportFeedbackOpen(true)
    }
  }

  // ── Open (desktop): a .map, or a scenario .json ──────────────────────────────
  // A .json that has its map next to it (testquest.json beside testquest.map, or x.map.json) opens that map, which loads the
  // .json as its quests. A script with no map is still opened, as a script only, with a notice.
  const openMapAt = async (path: string) => {
    try {
      const result = await openMapFromPath(path)
      logInfo(`Opened .map: ${result.name}`)
      if (result.warnings.length > 0) {
        setImportWarnings(result.warnings)
        setImportFeedbackOpen(true)
      }
      onMapGridOpen?.()   // a .map opens in the Map Grid, its main workspace
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      logError(`Failed to open .map: ${msg}`)
      setImportErrors([msg])
      setImportFeedbackOpen(true)
    }
  }

  const handleLoad = async () => {
    const path = await pickMapOrScriptPath()
    if (!path) return
    if (!/\.json$/i.test(path)) { await openMapAt(path); return }
    const stem = path.replace(/\.json$/i, '')
    const mapPath = /\.map$/i.test(stem) ? stem : `${stem}.map`
    if (await readBinaryFile(mapPath)) { await openMapAt(mapPath); return }
    const content = await readTextFileAt(path)
    if (content === null) {
      setImportErrors([`Could not read ${path}.`])
      setImportFeedbackOpen(true)
      return
    }
    loadImportedJson({ name: path.replace(/\\/g, '/').split('/').pop() ?? path, path, content })
    setImportWarnings((prev) => [...prev, t('layout.toolbar.jsonNoMapWarning')])
    setImportFeedbackOpen(true)
  }

  // ── Open .map file ────────────────────────────────────────────────────────────
  const handleOpenMap = async () => {
    console.log('[Toolbar] handleOpenMap called')
    try {
      console.log('[Toolbar] calling openAndLoadMapFile...')
      const result = await openAndLoadMapFile()
      console.log('[Toolbar] openAndLoadMapFile returned:', result)
      if (!result) return
      logInfo(`Opened .map: ${result.name}`)
      if (result.warnings.length > 0) {
        setImportWarnings(result.warnings)
        setImportFeedbackOpen(true)
      }
      onMapGridOpen?.()   // a .map opens in the Map Grid, its main workspace
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.error('[Toolbar] openAndLoadMapFile threw:', e)
      logError(`Failed to open .map: ${msg}`)
      setImportErrors([msg])
      setImportFeedbackOpen(true)
    }
  }

  // After a Save or Save As the notice (set by nudgeToPublishIfNeeded) says the game still lacks the ZIP, with the way to Publish.
  const publishNudge = useViewBridgeStore((s) => s.publishNudge)
  const setPublishNudge = useViewBridgeStore((s) => s.setPublishNudge)
  const publishNeeded = usePublishNeeded()
  useEffect(() => { if (!publishNeeded) setPublishNudge(false) }, [publishNeeded, setPublishNudge])

  // ── Save As ───────────────────────────────────────────────────────────────────
  // Always shows a file-save dialog, even when a .map/sidecar path is known —
  // commitMapWithPathPrompt({ forceNewPath: true }) (map-file.ts) is what
  // makes the .map half always prompt; plain Save calls the same function
  // with no options, which only prompts the very first time (a never-saved
  // map, e.g. one just created via New Map).
  const handleExport = async () => {
    if ((await commitMapWithPathPrompt({ forceNewPath: true })) !== 'saved') return // user cancelled the prompt — abort the whole Save As
    await saveSidecarAfterPrompt()
    nudgeToPublishIfNeeded()
  }

  const saveSidecarAfterPrompt = async () => {
    if (isScenarioEmpty(scenario, dialogs, localization, translations, customHeroes, customMapObjects, customArtifacts, customBuffs)) {
      markClean()
      return
    }
    const json = exportProjectJson(scenario, mapName, dialogs, localization, translations, customHeroes, customMapObjects, customArtifacts, customBuffs)
    // commitMapWithPathPrompt (map-file.ts) already derived and stored the
    // sidecar path alongside whatever .map path the user just picked in the
    // ONE dialog above — write straight there instead of prompting a SECOND
    // save dialog (which used to default to the .map's own file name,
    // producing a confusing "<map name>.map.json" once saved). Read fresh
    // from the store rather than the render-time `sidecarPath` closure,
    // since that prompt just updated it a moment ago.
    const freshSidecarPath = useScenarioStore.getState().sidecarPath
    if (isTauri() && freshSidecarPath) {
      await saveToPath(freshSidecarPath, json)
      // Keep showing the .map's name (set by commitMapWithPathPrompt), not the sidecar's.
      markClean()
      return
    }
    const saveName = currentFileName ?? 'scenario.json'
    const savedPath = await saveFile(json, saveName)
    // In browser saveFile always downloads and returns null — still mark clean
    if (savedPath) {
      setCurrentFile(savedPath, savedPath.replace(/\\/g, '/').split('/').pop() ?? savedPath)
      markClean()
    } else if (!isTauri()) {
      markClean()
    }
    // If Tauri + user cancelled (savedPath null), leave dirty state as-is
  }

  // ── Export map ZIP ────────────────────────────────────────────────────────────
  const [zipError, setZipError] = useState<string | null>(null)
  const [zipErrorOpen, setZipErrorOpen] = useState(false)

  const handleExportZip = async () => {
    try {
      const langs = await exportMapZip(mapName, dialogs, localization, translations, customHeroes, customMapObjects, customArtifacts, customBuffs, scenario)
      // Name the language files that landed — a missing translation used to be silent.
      if (langs) {
        logInfo(`Exported ZIP: ${langs.length} language file(s) — ${langs.join(', ')}`)
      }
      markZipPublished()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      logError(`Export ZIP failed: ${msg}`)
      setZipError(msg)
      setZipErrorOpen(true)
    }
  }

  // ── Re-save map (no changes) — desktop test feature, issue #120 ─────────────
  // The control experiment for whether the game rejects a map this tool has
  // repacked: same write path as an entity SID rename, zero semantic edits.
  const [mapResaving, setMapResaving] = useState(false)
  const [mapResaveResult, setMapResaveResult] = useState<{ ok: boolean; message: string } | null>(null)

  const handleResaveMap = async () => {
    if (!mapFilePath) return
    setMapResaving(true)
    try {
      const result = await saveMapFile(mapFilePath)
      logInfo(`Re-saved .map unchanged: ${mapFilePath} (backup ${result.backupCreated ? 'created' : 'already existed'} at ${result.backupPath})`)
      setMapResaveResult({
        ok: true,
        message: t(result.backupCreated ? 'layout.toolbar.resaved' : 'layout.toolbar.resavedBackupKept', { bytes: result.bytesWritten.toLocaleString(i18n.language), path: result.backupPath }),
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      logError(`Re-save .map failed: ${msg}`)
      setMapResaveResult({ ok: false, message: msg })
    } finally {
      setMapResaving(false)
    }
  }

  // ── Listen for actions dispatched by AppShell (native menu / keyboard) ───────
  //
  // These handlers read translations, dialogs, localization and mapName, and used to be
  // captured by an effect keyed on [scenario, currentFilePath, sidecarPath,
  // currentFileName]. Anything changed without also touching one of those — adding a
  // language, editing a dialog, renaming the map — left the registered listener holding
  // an older render's values, so Save As silently wrote stale data. That is how a French
  // translation could vanish from a saved project.
  //
  // Dispatching through a ref that is refreshed on every render removes the dependency
  // array as a correctness requirement, rather than listing four more names that the next
  // new field would miss again.
  const handlersRef = useRef({ handleNewMapClick, handleGenerateMapClick, handleImport, handleOpenMap, handleLoad, handleImportH3mClick, handleMapFromImageClick, handleExport, handleCheckForUpdates, handleOpenRecentEntry })
  handlersRef.current = { handleNewMapClick, handleGenerateMapClick, handleImport, handleOpenMap, handleLoad, handleImportH3mClick, handleMapFromImageClick, handleExport, handleCheckForUpdates, handleOpenRecentEntry }

  useEffect(() => {
    // Desktop has one Open for maps and scripts; the web build keeps its two (a .json import and a .map import).
    const onOpen      = () => { if (isTauri()) void handlersRef.current.handleLoad(); else handlersRef.current.handleImport() }
    const onOpenMap   = () => { if (isTauri()) void handlersRef.current.handleLoad(); else handlersRef.current.handleOpenMap() }
    const onImportJson = () => { handlersRef.current.handleImport() }
    const onNewMap    = () => { void handlersRef.current.handleNewMapClick() }
    const onRandomMap = () => { void handlersRef.current.handleGenerateMapClick() }
    const onHotkeys    = () => { setSettingsTab('shortcuts'); setSettingsOpen(true) }
    const onGenerateOnMap = () => { setGenerateOnMapOpen(true) }
    const onOpenRecentFile = (e: Event) => {
      const entry = getRecentFiles().find((f) => f.path === (e as CustomEvent<string>).detail)
      if (entry) void handlersRef.current.handleOpenRecentEntry(entry)
    }
    const onImportH3m = () => { void handlersRef.current.handleImportH3mClick() }
    const onAiMapSetup = () => { void handlersRef.current.handleMapFromImageClick() }
    const onSaveAs    = () => { handlersRef.current.handleExport() }

    const onAbout   = () => { setAboutOpen(true) }
    const onWhatsNew = () => { setWhatsNewOpen(true) }
    const onUpdates = () => { void handlersRef.current.handleCheckForUpdates() }

    window.addEventListener('oe:about',         onAbout)
    window.addEventListener('oe:whats-new',     onWhatsNew)
    window.addEventListener('oe:check-updates', onUpdates)
    window.addEventListener('oe:open',       onOpen)
    window.addEventListener('oe:open-map',   onOpenMap)
    window.addEventListener('oe:import-json', onImportJson)
    window.addEventListener('oe:new-map',    onNewMap)
    window.addEventListener('oe:random-map', onRandomMap)
    window.addEventListener('oe:hotkeys',    onHotkeys)
    window.addEventListener('oe:generate-on-map', onGenerateOnMap)
    window.addEventListener('oe:open-recent-file', onOpenRecentFile)
    window.addEventListener('oe:import-h3m', onImportH3m)
    window.addEventListener('oe:ai-map-setup', onAiMapSetup)
    window.addEventListener('oe:save-as',    onSaveAs)
    return () => {
      window.removeEventListener('oe:about',         onAbout)
      window.removeEventListener('oe:whats-new',     onWhatsNew)
      window.removeEventListener('oe:check-updates', onUpdates)
      window.removeEventListener('oe:open',       onOpen)
      window.removeEventListener('oe:open-map',   onOpenMap)
      window.removeEventListener('oe:import-json', onImportJson)
      window.removeEventListener('oe:new-map',    onNewMap)
      window.removeEventListener('oe:random-map', onRandomMap)
      window.removeEventListener('oe:hotkeys',    onHotkeys)
      window.removeEventListener('oe:generate-on-map', onGenerateOnMap)
      window.removeEventListener('oe:open-recent-file', onOpenRecentFile)
      window.removeEventListener('oe:import-h3m', onImportH3m)
      window.removeEventListener('oe:ai-map-setup', onAiMapSetup)
      window.removeEventListener('oe:save-as',    onSaveAs)
    }
  }, [])

  // Base-game speaker SIDs, so built-in labels aren't flagged as missing text
  const knownGameSids = useMemo(
    () => new Set((catalog?.speakerTitles ?? []).map((t) => t.sid)),
    [catalog],
  )
  const validation = validateScenario(scenario, { mapName, dialogs, localization, knownGameSids })

  // Map placement/reachability check — deliberately NOT run on every render
  // like `validation` above (a full reachability flood-fill/BFS isn't cheap
  // on a large map, and continuously re-validating while the user is mid-edit
  // would be noisy besides) — only recomputed right before the dialog opens.
  const refreshFairness = () => {
    const context = useMapContextStore.getState().context
    setFairness(context ? computePlayerBalance(context, catalog) : null)
    setDecorationBalance(context ? computeDecorationBalance(context, catalog) : null)
    setZoneEconomy(context && catalog ? computeZoneEconomy(context, catalog) : null)
    setAreaState({ hasAreas: !!context && hasPlayerAreas(context), cities: context ? playerCities(context).length : 0 })
  }
  // The Fairness numbers are computed when their tab is shown, not on every open (see refreshFairness).
  const selectCheckTab = (tab: CheckTab) => {
    if (tab === 'fairness') refreshFairness()
    setCheckTab(tab)
  }

  // Paints a Player Area around each player city, the way the random map generator lays out its player zones (one undo step).
  const handlePaintPlayerAreas = () => {
    if (!applyAutoPlayerAreas()) return
    refreshFairness()
  }

  // Worked out while the Fairness tab is showing, so the button can say up front that there is nothing to do instead of opening an empty dialog.
  const nothingToRebalance = useMemo(
    () => checkOpen && checkTab === 'fairness' && mapContext && fairness ? planRebalance(mapContext, catalog, fairness).length === 0 : false,
    [checkOpen, checkTab, mapContext, catalog, fairness],
  )

  const handleOpenRebalance = () => {
    const context = useMapContextStore.getState().context
    setRebalancePlan(context ? planRebalance(context, catalog, fairness) : [])
    setRebalanceOpen(true)
  }

  // The ticked suggestions together, as one undo step.
  const handleRebalance = (chosen: RebalanceSuggestion[]) => {
    try {
      useMapDocumentStore.getState().applyEditsAsOne((apply) => {
        for (const suggestion of chosen) for (const edit of suggestion.edits) apply(edit)
      })
    } catch (e) {
      logError(`Failed to rebalance: ${e instanceof Error ? e.message : String(e)}`)
      return
    }
    setRebalanceOpen(false)
    refreshFairness()
  }

  const winMissing = () => {
    const container = useMapDocumentStore.getState().container
    return !!container && !mapHasWinCondition(container.chunks[0], container.chunks[1], useScenarioStore.getState().scenario)
  }

  const recheckPlacement = () => {
    const context = useMapContextStore.getState().context
    setMapPlacementCheck(
      context
        ? {
            issues: findMapValidationIssues(context, catalog),
            unreachable: findUnreachablePlacements(context, catalog),
            isolated: findIsolatedPlayerStarts(context, catalog),
            setup: findPlayerSetupProblems(context, winMissing()),
          }
        : null,
    )
    setGuardRewards(context && catalog ? findGuardRewardMismatches(context, catalog) : [])
  }

  // Any of these dialogs opening ends the Map Grid's active tool (and so its toaster); see the listener in MapGridDialog.
  const anyDialogOpen = settingsOpen || checkOpen || generateOnMapOpen || rebalanceOpen || publishOpen || aboutOpen || whatsNewOpen || newMapOpen || mapFromImageOpen || importH3mOpen || catalogDialogOpen || importFeedbackOpen || thumbnailDialogOpen || zipErrorOpen
  useEffect(() => {
    if (anyDialogOpen) window.dispatchEvent(new Event('oe:close-tools'))
  }, [anyDialogOpen])

  const handleOpenValidate = () => {
    setBulkDelete(null)
    recheckPlacement()
    setCheckTab('problems')
    setCheckOpen(true)
  }

  // After a Save that found map problems, open the Check map window on Problems (it replaces the old post-save dialog).
  const saveIssues = useMapDocumentStore((s) => s.mapValidationIssues)
  const [openedBySave, setOpenedBySave] = useState(false)
  useEffect(() => {
    if (!saveIssues) return
    useMapDocumentStore.getState().clearMapValidationIssues()
    setOpenedBySave(true)
    handleOpenValidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveIssues])

  // A save of a map with no way to win opens the same window, once per loaded map.
  const winNotice = useMapDocumentStore((s) => s.winConditionNotice)
  useEffect(() => {
    if (!winNotice) return
    useMapDocumentStore.getState().clearWinConditionNotice()
    setOpenedBySave(true)
    handleOpenValidate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winNotice])

  /** Deletes objects/squads named by a Validate entry (undoable edits) and lists the problems again. */
  const deleteFromValidate = (targets: { entityType: 0 | 2; id: number }[]) => {
    for (const { entityType, id } of targets) useMapDocumentStore.getState().applyEdit({ kind: 'deleteObject', entityType, entityId: id })
    recheckPlacement()
  }
  const scaleGuard = (mismatch: GuardRewardMismatch) => {
    const edit = scaleGuardEdit(mismatch, catalog)
    if (!edit) return
    useMapDocumentStore.getState().applyEdit({ kind: 'setRandomSquadValue', ...edit })
    recheckPlacement()
  }
  /** "Scale guard" for every row that has one, as one undo step. A guard shared by two rows is scaled once, for the first. */
  const scaleAllGuards = () => {
    const edits = new Map<number, NonNullable<ReturnType<typeof scaleGuardEdit>>>()
    for (const m of guardRewards) {
      const edit = scaleGuardEdit(m, catalog)
      if (edit && !edits.has(edit.entityId)) edits.set(edit.entityId, edit)
    }
    if (edits.size === 0) return
    useMapDocumentStore.getState().applyEditsAsOne((apply) => {
      for (const edit of edits.values()) apply({ kind: 'setRandomSquadValue', ...edit })
    })
    recheckPlacement()
  }
  /** What blocks each flagged entrance (type-0 objects), worked out once per list: it walks every object's footprint. */
  const entranceBlockerMap = useMemo(() => {
    const map = new Map<number, { entityType: 0; id: number }[]>()
    const context = useMapContextStore.getState().context
    if (!context || !mapPlacementCheck) return map
    for (const issue of mapPlacementCheck.issues) {
      if (issue.kind === 'blockedEntrance') map.set(issue.id, findEntranceBlockers(context, catalog, issue.id).map((o) => ({ entityType: 0 as const, id: o.id })))
    }
    return map
  }, [mapPlacementCheck, catalog])
  const entranceBlockers = (id: number): { entityType: 0; id: number }[] => entranceBlockerMap.get(id) ?? []
  /** Everything the Validate list names, and everything it names as standing in the way, each object once. */
  const bulkTargets = useMemo(() => {
    const objects = new Map<string, { entityType: 0 | 2; id: number; sid: string }>()
    const blockers = new Map<string, { entityType: 0 | 2; id: number; sid: string }>()
    if (mapPlacementCheck) {
      for (const issue of mapPlacementCheck.issues) objects.set(`0:${issue.id}`, { entityType: 0, id: issue.id, sid: issue.sid })
      for (const issue of mapPlacementCheck.unreachable) {
        objects.set(`${issue.entityType}:${issue.id}`, { entityType: issue.entityType, id: issue.id, sid: issue.sid })
        for (const b of issue.blockedBy) blockers.set(`0:${b.id}`, { entityType: 0, id: b.id, sid: b.sid })
      }
      for (const issue of mapPlacementCheck.isolated) objects.set(`0:${issue.id}`, { entityType: 0, id: issue.id, sid: issue.sid })
      for (const [flaggedId, list] of entranceBlockerMap) {
        for (const b of list) if (b.id !== flaggedId) blockers.set(`0:${b.id}`, { ...b, sid: '' })
      }
    }
    return { objects: [...objects.values()], blockers: [...blockers.values()] }
  }, [mapPlacementCheck, entranceBlockerMap])
  const runBulkDelete = () => {
    if (bulkDelete) deleteFromValidate(bulkDelete === 'blockers' ? bulkTargets.blockers : bulkTargets.objects)
    setBulkDelete(null)
  }

  const handleAutoFixPlacement = () => {
    setPlacementAutoFixing(true)
    try {
      const result = useMapDocumentStore.getState().autoFixMapPlacementIssues()
      const context = useMapContextStore.getState().context
      setMapPlacementCheck({
        issues: result.remainingIssues,
        unreachable: result.remainingUnreachable,
        isolated: context ? findIsolatedPlayerStarts(context, catalog) : [],
        setup: context ? findPlayerSetupProblems(context, winMissing()) : [],
      })
      const remaining = result.remainingIssues.length + result.remainingUnreachable.length
      logInfo(`Auto-fixed ${result.fixedCount} map placement issue(s)${remaining > 0 ? ` — ${remaining} still unresolved` : ''}.`)
    } catch (e) {
      logError(`Map placement auto-fix failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPlacementAutoFixing(false)
    }
  }

  // In the map view the validate button sits next to Generate on map; in the quest view it stays among the shared tools.
  const validateButton = (
    <ToolButton
      icon={
        <span className="relative">
          <MapsSearch className="h-3.5 w-3.5" />
          {/* Sits on the icon's corner, so it adds no width. */}
          {(validation.errors.length > 0 || validation.warnings.length > 0) && (
            <Badge
              variant={validation.errors.length > 0 ? 'destructive' : 'secondary'}
              className="absolute -right-3 -top-2 h-4 min-w-4 justify-center px-1 text-[10px] leading-none"
            >
              {validation.errors.length > 0 ? validation.errors.length : validation.warnings.length}
            </Badge>
          )}
        </span>
      }
      label={t('layout.toolbar.checkMap')}
      title={t('layout.toolbar.validateScenario')}
      data-tour="validate"
      onClick={handleOpenValidate}
    />
  )

  return (
    <>
      <header className="flex h-11 items-center gap-1 border-b border-border bg-card px-2 shadow-[0_4px_6px_rgba(0,0,0,0.3)]">
        {/* View switch: the Map Grid (and the random map view) versus the quests editor. Each view has its own tools below. */}
        <div className="flex items-center gap-1" role="group" aria-label={t('layout.toolbar.views')}>
          <button
            type="button"
            disabled={pickPending}
            aria-pressed={mapView}
            onClick={() => onMapGridOpen?.()}
            title={viewMapCombo ? comboLabel(viewMapCombo) : undefined}
            className={cn(VIEW_TAB, mapView ? VIEW_TAB_ON : VIEW_TAB_OFF)}
          >
            <LayoutGrid className="h-4 w-4" />
            {t('layout.toolbar.viewMap')}
          </button>
          <button
            type="button"
            disabled={pickPending}
            aria-pressed={!mapView}
            onClick={goToQuests}
            title={viewQuestsCombo ? comboLabel(viewQuestsCombo) : undefined}
            className={cn(VIEW_TAB, !mapView ? VIEW_TAB_ON : VIEW_TAB_OFF)}
          >
            <ListChecks className="h-4 w-4" />
            {t('layout.toolbar.viewQuests')}
          </button>
        </div>

        <div className="mx-1.5 h-5 w-px bg-border" />

        {/* Tools of the active view */}
        <div className="flex items-center gap-0.5">
          {mapView ? (
            <>
          {/* One New map button: the click starts a blank map; the chevron lists the other ways to start one. */}
          {isTauri() && (
            <div className="flex items-center">
              <ToolButton
                icon={<FilePlus className="h-3.5 w-3.5" />}
                label={t('layout.toolbar.newMap')}
                title={t('layout.toolbar.createANewBlankMap')}
                data-tour="new-map"
                onClick={handleNewMapClick}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    data-tour="new-map-more"
                    aria-label={t('layout.toolbar.otherWaysToStart')}
                    title={t('layout.toolbar.otherWaysToStart')}
                    className="flex h-7 w-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem className="py-2 text-xs font-medium [&_svg]:h-[15px] [&_svg]:w-[15px]" onClick={() => setTimeout(handleGenerateMapClick, 0)}>
                    <Dices className="mr-2 h-[15px] w-[15px]" />
                    {t('common.generateRandomMapDialog.generateRandomMap')}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="py-2 text-xs font-medium [&_svg]:h-[15px] [&_svg]:w-[15px]" onClick={() => setTimeout(handleMapFromImageClick, 0)}>
                    <AiMagic className="mr-2 h-[15px] w-[15px]" />
                    {t('layout.toolbar.menu.mapFromImage')}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="py-2 text-xs font-medium [&_svg]:h-[15px] [&_svg]:w-[15px]" onClick={() => setTimeout(handleImportH3mClick, 0)}>
                    <Import className="mr-2 h-[15px] w-[15px]" />
                    {t('layout.toolbar.menu.importH3Map')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          {!isTauri() && (
            <ToolButton
              icon={<Upload className="h-3.5 w-3.5" />}
              label={t('layout.toolbar.importMap')}
              title={t('layout.toolbar.importMapFile')}
              onClick={handleOpenMap}
            />
          )}
          {!isTauri() && (
            <ToolButton
              icon={<Dices className="h-3.5 w-3.5" />}
              label={t('common.generateRandomMapDialog.generateRandomMap')}
              data-tour="random-map"
              onClick={handleGenerateMapClick}
            />
          )}
          {hasMap && !startScreenOpen && (
            <ToolButton
              icon={<Wand2 className="h-3.5 w-3.5" />}
              label={t('layout.toolbar.generateOnMap')}
              title={t('layout.toolbar.generateOnMapTitle')}
              onClick={() => setGenerateOnMapOpen(true)}
            />
          )}
          {!startScreenOpen && validateButton}
          </>
          ) : (
            <>
          {!isTauri() && (
            <ToolButton
              icon={<FilePlus className="h-3.5 w-3.5" />}
              label={t('layout.toolbar.new')}
              title={t('layout.toolbar.newScenarioCtrlN')}
              onClick={onNew}
            />
          )}
          <ToolButton
            icon={<Layers className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.addFromTemplate')}
            title={t('layout.toolbar.addFromTemplateTitle')}
            onClick={() => setTemplateGalleryOpen(true)}
          />
          {!isTauri() && (
            <ToolButton
              icon={<Upload className="h-3.5 w-3.5" />}
              label={t('common.themeEditorDialog.import')}
              title={t('layout.toolbar.importJSONFile')}
              onClick={handleImport}
            />
          )}
          {isTauri() && (
            <ToolButton
              icon={
                <span className="relative">
                  <UploadCloud className={`h-3.5 w-3.5 ${publishNeeded ? 'text-amber-500' : ''}`} />
                  {publishNeeded && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                    </span>
                  )}
                </span>
              }
              label={t('layout.toolbar.publish')}
              title={publishNeeded ? t('layout.toolbar.publishMapYouHaveChanges') : t('common.publishDialog.publishMap')}
              onClick={() => setPublishOpen(true)}
            />
          )}
          <ToolButton
            icon={<Workflow className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.questOverview')}
            title={t('layout.toolbar.questOverviewTitle')}
            onClick={onQuestOverviewOpen}
          />
          </>
          )}
        </div>

        <div className="mx-1.5 h-5 w-px bg-border" />

        {/* Tools that work in both views */}
        <div className="flex items-center gap-0.5">
          <ToolButton
            icon={<Undo2 className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.undoCtrlZ')}
            onClick={handleUndo}
            disabled={!canUndo}
          />
          <ToolButton
            icon={<Redo2 className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.redoCtrlShiftZ')}
            onClick={handleRedo}
            disabled={!canRedo}
          />
          {!mapView && validateButton}
          {!isTauri() && (
            <ToolButton
              icon={<Save className="h-3.5 w-3.5" />}
              label={t('layout.toolbar.saveAs')}
              title={t('layout.toolbar.saveAsTitle')}
              onClick={handleExport}
            />
          )}
          <ToolButton
            icon={<BookOpen className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.guides')}
            onClick={onGuidesOpen}
          />
          <ToolButton
            icon={<Database className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.gameDatabase')}
            onClick={onGameDatabaseOpen}
          />
          <ToolButton
            icon={<Search className="h-3.5 w-3.5" />}
            label={t('layout.toolbar.searchCtrlK')}
            onClick={onSearchOpen}
          />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ToolButton
                icon={<MoreHorizontal className="h-3.5 w-3.5" />}
                label={t('layout.toolbar.menu.more')}
                title={t('layout.toolbar.localizationExportZIPGameData')}
              />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuItem onClick={() => setTimeout(() => window.dispatchEvent(new Event('oe:welcome')), 0)}>
                <GraduationCap className="h-4 w-4 mr-2" />
                {t('layout.toolbar.menu.tutorials')}
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => setTimeout(() => setLocalizationDialogOpen(true), 0)}>
                <Languages className="h-4 w-4 mr-2" />
                {t('layout.toolbar.menu.localization')}
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={handleExportZip}>
                <Package className="h-4 w-4 mr-2" />
                {t('layout.toolbar.menu.exportZip')}
              </DropdownMenuItem>

              {/* Desktop only test feature (issue #120) — needs a .map file loaded */}
              {isTauri() && mapFilePath && (
                <DropdownMenuItem onClick={handleResaveMap} disabled={mapResaving}>
                  {mapResaving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  {t('layout.toolbar.menu.resaveMap')}
                </DropdownMenuItem>
              )}

              {isTauri() && (
                <DropdownMenuItem onClick={handleCheckForUpdates} disabled={updateChecking}>
                  {updateChecking ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  {t('layout.toolbar.menu.checkForUpdates')}
                </DropdownMenuItem>
              )}

              {/* The desktop build has this in the native File menu; the web build has no such menu. */}
              {!isTauri() && hasMap && (
                <DropdownMenuItem onClick={() => setTimeout(() => window.dispatchEvent(new Event('oe:clear-map')), 0)}>
                  <Eraser className="h-4 w-4 mr-2" />
                  {t('layout.toolbar.menu.clearMap')}
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => setTimeout(() => setCatalogDialogOpen(true), 0)}>
                {catalogLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : catalogError ? (
                  <AlertTriangle className="h-4 w-4 mr-2 text-yellow-500" />
                ) : catalog ? (
                  <CheckCircle className="h-4 w-4 mr-2 text-green-500" />
                ) : (
                  <Database className="h-4 w-4 mr-2 text-muted-foreground" />
                )}
                {t('layout.toolbar.menu.gameData')}
              </DropdownMenuItem>

              {isTauri() && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setTimeout(() => setArtworkOpen(true), 0)}>
                    <ImageIcon className="h-4 w-4 mr-2" />
                    {t('layout.toolbar.menu.gameArtwork')}
                    {/* Stays visible after the banner is dismissed, so the cue remains
                        findable without nagging. */}
                    {pendingIcons > 0 && (
                      <Badge variant="secondary" className="ml-auto h-4 px-1 text-[10px] text-amber-600">
                        {pendingIcons}
                      </Badge>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setTimeout(handleImportH3mClick, 0)}>
                    <FileInput className="h-4 w-4 mr-2" />
                    {t('layout.toolbar.menu.importH3Map')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setTimeout(handleImport, 0)}>
                    <FileInput className="h-4 w-4 mr-2" />
                    {t('layout.toolbar.menu.importScript')}
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuItem onClick={() => setTimeout(() => useViewBridgeStore.getState().openH3Mapping(), 0)}>
                <LayoutGrid className="h-4 w-4 mr-2" />
                {t('layout.toolbar.menu.h3ObjectMapping')}
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onClick={() => setTimeout(() => setAboutOpen(true), 0)}>
                <Info className="h-4 w-4 mr-2" />
                {t('common.aboutDialog.about')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Hidden file input for web Core.zip selection */}
          <input
            type="file"
            accept=".zip"
            className="hidden"
            ref={catalogFileInputRef}
            onChange={handleCatalogFileSelect}
          />
        </div>

        {/* Current file name + dirty indicator — covers both the scenario
            JSON (isDirty) and any unsaved Map Grid edit (mapIsDirty, issue
            #195 follow-up: Save is unified, so the indicator is too). */}
        {(currentFileName || isDirty || mapIsDirty) && (
          <span className="text-xs text-muted-foreground ml-1 truncate max-w-48">
            {(isDirty || mapIsDirty) && <span className="mr-1 text-primary">●</span>}
            {currentFileName ?? t('layout.toolbar.unsaved')}
          </span>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Panel toggles (the quests view's three columns) and the theme controls */}
        <div className="flex items-center gap-0.5">
          {!mapView && (
            <>
              <ToolButton icon={<PanelLeft className="h-3.5 w-3.5" />} label={t('layout.toolbar.toggleSidebar')} active={panels.sidebar} onClick={() => togglePanel('sidebar')} />
              <ToolButton icon={<PenLine className="h-3.5 w-3.5" />} label={t('layout.toolbar.toggleEditor')} active={panels.editor} onClick={() => togglePanel('editor')} />
              <ToolButton icon={<Braces className="h-3.5 w-3.5" />} label={t('layout.toolbar.toggleJSONPreview')} active={panels.preview} onClick={() => togglePanel('preview')} />
            </>
          )}
          {!skinLocked && (
            <ToolButton
              icon={theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              label={theme === 'dark' ? t('layout.toolbar.switchToLightTheme') : t('layout.toolbar.switchToDarkTheme')}
              onClick={toggleTheme}
            />
          )}
          <ToolButton icon={<Settings className="h-3.5 w-3.5" />} label={t('layout.toolbar.settings')} onClick={() => { setSettingsTab('appearance'); setSettingsOpen(true) }} />
        </div>
      </header>

      <GenerateOnMapDialog open={generateOnMapOpen} onOpenChange={setGenerateOnMapOpen} />

      {/* Add from template: one place for the three kinds of ready-made content; each opens its own dialog. */}
      <Dialog open={templateGalleryOpen} onOpenChange={setTemplateGalleryOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('layout.toolbar.addFromTemplate')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {([
              [Wand2, t('tree.scriptTemplateDialog.scriptTemplates'), t('layout.toolbar.generateScriptingForClassicHoMM3'), onScriptTemplatesOpen],
              [ScrollText, t('layout.toolbar.story'), t('layout.toolbar.addAReadyMadeOr'), onStoryBuilderOpen],
              [Layers, t('layout.toolbar.template'), t('layout.toolbar.newFromTemplate'), onTemplateOpen],
            ] as [typeof Layers, string, string, (() => void) | undefined][]).map(([Icon, label, description, open]) => (
              <button
                key={label}
                type="button"
                className="flex w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-accent/50"
                onClick={() => { setTemplateGalleryOpen(false); setTimeout(() => open?.(), 0) }}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{description}</span>
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Check map: the old Validate, Fairness and Statistics windows as three tabs of one. */}
      <Dialog open={checkOpen} onOpenChange={(o) => { setCheckOpen(o); if (!o) setOpenedBySave(false) }}>
        <DraggableDialogContent className="p-0 gap-0 overflow-hidden" defaultWidth={720} defaultHeight={640} minWidth={460} minHeight={360} storageKey="check-map" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DraggableDialogDragHandle className="shrink-0 px-6 pt-4 pr-10">
            <DialogTitle className="text-2xl">{t('layout.toolbar.checkMap')}</DialogTitle>
          </DraggableDialogDragHandle>
          <div role="tablist" className="flex shrink-0 items-center gap-1 border-b border-border px-6 pt-2" data-nodrag>
            {([['problems', t('layout.toolbar.validate'), ShieldCheck], ...(hasMap ? [['fairness', t('layout.toolbar.fairness'), BalanceScale]] : []), ['stats', t('layout.toolbar.statistics'), BarChart2]] as [CheckTab, string, AppIcon][]).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={checkTab === id}
                onClick={() => selectCheckTab(id)}
                className={`flex items-center gap-2 px-4 py-2 text-sm border-b-2 -mb-px whitespace-nowrap transition-colors ${checkTab === id ? 'border-primary text-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-accent/40'}`}
              >
                <Icon className="h-[18px] w-[18px]" />
                {label}
              </button>
            ))}
            {checkTab === 'stats' && onStatsUndock && (
              <div className="group ml-auto pb-1"><UndockButton panelId="stats" onUndock={() => { setCheckOpen(false); onStatsUndock() }} disabled={statsUndocked} /></div>
            )}
          </div>
          {checkTab === 'problems' && openedBySave && (
            <Alert variant="destructive" className="mx-6 mt-3 w-auto shrink-0">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="ml-2">
                <span className="font-medium">{t('common.mapValidationErrorDialog.mapSavedWithIssues')}</span> {t('common.mapValidationErrorDialog.intro')}
              </AlertDescription>
            </Alert>
          )}
          {checkTab === 'problems' && (
            <div className="space-y-3 flex-1 min-h-0 overflow-y-auto px-6 py-4">
              <button
                type="button"
                className="flex items-center gap-1 text-xs font-medium text-muted-foreground w-full"
                onClick={() => setScenarioSectionOpen((v) => !v)}
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${scenarioSectionOpen ? '' : '-rotate-90'}`} />
                {t('layout.toolbar.scenario')}
              </button>
              {scenarioSectionOpen && (
                  <>
                  {validation.errors.length === 0 && validation.warnings.length === 0 && (
                    <div className="flex items-center gap-2 text-sm text-green-600">
                      <CheckCircle className="h-4 w-4" />
                      {t('layout.toolbar.noIssuesFound')}
                    </div>
                  )}
                  {validation.errors.map((e, i) => (
                    <Alert key={i} variant="destructive">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription className="ml-2">
                        <span className="font-medium text-xs opacity-70">{e.path}</span>
                        <br />
                        {e.message}
                      </AlertDescription>
                    </Alert>
                  ))}
                  {validation.warnings.map((w, i) => (
                    <Alert key={i} className="border-yellow-600/50 bg-yellow-50 dark:bg-yellow-950/30">
                      <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-500" />
                      <AlertDescription className="ml-2">
                        <span className="font-medium text-xs opacity-70">{w.path}</span>
                        <br />
                        {w.message}
                      </AlertDescription>
                    </Alert>
                  ))}
                </>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <button
                  type="button"
                  className="flex items-center gap-1 text-xs font-medium text-muted-foreground w-full"
                  onClick={() => setPlacementSectionOpen((v) => !v)}
                >
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${placementSectionOpen ? '' : '-rotate-90'}`} />
                  {t('layout.toolbar.mapPlacementReachability')}
                </button>
                {mapPlacementCheck && (mapPlacementCheck.issues.length > 0 || mapPlacementCheck.unreachable.length > 0) && (
                  <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={handleAutoFixPlacement} disabled={placementAutoFixing}>
                    {placementAutoFixing ? t('layout.toolbar.fixing') : t('common.mapValidationErrorDialog.autoFix')}
                  </Button>
                )}
              </div>
              {bulkTargets.objects.length > 0 && (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {bulkDelete === null ? (
                    <>
                      {bulkTargets.blockers.length > 0 && (
                        <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setBulkDelete('blockers')}>
                          <Trash2 className="mr-1 h-3 w-3" />{t('layout.toolbar.deleteAllBlockers', { count: bulkTargets.blockers.length })}
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setBulkDelete('objects')}>
                        <Trash2 className="mr-1 h-3 w-3" />{t('layout.toolbar.deleteAllObjects', { count: bulkTargets.objects.length })}
                      </Button>
                    </>
                  ) : (
                    <div className="flex w-full flex-wrap items-center justify-end gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1">
                      <span className="flex-1 text-xs">
                        {t('layout.toolbar.confirmDeleteObjects', { count: (bulkDelete === 'blockers' ? bulkTargets.blockers : bulkTargets.objects).length })}
                        {bulkDelete === 'objects' && bulkTargets.objects.some((o) => PLAYER_START_SIDS.has(o.sid)) && (
                          <> {t('layout.toolbar.confirmDeleteStarts', { count: bulkTargets.objects.filter((o) => PLAYER_START_SIDS.has(o.sid)).length })}</>
                        )}
                      </span>
                      <Button size="sm" variant="destructive" className="h-6 px-2 text-xs" onClick={runBulkDelete}>{t('layout.toolbar.confirmDelete')}</Button>
                      <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setBulkDelete(null)}>{t('layout.toolbar.cancelDelete')}</Button>
                    </div>
                  )}
                </div>
              )}
              {placementSectionOpen && (
                <>
              {!mapPlacementCheck && (
                <p className="text-xs text-muted-foreground">{t('layout.toolbar.openAMapFileTo')}</p>
              )}
              {mapPlacementCheck
                && mapPlacementCheck.issues.length === 0
                && mapPlacementCheck.unreachable.length === 0
                && mapPlacementCheck.isolated.length === 0
                && mapPlacementCheck.setup.length === 0 && (
                <div className="flex items-center gap-2 text-sm text-green-600">
                  <CheckCircle className="h-4 w-4" />
                  {t('layout.toolbar.noMapPlacementIssuesFound')}
                </div>
              )}
              {mapPlacementCheck?.setup.map((problem, i) => (
                <Alert
                  key={`setup-${i}`}
                  variant={problem.kind === 'noWinCondition' ? 'default' : 'destructive'}
                  className={problem.kind === 'startWithoutSlot' ? 'cursor-pointer hover:opacity-80' : problem.kind === 'noWinCondition' ? 'border-amber-500/60' : undefined}
                  onClick={problem.kind === 'startWithoutSlot' ? () => focusOnTile(problem.x, problem.z, problem.node) : undefined}
                >
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="ml-2">{describePlayerSetupProblem(problem)}</AlertDescription>
                </Alert>
              ))}
              {mapPlacementCheck?.issues.map((issue, i) => (
                <Alert key={`bounds-entrance-${i}`} variant="destructive" className="cursor-pointer hover:bg-destructive/10" title={t('common.mapValidationErrorDialog.showOnMap')} onClick={() => focusOnTile(issue.x, issue.z, issue.node)}>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="ml-2 flex items-start gap-2">
                    <span className="flex-1">{describeMapValidationIssue(issue)}</span>
                    <IssueDeleteButtons
                      onDelete={() => deleteFromValidate([{ entityType: 0, id: issue.id }])}
                      onDeleteBlockers={issue.kind === 'blockedEntrance' ? () => deleteFromValidate(entranceBlockers(issue.id)) : undefined}
                      blockerCount={issue.kind === 'blockedEntrance' ? entranceBlockers(issue.id).length : 0}
                    />
                  </AlertDescription>
                </Alert>
              ))}
              {mapPlacementCheck?.unreachable.map((issue, i) => (
                <Alert key={`unreachable-${i}`}
                       className="border-yellow-600/50 bg-yellow-50 dark:bg-yellow-950/30 cursor-pointer hover:bg-yellow-100 dark:hover:bg-yellow-900/40"
                       onClick={() => focusOnTile(issue.x, issue.z, issue.node)}
                >
                  <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-500" />
                  <AlertDescription className="ml-2 flex items-start gap-2">
                    <span className="flex-1">{describeUnreachablePlacement(issue)}</span>
                    <IssueDeleteButtons
                      onDelete={() => deleteFromValidate([{ entityType: issue.entityType, id: issue.id }])}
                      onDeleteBlockers={() => deleteFromValidate(issue.blockedBy.map((b) => ({ entityType: 0 as const, id: b.id })))}
                      blockerCount={issue.blockedBy.length}
                    />
                  </AlertDescription>
                </Alert>
              ))}
                {mapPlacementCheck && mapPlacementCheck.isolated.length > 0 && (
                    <>
                        <p className="text-xs text-muted-foreground">{t('layout.toolbar.notAutoFixableReconnectingIsolated')}</p>
                        {mapPlacementCheck.isolated.map((issue, i) => (
                            <Alert
                                key={`isolated-${i}`}
                                variant="destructive"
                                className="cursor-pointer hover:opacity-80"
                                onClick={() => focusOnTile(issue.x, issue.z, issue.node)}
                            >
                                <AlertTriangle className="h-4 w-4" />
                                <AlertDescription className="ml-2 flex items-start gap-2">
                                  <span className="flex-1">{describeIsolatedPlayerStart(issue)}</span>
                                  <IssueDeleteButtons onDelete={() => deleteFromValidate([{ entityType: 0, id: issue.id }])} />
                                </AlertDescription>
                            </Alert>
                        ))}
                    </>
                )}
              </>
              )}
              {guardRewards.length > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs font-medium text-muted-foreground">
                    <span>{t('layout.toolbar.guardRewardSection')}</span>
                    {guardRewards.some((m) => scaleGuardEdit(m, catalog) !== null) && (
                      <Button size="sm" variant="outline" className="h-6 px-2 text-xs" title={t('common.mapValidationErrorDialog.scaleAllGuardsTitle')} onClick={scaleAllGuards}>
                        {t('common.mapValidationErrorDialog.scaleAllGuards')}
                      </Button>
                    )}
                  </div>
                  {guardRewards.map((m, i) => (
                    <Alert key={`guard-reward-${i}`}
                           className="border-yellow-600/50 bg-yellow-50 dark:bg-yellow-950/30 cursor-pointer hover:bg-yellow-100 dark:hover:bg-yellow-900/40"
                           onClick={() => focusOnTile(m.object.x, m.object.z, m.object.node)}
                    >
                      <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-500" />
                      <AlertDescription className="ml-2 flex items-start gap-2">
                        <span className="flex-1">{describeGuardRewardMismatch(m)}</span>
                        <span className="flex shrink-0 items-start gap-1">
                          {scaleGuardEdit(m, catalog) !== null && (
                            <button type="button" className="rounded px-1 text-xs underline-offset-2 hover:underline" title={t('common.mapValidationErrorDialog.scaleGuardTitle')}
                                    onClick={(e) => { e.stopPropagation(); scaleGuard(m) }}>
                              {t('common.mapValidationErrorDialog.scaleGuard')}
                            </button>
                          )}
                          <button type="button" className="rounded p-0.5 hover:bg-destructive/20" title={t('common.mapValidationErrorDialog.deleteObject')}
                                  onClick={(e) => { e.stopPropagation(); deleteFromValidate([{ entityType: 0, id: m.object.id }]) }}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </AlertDescription>
                    </Alert>
                  ))}
                </>
              )}
            </div>
          )}
          {checkTab === 'fairness' && hasMap && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
              {!areaState.hasAreas && areaState.cities >= 2 && (
                <div className="space-y-2 rounded border border-border p-3">
                  <p className="text-xs text-muted-foreground">{t('layout.toolbar.paintPlayerAreasHint')}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={handlePaintPlayerAreas}>{t('layout.toolbar.paintPlayerAreas')}</Button>
                    {mapGridOpen && (
                      <Button size="sm" variant="outline" onClick={() => { setCheckOpen(false); window.dispatchEvent(new Event('oe:open-player-areas-tool')) }}>
                        {t('layout.toolbar.openPlayerAreasTool')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
              <PlayerBalancePanel balance={fairness} />
              {fairness && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="outline" disabled={nothingToRebalance} onClick={handleOpenRebalance}>{t('layout.toolbar.rebalance')}</Button>
                  {nothingToRebalance && <p className="text-xs text-muted-foreground">{t('layout.toolbar.rebalanceNothing')}</p>}
                </div>
              )}
              <ZoneEconomySection economy={zoneEconomy} />
              <DecorationBalanceSection decoration={decorationBalance} />
              <p className="text-xs text-muted-foreground">
                {t('layout.toolbar.theSameScoreTheRandom')}
              </p>
            </div>
          )}
          {checkTab === 'stats' && (mapGridOpen && mapContext
            ? <MapStatsContent context={mapContext} catalog={catalog} />
            : <StatsContent scenario={scenario} onNavigate={(type, path) => setSelection(type, path)} onCloseRequested={() => setCheckOpen(false)} />)}
        </DraggableDialogContent>
      </Dialog>

      <RebalanceDialog open={rebalanceOpen} onOpenChange={setRebalanceOpen} suggestions={rebalancePlan} onRebalance={handleRebalance} />

      {/* Import feedback dialog */}
      <Dialog open={importFeedbackOpen} onOpenChange={setImportFeedbackOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('layout.toolbar.importIssues')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-80 overflow-y-auto text-sm">
            {importErrors.map((e, i) => (
              <Alert key={i} variant="destructive">
                <AlertDescription>{e}</AlertDescription>
              </Alert>
            ))}
            {importWarnings.map((w, i) => (
              <Alert key={i} className="border-yellow-600/50 bg-yellow-50 dark:bg-yellow-950/30">
                <AlertDescription>{w}</AlertDescription>
              </Alert>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Export ZIP error dialog */}
      <Dialog open={zipErrorOpen} onOpenChange={setZipErrorOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('layout.toolbar.exportZIPFailed')}</DialogTitle>
          </DialogHeader>
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription className="ml-2">{zipError}</AlertDescription>
          </Alert>
        </DialogContent>
      </Dialog>

      {/* Re-save map result dialog (issue #120 test feature) */}
      <Dialog open={mapResaveResult !== null} onOpenChange={(o) => { if (!o) setMapResaveResult(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{mapResaveResult?.ok ? t('layout.toolbar.mapReSaved') : t('layout.toolbar.reSaveFailed')}</DialogTitle>
          </DialogHeader>
          <Alert variant={mapResaveResult?.ok ? undefined : 'destructive'} className={mapResaveResult?.ok ? 'border-green-600/50 bg-green-50 dark:bg-green-950/30' : undefined}>
            {mapResaveResult?.ok ? (
              <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-500" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            <AlertDescription className="ml-2 whitespace-pre-line">{mapResaveResult?.message}</AlertDescription>
          </Alert>
        </DialogContent>
      </Dialog>

      {/* Game Data dialog */}
      <Dialog open={catalogDialogOpen} onOpenChange={setCatalogDialogOpen}>
        <DialogContent className="max-w-sm" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{t('layout.toolbar.gameDataCatalog')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {/* Status */}
            {catalogLoading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('layout.toolbar.buildingCatalogFromCoreZip')}
              </div>
            )}
            {catalogError && !catalogLoading && (
              <Alert variant="destructive" className="py-2">
                <AlertDescription className="text-xs">{catalogError}</AlertDescription>
              </Alert>
            )}
            {catalog && !catalogLoading && (
              <div className="text-xs space-y-1 text-muted-foreground">
                <p className="text-foreground font-medium">{t('layout.toolbar.loaded')}</p>
                <p>{t('layout.toolbar.source', { sourceHint: catalog.sourceHint })}</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mt-1">
                  <span>{t('layout.toolbar.heroes', { length: catalog.heroes.length })}</span>
                  <span>{t('layout.toolbar.creatures', { length: catalog.creatures.length })}</span>
                  <span>{t('layout.toolbar.artifacts', { length: catalog.artifacts.length })}</span>
                  <span>{t('layout.toolbar.spells', { length: catalog.spells.length })}</span>
                  <span>{t('layout.toolbar.skills', { length: catalog.skills.length })}</span>
                  <span>{t('layout.toolbar.buffs', { length: catalog.buffs.length })}</span>
                  <span>{t('layout.toolbar.mapObjects', { length: catalog.mapObjects.length })}</span>
                  <span>{t('layout.toolbar.dialogs', { length: catalog.dialogs.length })}</span>
                </div>
              </div>
            )}
            {!catalog && !catalogLoading && !catalogError && (
              <p className="text-xs text-muted-foreground">
                {t('layout.toolbar.gameDataNotLoadedDropdowns')}
              </p>
            )}

            {/* Actions */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => { loadCatalog(); setCatalogDialogOpen(false) }} disabled={catalogLoading}>
                {catalog ? t('layout.toolbar.rebuild') : t('layout.toolbar.autoDetect')}
              </Button>
              <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={handleCatalogPickFile} disabled={catalogLoading}>
                {t('layout.toolbar.loadCoreZip')}
              </Button>
              {catalog && (
                <Button size="sm" variant="ghost" className="h-7 text-xs text-muted-foreground" onClick={() => clearCatalog()} disabled={catalogLoading}>
                  {t('shared.clear')}
                </Button>
              )}
              {onDialogBrowserOpen && catalog && (
                <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => { onDialogBrowserOpen(); setCatalogDialogOpen(false) }}>
                  <MessageSquare className="h-3 w-3" />
                  {t('layout.toolbar.browseDialogs')}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Game artwork: thumbnails, object images and the game skin in one list (Tauri only) */}
      {isTauri() && (
        <GameArtworkDialog
          open={artworkOpen}
          onOpenChange={setArtworkOpen}
          pendingIcons={pendingIcons}
          onOpenThumbnails={() => setThumbnailDialogOpen(true)}
          onOpenObjectImages={() => window.dispatchEvent(new Event('oe:render-objects-open'))}
        />
      )}

      {/* Thumbnail extract dialog (Tauri only) */}
      {isTauri() && (
        <ThumbnailExtractDialog
          open={thumbnailDialogOpen}
          onOpenChange={setThumbnailDialogOpen}
        />
      )}

      {/* Publish dialog (Tauri only) */}
      {isTauri() && (
        <PublishDialog open={publishOpen} onOpenChange={setPublishOpen} />
      )}

      {/* After Save: the dialogs, text and custom content only reach the game through Publish. */}
      {/* A modal in the middle of the page, not a corner toast: a small notice in the corner was easy to miss and the map then never worked in the game. */}
      <Dialog open={publishNudge && !publishOpen} onOpenChange={(open) => { if (!open) setPublishNudge(false) }}>
        <DialogContent className="max-w-[29.4rem] border-amber-500/60">
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <UploadCloud className="h-12 w-12 text-amber-500" />
            <DialogTitle className="whitespace-nowrap text-xl">{t('layout.toolbar.publishNudgeTitle')}</DialogTitle>
            <p className="text-sm text-muted-foreground">{t('layout.toolbar.publishNudge')}</p>
            <div className="flex gap-2">
              <Button size="lg" onClick={() => { setPublishNudge(false); setPublishOpen(true) }}>
                {t('layout.toolbar.publishNudgeAction')}
              </Button>
              <Button size="lg" variant="outline" onClick={() => setPublishNudge(false)}>
                {t('layout.toolbar.publishNudgeLater')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* About works in both builds — the version row just reads "web build" on the web. */}
      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} initialTab={settingsTab} />
      <WhatsNewDialog open={whatsNewOpen} onOpenChange={setWhatsNewOpen} />

      {isTauri() && (
        <ImportH3mDialog
          open={importH3mOpen}
          onOpenChange={setImportH3mOpen}
        />
      )}

      {isTauri() && (
        <NewMapDialog
          open={newMapOpen}
          onOpenChange={setNewMapOpen}
          onCreated={({ warnings }) => {
            // The tutorial shows the new map at 80%, so the user can see the tiles they are about to paint.
            if (useOnboardingStore.getState().activeTour === 'create') useOnboardingStore.getState().setPendingZoom(0.8)
            if (warnings.length > 0) {
              setImportWarnings(warnings)
              setImportFeedbackOpen(true)
            }
          }}
        />
      )}

      {/* Manual update check result — only for the no-update / failure cases;
          a found update is handed to AppShell's banner and dialog instead. */}
      <Dialog open={!!updateMessage} onOpenChange={(o) => !o && setUpdateMessage(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('layout.toolbar.updateDialogTitle')}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{updateMessage}</p>
        </DialogContent>
      </Dialog>
    </>
  )
}
