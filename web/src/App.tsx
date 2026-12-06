import { useState } from 'react'
import { CapacityGrid } from './CapacityGrid'
import { addDays, isValidDate, mondayOf, shiftRange, todayLocal } from './dates'

// The range the grid loads on first view.
const INITIAL = { from: '2025-12-29', to: '2026-01-16' }
// "This week" shows the current week and the two after it, like the initial view.
const THIS_WEEK_SPAN_DAYS = 20

function rangeError(from: string, to: string): string | null {
  if (!isValidDate(from) || !isValidDate(to)) return 'Enter both a start and an end date.'
  if (from > to) return 'The start date must be on or before the end date.'
  return null
}

export function App() {
  // `range` is what the grid fetches; the inputs can be mid-edit or invalid
  // without triggering a request.
  const [range, setRange] = useState(INITIAL)
  const [fromInput, setFromInput] = useState(INITIAL.from)
  const [toInput, setToInput] = useState(INITIAL.to)

  const error = rangeError(fromInput, toInput)

  const apply = (from: string, to: string) => {
    setFromInput(from)
    setToInput(to)
    setRange({ from, to })
  }

  const onFrom = (v: string) => {
    setFromInput(v)
    if (!rangeError(v, toInput)) setRange({ from: v, to: toInput })
  }
  const onTo = (v: string) => {
    setToInput(v)
    if (!rangeError(fromInput, v)) setRange({ from: fromInput, to: v })
  }

  const shift = (days: number) => {
    const next = shiftRange(range.from, range.to, days)
    apply(next.from, next.to)
  }

  const thisWeek = () => {
    const monday = mondayOf(todayLocal())
    apply(monday, addDays(monday, THIS_WEEK_SPAN_DAYS))
  }

  return (
    <main>
      <h1>Team capacity</h1>
      <div className="controls">
        <button type="button" onClick={() => shift(-7)}>
          Previous week
        </button>
        <button type="button" onClick={() => shift(7)}>
          Next week
        </button>
        <button type="button" onClick={thisWeek}>
          This week
        </button>
        <label className="field">
          <span>From</span>
          <input
            type="date"
            value={fromInput}
            onChange={(e) => onFrom(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </label>
        <label className="field">
          <span>To</span>
          <input
            type="date"
            value={toInput}
            onChange={(e) => onTo(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </label>
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error} Showing {range.from} to {range.to} until it is fixed.
        </p>
      )}
      <CapacityGrid from={range.from} to={range.to} />
    </main>
  )
}
