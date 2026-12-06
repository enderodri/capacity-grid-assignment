import { describe, expect, it } from 'vitest'
import { addDays, formatShort, isValidDate, mondayOf, shiftRange, weekLabels } from './dates'

describe('dates', () => {
  it('shifts a range forward across the year boundary', () => {
    expect(shiftRange('2025-12-29', '2026-01-16', 7)).toEqual({ from: '2026-01-05', to: '2026-01-23' })
    expect(shiftRange('2025-12-22', '2025-12-28', 7)).toEqual({ from: '2025-12-29', to: '2026-01-04' })
  })

  it('shifts a range backward across the year boundary', () => {
    expect(shiftRange('2026-01-05', '2026-01-16', -7)).toEqual({ from: '2025-12-29', to: '2026-01-09' })
  })

  it('handles leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
  })

  it('finds the Monday of the week for every weekday', () => {
    expect(mondayOf('2026-01-05')).toBe('2026-01-05') // Monday
    expect(mondayOf('2026-01-07')).toBe('2026-01-05') // Wednesday
    expect(mondayOf('2026-01-11')).toBe('2026-01-05') // Sunday
    expect(mondayOf('2026-01-01')).toBe('2025-12-29') // Thursday, previous year
  })

  it('formats short dates, with the year when asked', () => {
    expect(formatShort('2025-12-29')).toBe('29 Dec')
    expect(formatShort('2026-01-05', true)).toBe('5 Jan 2026')
  })

  it('shows the year on the first week and where it changes', () => {
    expect(weekLabels(['2025-12-22', '2025-12-29', '2026-01-05', '2026-01-12'])).toEqual([
      '22 Dec 2025',
      '29 Dec',
      '5 Jan 2026',
      '12 Jan',
    ])
  })

  it('validates real calendar dates only', () => {
    expect(isValidDate('2026-02-28')).toBe(true)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('')).toBe(false)
  })
})
