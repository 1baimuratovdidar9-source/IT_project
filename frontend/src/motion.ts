export const MOTION_KEY = 'astra_reduce_motion'

/** Saved choice: true = reduce effects, false = full effects, null = not chosen yet. */
export function storedReduceMotion(): boolean | null {
  const saved = localStorage.getItem(MOTION_KEY)
  if (saved === '1') return true
  if (saved === '0') return false
  return null
}

export function systemPrefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Before the user chooses, follow the system "reduce motion" setting. */
export function initialReduceMotion(): boolean {
  return storedReduceMotion() ?? systemPrefersReducedMotion()
}

export function applyReduceMotion(enabled: boolean): void {
  if (enabled) document.documentElement.dataset.reduceMotion = 'true'
  else delete document.documentElement.dataset.reduceMotion
}
