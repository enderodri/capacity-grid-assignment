import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { fetchCapacity, updateWeeklyHours } from './api'
import type { CapacityResponse, PersonRow } from './api'
import { weekLabels } from './dates'
import { cellStatus, formatHours } from './status'

export { cellStatus } from './status'

type Props = {
  from: string
  to: string
}

const PAGE_SIZE = 100
const FILTER_DELAY_MS = 300
const MAX_WEEKLY_HOURS = 168

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong'
}

// Returns an error message, or null when the draft is a valid number of hours.
export function validateHours(draft: string): string | null {
  if (draft.trim() === '') return 'Enter the weekly hours.'
  const n = Number(draft)
  if (!Number.isFinite(n)) return 'Weekly hours must be a number.'
  if (n < 0 || n > MAX_WEEKLY_HOURS) return `Weekly hours must be between 0 and ${MAX_WEEKLY_HOURS}.`
  return null
}

// CapacityGrid owns the data for the current range: one page of people, the
// name filter and paging. Rows own their own edit state (see PersonRowView) and
// report back a fresh row to splice in, so a save never reloads the page.
export function CapacityGrid({ from, to }: Props) {
  const [data, setData] = useState<CapacityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterInput, setFilterInput] = useState('')
  const [q, setQ] = useState('')
  // The offset is only valid for the range/filter it was set under; a different
  // key means "back to the first page" without a second fetch.
  const [paging, setPaging] = useState({ key: '', offset: 0 })
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => setQ(filterInput.trim()), FILTER_DELAY_MS)
    return () => clearTimeout(t)
  }, [filterInput])

  const pageKey = `${from}|${to}|${q}`
  const offset = paging.key === pageKey ? paging.offset : 0

  useEffect(() => {
    const ctl = new AbortController()
    setLoading(true)
    setError(null)
    fetchCapacity({ from, to, limit: PAGE_SIZE, offset, q }, ctl.signal)
      .then((resp) => {
        setData(resp)
        setLoading(false)
      })
      .catch((err) => {
        if (isAbort(err) || ctl.signal.aborted) return
        setError(messageOf(err))
        setLoading(false)
      })
    return () => ctl.abort()
  }, [from, to, offset, q, reloadTick])

  // Splices a refreshed row into the current page. Ignored if the weeks no
  // longer line up (the range changed while the row refresh was in flight).
  const replaceRow = useCallback((resp: CapacityResponse, row: PersonRow) => {
    setData((prev) => {
      if (!prev || prev.weeks.join() !== resp.weeks.join()) return prev
      return { ...prev, people: prev.people.map((p) => (p.id === row.id ? row : p)) }
    })
  }, [])

  const setWeeklyHours = useCallback((id: number, hours: number) => {
    setData((prev) =>
      prev ? { ...prev, people: prev.people.map((p) => (p.id === id ? { ...p, weekly_hours: hours } : p)) } : prev,
    )
  }, [])

  const retry = () => setReloadTick((n) => n + 1)

  const labels = data ? weekLabels(data.weeks) : []
  const first = data && data.total > 0 ? data.offset + 1 : 0
  const last = data ? data.offset + data.people.length : 0
  const hasPrev = !!data && data.offset > 0
  const hasNext = !!data && data.offset + data.people.length < data.total

  const goTo = (next: number) => setPaging({ key: pageKey, offset: Math.max(0, next) })

  return (
    <section className="grid-section" aria-label="Capacity grid">
      <div className="toolbar">
        <label className="field">
          <span>Filter by name</span>
          <input
            type="search"
            value={filterInput}
            onChange={(e) => setFilterInput(e.target.value)}
            placeholder="Name"
          />
        </label>
        {data && (
          <p className="meta">
            Showing {data.from} to {data.to}
            <span className="muted"> (whole weeks)</span>
          </p>
        )}
        {loading && data && (
          <span className="updating" role="status">
            Updating…
          </span>
        )}
        <div className="pager">
          <span className="muted">
            {data ? (data.total > 0 ? `${first}–${last} of ${data.total}` : '0 people') : ''}
          </span>
          <button type="button" onClick={() => goTo(offset - PAGE_SIZE)} disabled={!hasPrev || loading}>
            Previous page
          </button>
          <button type="button" onClick={() => goTo(offset + PAGE_SIZE)} disabled={!hasNext || loading}>
            Next page
          </button>
        </div>
      </div>

      {error && (
        <div className="banner error" role="alert">
          <span>Couldn’t load capacity: {error}</span>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}

      {!data && loading && (
        <p className="state" role="status">
          Loading…
        </p>
      )}

      {data && data.people.length === 0 && !error && (
        <p className="state">{q ? `No one matches “${q}”.` : 'No people to show.'}</p>
      )}

      {data && data.people.length > 0 && (
        <div className={`scroll${loading ? ' stale' : ''}`}>
          <table className="grid">
            <thead>
              <tr>
                <th scope="col" className="person">
                  Person
                </th>
                {data.weeks.map((w, i) => (
                  <th key={w} scope="col" className="week" title={`Week of ${w}`}>
                    {labels[i]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.people.map((p) => (
                <PersonRowView
                  key={p.id}
                  person={p}
                  from={from}
                  to={to}
                  onRefreshed={replaceRow}
                  onSaved={setWeeklyHours}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

type RowProps = {
  person: PersonRow
  from: string
  to: string
  onRefreshed: (resp: CapacityResponse, row: PersonRow) => void
  onSaved: (id: number, hours: number) => void
}

// One person's row, with the inline editor for weekly hours.
//
// Save flow: PATCH -> on success re-fetch just this person (person_id) for the
// current range and replace the row. The old numbers stay on screen until the
// server answers; a failed save keeps the editor open with the typed value.
function PersonRowView({ person, from, to, onRefreshed, onSaved }: RowProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState<'idle' | 'loading' | 'failed'>('idle')
  const inputRef = useRef<HTMLInputElement>(null)
  const editBtnRef = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const refreshCtl = useRef<AbortController | null>(null)

  useEffect(() => () => refreshCtl.current?.abort(), [])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
    else if (wasEditing.current) editBtnRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const startEdit = () => {
    setDraft(formatHours(person.weekly_hours))
    setSaveError(null)
    setEditing(true)
  }

  const cancel = () => {
    if (saving) return
    setEditing(false)
    setSaveError(null)
  }

  const refreshRow = useCallback(async () => {
    refreshCtl.current?.abort()
    const ctl = new AbortController()
    refreshCtl.current = ctl
    setRefresh('loading')
    try {
      const resp = await fetchCapacity({ from, to, personId: person.id }, ctl.signal)
      const row = resp.people.find((p) => p.id === person.id)
      if (!row) throw new Error('Person not found')
      onRefreshed(resp, row)
      setRefresh('idle')
    } catch (err) {
      if (isAbort(err) || ctl.signal.aborted) return
      setRefresh('failed')
    }
  }, [from, to, person.id, onRefreshed])

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (saving) return
    const invalid = validateHours(draft)
    if (invalid) {
      setSaveError(invalid)
      return
    }
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await updateWeeklyHours(person.id, Number(draft))
      setSaving(false)
      setEditing(false)
      // Keep the weekly-hours label truthful even if the row refresh fails.
      onSaved(person.id, updated.weekly_hours)
      void refreshRow()
    } catch (err) {
      // Old numbers stay; the editor stays open with what the user typed.
      setSaving(false)
      setSaveError(messageOf(err))
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }

  return (
    <tr className={refresh === 'loading' ? 'row-refreshing' : undefined}>
      <th scope="row" className="person">
        <div className="person-name">{person.name}</div>
        {editing ? (
          <form className="editor" onSubmit={save}>
            <input
              ref={inputRef}
              type="number"
              min={0}
              max={MAX_WEEKLY_HOURS}
              step={0.5}
              value={draft}
              disabled={saving}
              aria-label={`Weekly hours for ${person.name}`}
              aria-invalid={saveError ? true : undefined}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <span className="unit">h/wk</span>
            <button type="submit" disabled={saving}>
              Save
            </button>
            <button type="button" onClick={cancel} disabled={saving}>
              Cancel
            </button>
            {saving && <span className="saving">Saving…</span>}
          </form>
        ) : (
          <button
            ref={editBtnRef}
            type="button"
            className="hours-btn"
            onClick={startEdit}
            aria-label={`Edit weekly hours for ${person.name}`}
            title="Edit weekly hours"
          >
            {formatHours(person.weekly_hours)} h/wk
          </button>
        )}
        {saveError && (
          <div className="row-msg error" role="alert">
            {saveError}
          </div>
        )}
        {refresh === 'failed' && (
          <div className="row-msg warn" role="alert">
            Saved, but couldn’t refresh this row.{' '}
            <button type="button" className="link" onClick={() => void refreshRow()}>
              Retry
            </button>
          </div>
        )}
      </th>
      {person.weeks.map((c, i) => {
        const status = cellStatus(c.allocated, c.capacity)
        const over = c.allocated - c.capacity
        const text = `${formatHours(c.allocated)} / ${formatHours(c.capacity)}`
        const title =
          status === 'over'
            ? `Over-allocated by ${formatHours(over)} h (${text} h)`
            : status === 'zero'
              ? `Nothing allocated (${text} h)`
              : `${text} h`
        return (
          <td key={i} className={`cell ${status}`} title={title}>
            <span className="amount">{text}</span>
            {status === 'over' && <span className="flag">▲ +{formatHours(over)}</span>}
          </td>
        )
      })}
    </tr>
  )
}
