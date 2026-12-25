// Import and export of the prefab library as a JSON file, shared by the library popover and dialog.

import { useTranslation } from 'react-i18next'
import { usePrefabStore } from '@/store/usePrefabStore'
import { parsePrefabFile, serializePrefabs } from '@/lib/map-grid/prefab-library'
import { openFile, saveFile } from '@/lib/native-fs'
import { logError } from '@/lib/logger'

/** `say` receives the outcome message (imported n, not a prefab file). */
export function usePrefabTransfer(say: (note: string) => void) {
  const { t } = useTranslation()
  const prefabs = usePrefabStore((s) => s.prefabs)
  const addMany = usePrefabStore((s) => s.addMany)

  const exportAll = async () => {
    try {
      await saveFile(serializePrefabs(prefabs), 'tse-prefabs.json')
    } catch (e) {
      logError(`Failed to export prefabs: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const importFile = async () => {
    try {
      const file = await openFile()
      if (!file) return
      const imported = parsePrefabFile(file.content)
      if (!imported || imported.length === 0) { say(t('mapGrid.mapGridDialog.library.importFailed')); return }
      addMany(imported)
      say(t('mapGrid.mapGridDialog.library.imported', { count: imported.length }))
    } catch (e) {
      logError(`Failed to import prefabs: ${e instanceof Error ? e.message : String(e)}`)
      say(t('mapGrid.mapGridDialog.library.importFailed'))
    }
  }

  return { exportAll, importFile }
}
