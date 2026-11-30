/** How long a generation took, in total and per stage. A stage that runs more than once (a re-roll repeats them all) is summed under its label. */
export interface GenerationTimings {
  totalMs: number
  stages: { label: string; ms: number }[]
}

export interface StageTimer {
  /** Closes the running stage and starts `label`. The time before the first mark is only in the total. */
  mark: (label: string) => void
  finish: () => GenerationTimings
}

export function createStageTimer(): StageTimer {
  const t0 = performance.now()
  const totals = new Map<string, number>()
  let current: string | null = null
  let since = t0
  const close = (now: number): void => {
    if (current !== null) totals.set(current, (totals.get(current) ?? 0) + (now - since))
  }
  return {
    mark: (label) => {
      const now = performance.now()
      close(now)
      current = label
      since = now
    },
    finish: () => {
      const now = performance.now()
      close(now)
      current = null
      return { totalMs: now - t0, stages: [...totals].map(([label, ms]) => ({ label, ms })) }
    },
  }
}

/** "38.4 s", or "2 min 5 s" from a minute up. */
export function formatDuration(ms: number): string {
  const s = ms / 1000
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
}
