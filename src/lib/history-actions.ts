// ─── Undo and redo, for whichever document is being edited ─────────────────────
// The app has two histories: the scenario's (quests) and the map document's (Map Grid edits). The toolbar buttons, the menu and every
// shortcut go through here, so they all act on the map while the Map Grid is open and on the scenario otherwise.
// One key press can reach this from more than one place (the desktop menu accelerator and the page's key handlers, the global and the
// Map Grid shortcuts); a second call of the same kind within a few milliseconds is that same press and is dropped.

import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'

export type HistoryKind = 'undo' | 'redo'

const SAME_PRESS_MS = 40
let last: { kind: HistoryKind; at: number } | null = null

/** Which history the buttons and shortcuts act on right now. */
export function activeHistory(): 'map' | 'scenario' {
  return useViewBridgeStore.getState().mapGridOpen ? 'map' : 'scenario'
}

/** Runs one step. Returns false when there was nothing to do (or it was the repeat of a press just handled). */
export function runHistory(kind: HistoryKind): boolean {
  const now = performance.now()
  if (last && last.kind === kind && now - last.at < SAME_PRESS_MS) return false
  if (activeHistory() === 'map') {
    const temporal = useMapDocumentStore.temporal.getState()
    if ((kind === 'undo' ? temporal.pastStates : temporal.futureStates).length === 0) return false
    last = { kind, at: now }
    if (kind === 'undo') useMapDocumentStore.getState().undo()
    else useMapDocumentStore.getState().redo()
    return true
  }
  const temporal = useScenarioStore.temporal.getState()
  if ((kind === 'undo' ? temporal.pastStates : temporal.futureStates).length === 0) return false
  last = { kind, at: now }
  if (kind === 'undo') temporal.undo()
  else temporal.redo()
  useScenarioStore.setState({ isDirty: true })
  return true
}
