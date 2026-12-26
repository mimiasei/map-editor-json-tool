import { useCallback, useEffect, useState } from 'react'
import { isTauri } from '@/lib/native-fs'
import { heroSprites, loadUiSkin, UI_SKIN_EXTRACTED_EVENT, type HeroSprite } from '@/lib/ui-skin'

/**
 * The game's own hero-window sprites, or null on the web build and until the user has extracted them (the same
 * extraction as the Game skin). Re-reads after an extraction.
 */
export function useHeroArt(): Record<string, HeroSprite> | null {
  const [art, setArt] = useState<Record<string, HeroSprite> | null>(null)
  const refresh = useCallback(async () => {
    if (!isTauri()) return
    await loadUiSkin()
    setArt(await heroSprites())
  }, [])
  useEffect(() => {
    void refresh()
    window.addEventListener(UI_SKIN_EXTRACTED_EVENT, refresh)
    return () => window.removeEventListener(UI_SKIN_EXTRACTED_EVENT, refresh)
  }, [refresh])
  return art
}
