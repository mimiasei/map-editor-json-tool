// A small frame-rate readout for the Map Grid's top-left corner. Counts animation frames and rewrites the text twice a second, without re-rendering React.

import { useEffect, useRef } from 'react'
import { useMapGridActive } from '@/components/map-grid/MapGridActive'

export function FpsCounter() {
  const ref = useRef<HTMLDivElement>(null)
  const active = useMapGridActive()
  useEffect(() => {
    if (!active) return
    let frame = 0
    let count = 0
    let since = performance.now()
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      count++
      if (now - since < 500) return
      if (ref.current) ref.current.textContent = String(Math.round((count * 1000) / (now - since)))
      count = 0
      since = now
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [active])
  return <div ref={ref} className="absolute left-1 top-1 z-[1100] pointer-events-none select-none text-[11px] font-semibold leading-none text-white tabular-nums" style={{ textShadow: '0 0 2px black, 0 0 2px black' }} />
}
