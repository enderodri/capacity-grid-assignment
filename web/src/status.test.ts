import { describe, expect, it } from 'vitest'
import { cellStatus, formatHours } from './status'

describe('cellStatus', () => {
  it('is over when allocated exceeds capacity', () => {
    expect(cellStatus(45, 40)).toBe('over')
    expect(cellStatus(40.5, 40)).toBe('over')
  })

  it('is not over when exactly at capacity', () => {
    expect(cellStatus(40, 40)).toBe('near')
  })

  it('is ok when comfortably under capacity', () => {
    expect(cellStatus(20, 40)).toBe('ok')
  })

  it('is over with any allocation against zero capacity', () => {
    expect(cellStatus(20, 0)).toBe('over')
    expect(cellStatus(0.5, 0)).toBe('over')
  })

  it('is zero (muted) when nothing is allocated, including 0 / 0', () => {
    expect(cellStatus(0, 40)).toBe('zero')
    expect(cellStatus(0, 0)).toBe('zero')
  })
})

describe('formatHours', () => {
  it('drops trailing zeros and keeps up to two decimals', () => {
    expect(formatHours(40)).toBe('40')
    expect(formatHours(7.5)).toBe('7.5')
    expect(formatHours(7.126)).toBe('7.13')
    expect(formatHours(0)).toBe('0')
  })
})
