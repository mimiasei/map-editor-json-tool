/* eslint-disable i18next/no-literal-string */
// TEMPORARY tuning panel for the fire look. Delete together with FIRE_TUNE once the values are settled.
import { useState } from 'react'
import { FIRE_TUNE } from '@/lib/map-grid/fire-particles'

type Key = keyof typeof FIRE_TUNE

const ROWS: [Key, number, number, number][] = [
  ['flecks', 0, 1000, 5],
  ['fleckSizeMin', 0.02, 4, 0.01],
  ['fleckSizeMax', 0.02, 6, 0.01],
  ['fleckAlpha', 0, 3, 0.05],
  ['fleckThreshold', 0, 0.95, 0.01],
  ['fleckGain', 0.2, 6, 0.05],
  ['fleckFlipRate', 0, 60, 1],
  ['embers', 0, 2000, 10],
  ['spreadX', 0, 6, 0.05],
  ['spreadZ', 0, 6, 0.05],
  ['riseMin', 0, 6, 0.05],
  ['riseMax', 0, 8, 0.05],
  ['riseSpeed', 0, 10, 0.05],
  ['ttlMin', 0.1, 20, 0.1],
  ['ttlMax', 0.1, 30, 0.1],
  ['emberSizeMin', 0.01, 2, 0.01],
  ['emberSizeMax', 0.01, 3, 0.01],
  ['emberAlpha', 0, 3, 0.05],
  ['brightShare', 0, 1, 0.01],
  ['brightSize', 0.01, 4, 0.01],
  ['flickerSpeed', 0, 100, 1],
  ['swaySpeed', 0, 100, 1],
  ['glowAlpha', 0, 3, 0.02],
  ['glowSize', 0, 8, 0.05],
  ['hotEnd', 0, 1, 0.01],
  ['warmEnd', 0, 1, 0.01],
  ['hotR', 0, 255, 1], ['hotG', 0, 255, 1], ['hotB', 0, 255, 1],
  ['warmR', 0, 255, 1], ['warmG', 0, 255, 1], ['warmB', 0, 255, 1],
  ['coolR', 0, 255, 1], ['coolG', 0, 255, 1], ['coolB', 0, 255, 1],
]

const DEFAULTS = { ...FIRE_TUNE }

export function FireTunePanel() {
  const [, bump] = useState(0)
  const [open, setOpen] = useState(true)
  const [copied, setCopied] = useState(false)
  const set = (key: Key, v: number) => { FIRE_TUNE[key] = v; bump((n) => n + 1) }
  return (
    <div className="absolute right-2 top-14 z-[1200] w-64 rounded border bg-background/95 p-2 text-xs shadow-lg">
      <div className="flex items-center justify-between">
        <b>Fire tuning (temporary)</b>
        <button type="button" onClick={() => setOpen(!open)}>{open ? '–' : '+'}</button>
      </div>
      {open && (
        <>
          <div className="mt-1 max-h-[60vh] space-y-0.5 overflow-y-auto pr-1">
            {ROWS.map(([key, min, max, step]) => (
              <label key={key} className="grid grid-cols-[84px_1fr_40px] items-center gap-1">
                <span>{key}</span>
                <input type="range" min={min} max={max} step={step} value={FIRE_TUNE[key]} onChange={(e) => set(key, Number(e.target.value))} />
                <span className="text-right tabular-nums">{FIRE_TUNE[key]}</span>
              </label>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" className="rounded border px-2 py-0.5" onClick={() => { void navigator.clipboard.writeText(JSON.stringify(FIRE_TUNE, null, 2)); setCopied(true); setTimeout(() => setCopied(false), 1200) }}>{copied ? 'Copied' : 'Copy values'}</button>
            <button type="button" className="rounded border px-2 py-0.5" onClick={() => { Object.assign(FIRE_TUNE, DEFAULTS); bump((n) => n + 1) }}>Reset</button>
          </div>
        </>
      )}
    </div>
  )
}
