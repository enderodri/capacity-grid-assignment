import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { fetchCapacity, updateWeeklyHours } from './api'
import type { CapacityResponse, PersonRow } from './api'
import { weekLabels } from './dates'
import { MAX_WEEKLY_HOURS, cellStatus, formatHours, validateHours } from './status'

type Props = {
  from: string
  to: string
}

const PAGE_SIZE = 100
const FILTER_DELAY_MS = 300

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong'
}

// CapacityGrid owns the data for the current range: one page of people, the
// name filter and paging. Rows own their own edit state (see PersonRowView); after
// a save they ask the grid to refresh just their row (refreshPerson), so a save
// does not reload the page.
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
  // Latest values for callbacks that fire later (a save finishing, a row refresh).
  const rangeRef = useRef({ from, to })
  rangeRef.current = { from, to }
  const dataRef = useRef<CapacityResponse | null>(null)
  dataRef.current = data
  // Bumped when a PATCH succeeds. A page load that started before the bump may
  // carry the old capacity, so it is not trusted (see the load effect).
  const saveCount = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => setQ(filterInput.trim()), FILTER_DELAY_MS)
    return () => clearTimeout(t)
  }, [filterInput])

  const pageKey = `${from}|${to}|${q}`
  const offset = paging.key === pageKey ? paging.offset : 0

  useEffect(() => {
    const ctl = new AbortController()
    const savesAtStart = saveCount.current
    setLoading(true)
    setError(null)
    fetchCapacity({ from, to, limit: PAGE_SIZE, offset, q }, ctl.signal)
      .then((resp) => {
        if (saveCount.current !== savesAtStart) {
          // A save landed while this load was in flight: load again, once per change.
          setReloadTick((n) => n + 1)
          return
        }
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

  // Re-fetches one person for the range on screen right now (not the range at the
  // time Save was clicked) and splices the row in. Throws if it cannot refresh.
  const refreshPerson = useCallback(async (id: number, signal: AbortSignal) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { from: f, to: t } = rangeRef.current
      const resp = await fetchCapacity({ from: f, to: t, personId: id }, signal)
      const row = resp.people.find((p) => p.id === id)
      if (!row) throw new Error('Person not found')
      const weeksKey = resp.weeks.join()
      if (dataRef.current && dataRef.current.weeks.join() === weeksKey) {
        setData((prev) =>
          prev && prev.weeks.join() === weeksKey
            ? { ...prev, people: prev.people.map((p) => (p.id === id ? row : p)) }
            : prev,
        )
        return
      }
      const now = rangeRef.current
      // Same range but the table is still the old one: a page load for this range
      // is in flight and started after the save, so it will bring the new numbers.
      if (now.from === f && now.to === t) return
      // The range changed during the request: ask again for the current one.
    }
    throw new Error('The range kept changing')
  }, [])

  const setWeeklyHours = useCallback((id: number, hours: number) => {
    saveCount.current += 1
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
        <div className={`scroll${loading || error ? ' stale' : ''}`}>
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
                  onRefresh={refreshPerson}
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
  onRefresh: (id: number, signal: AbortSignal) => Promise<void>
  onSaved: (id: number, hours: number) => void
}

// One person's row, with the inline editor for weekly hours.
//
// Save flow: PATCH -> on success re-fetch just this person (person_id) for the
// current range and replace the row. The old numbers stay on screen until the
// server answers; a failed save keeps the editor open with the typed value.
function PersonRowView({ person, onRefresh, onSaved }: RowProps) {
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

  // Fresh data for this person (page reload, range change) supersedes a failed refresh.
  // A weekly-hours-only update keeps the same weeks array, so it does not trigger this.
  useEffect(() => {
    setRefresh((r) => (r === 'failed' ? 'idle' : r))
  }, [person.weeks])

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
      await onRefresh(person.id, ctl.signal)
      if (ctl.signal.aborted) return
      setRefresh('idle')
    } catch (err) {
      if (isAbort(err) || ctl.signal.aborted) return
      setRefresh('failed')
    }
  }, [person.id, onRefresh])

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
      inputRef.current?.focus()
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
          <form className="editor" onSubmit={save} noValidate>
            {/* noValidate: the browser tooltip would hide our inline message and its wording. */}
            <input
              ref={inputRef}
              type="number"
              min={0}
              max={MAX_WEEKLY_HOURS}
              step={0.5}
              value={draft}
              readOnly={saving}
              aria-busy={saving}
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
            {status === 'over' && (
              <span className="flag">
                <span aria-hidden="true">▲ +{formatHours(over)}</span>
                <span className="visually-hidden">over by {formatHours(over)} h</span>
              </span>
            )}
          </td>
        )
      })}
    </tr>
  )
}
