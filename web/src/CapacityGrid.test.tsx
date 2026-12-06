import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { CapacityGrid } from './CapacityGrid'
import type { CapacityResponse } from './api'

const WEEKS = ['2025-12-29', '2026-01-05']

function capacity(capacity: number, allocated = [40, 45]): CapacityResponse {
  return {
    from: '2025-12-29',
    to: '2026-01-11',
    weeks: WEEKS,
    total: 1,
    limit: 100,
    offset: 0,
    people: [
      {
        id: 1,
        name: 'Ana Ferreira',
        weekly_hours: capacity,
        weeks: allocated.map((a) => ({ allocated: a, capacity })),
      },
    ],
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>

function mockFetch(handler: Handler) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(new URL(String(input), 'http://localhost'), init)),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

async function openEditor() {
  await screen.findByText('45 / 40')
  fireEvent.click(screen.getByRole('button', { name: 'Edit weekly hours for Ana Ferreira' }))
  return screen.getByLabelText('Weekly hours for Ana Ferreira') as HTMLInputElement
}

describe('CapacityGrid', () => {
  beforeEach(() => vi.useRealTimers())
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('renders cells and flags over-allocation with a non-colour marker', async () => {
    mockFetch(() => json(capacity(40)))
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    expect(await screen.findByText('45 / 40')).toBeInTheDocument()
    expect(screen.getByText('▲ +5')).toBeInTheDocument()
    expect(screen.getByText('40 / 40')).toBeInTheDocument()
  })

  it('keeps old numbers and shows the server message when a save fails', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (init?.method === 'PATCH') return json({ error: 'weekly_hours must be between 0 and 168' }, 422)
      return json(capacity(40))
    })
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    const input = await openEditor()
    fireEvent.change(input, { target: { value: '100' } })
    fireEvent.submit(input.closest('form')!)

    expect(await screen.findByRole('alert')).toHaveTextContent('weekly_hours must be between 0 and 168')
    // Old numbers still shown, editor still open with the typed value.
    expect(screen.getByText('45 / 40')).toBeInTheDocument()
    expect(screen.getByLabelText('Weekly hours for Ana Ferreira')).toHaveValue(100)
    expect(screen.getByLabelText('Weekly hours for Ana Ferreira')).toBeEnabled()
    // No row refresh after a failed save.
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('person_id'))).toHaveLength(0)
  })

  it('does not send an invalid value', async () => {
    const fetchMock = mockFetch(() => json(capacity(40)))
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    const input = await openEditor()
    fireEvent.change(input, { target: { value: '200' } })
    fireEvent.submit(input.closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('between 0 and 168')
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
  })

  it('on success re-fetches only that person and shows the new capacity', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (init?.method === 'PATCH') {
        expect(JSON.parse(String(init.body))).toEqual({ weekly_hours: 32 })
        return json({ id: 1, name: 'Ana Ferreira', weekly_hours: 32 })
      }
      if (url.searchParams.get('person_id') === '1') return json(capacity(32))
      return json(capacity(40))
    })
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    const input = await openEditor()
    fireEvent.change(input, { target: { value: '32' } })
    fireEvent.submit(input.closest('form')!)

    expect(await screen.findByText('45 / 32')).toBeInTheDocument()
    expect(screen.getByText('▲ +13')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit weekly hours for Ana Ferreira' })).toHaveTextContent('32 h/wk')

    const urls = fetchMock.mock.calls.map(([u]) => String(u))
    const personFetches = urls.filter((u) => u.includes('person_id=1'))
    expect(personFetches).toHaveLength(1)
    expect(personFetches[0]).toContain('from=2025-12-29')
    // Whole-page fetch happened once (initial load), not again.
    expect(urls.filter((u) => !u.includes('person_id') && u.startsWith('/api/capacity'))).toHaveLength(1)
  })

  it('says so when the save worked but the row refresh failed, and retries', async () => {
    let refreshes = 0
    mockFetch((url, init) => {
      if (init?.method === 'PATCH') return json({ id: 1, name: 'Ana Ferreira', weekly_hours: 32 })
      if (url.searchParams.get('person_id')) {
        refreshes++
        return refreshes === 1 ? json({ error: 'boom' }, 500) : json(capacity(32))
      }
      return json(capacity(40))
    })
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    const input = await openEditor()
    fireEvent.change(input, { target: { value: '32' } })
    fireEvent.submit(input.closest('form')!)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Saved, but couldn’t refresh this row')
    expect(screen.getByRole('button', { name: /Edit weekly hours/ })).toHaveTextContent('32 h/wk')

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('45 / 32')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('shows an error with Retry when loading fails', async () => {
    let calls = 0
    mockFetch(() => (++calls === 1 ? json({ error: 'range too large' }, 400) : json(capacity(40))))
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('range too large')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('45 / 40')).toBeInTheDocument()
  })

  it('Escape cancels the editor', async () => {
    mockFetch(() => json(capacity(40)))
    render(<CapacityGrid from="2025-12-29" to="2026-01-11" />)
    const input = await openEditor()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByLabelText('Weekly hours for Ana Ferreira')).not.toBeInTheDocument()
  })
})
