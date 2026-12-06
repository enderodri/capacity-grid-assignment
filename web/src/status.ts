export type CellStatus = 'over' | 'near' | 'zero' | 'ok'

// Share of capacity from which a cell is flagged as "nearly full".
export const NEAR_THRESHOLD = 0.9

// Classifies one person-week for display. This only decides how a number the
// server already computed is shown; it never derives capacity itself.
// Over means allocated > capacity, so capacity 0 with any allocation is over.
export function cellStatus(allocated: number, capacity: number): CellStatus {
  if (allocated > capacity) return 'over'
  if (allocated === 0) return 'zero'
  if (capacity > 0 && allocated >= capacity * NEAR_THRESHOLD) return 'near'
  return 'ok'
}

// Hours with up to two decimals and no trailing zeros: 40, 7.5, 0.33.
export function formatHours(n: number): string {
  return String(Number(n.toFixed(2)))
}

export const MAX_WEEKLY_HOURS = 168

// Returns an error message, or null when the draft is a valid number of hours.
export function validateHours(draft: string): string | null {
  if (draft.trim() === '') return 'Enter the weekly hours.'
  const n = Number(draft)
  if (!Number.isFinite(n)) return 'Weekly hours must be a number.'
  if (n < 0 || n > MAX_WEEKLY_HOURS) return `Weekly hours must be between 0 and ${MAX_WEEKLY_HOURS}.`
  return null
}
