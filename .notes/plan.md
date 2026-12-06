# Plan

Branch `feature/capacity-grid`. API contract and domain rules: see "Contract" below — both ends build against it.

## Steps

1. **Backend** (`api/capacity.go`, `api/people.go`, small helpers + Go unit tests for param parsing/range widening).
   - One SQL query per request: page of people (ordered by name, id) -> per-day expansion of overlapping
     assignments limited to the range, weekdays only -> grouped by person and ISO week -> left-joined to every
     week so empty weeks come back as 0. Separate `count(*)` for `total`.
   - PATCH validates and updates in one `UPDATE ... RETURNING`.
   - Commit: `feat(api): capacity endpoint`, `feat(api): update weekly hours`.
2. **Frontend** (`web/src/App.tsx`, `CapacityGrid.tsx`, small `api.ts` / `dates.ts`, `styles.css`, Vitest tests).
   - App owns the range: previous/next week, date inputs for from/to, "this week" reset.
   - Grid: sticky name column, one column per week, cell shows `allocated / capacity`, over-allocation in red with
     a marker that does not rely on colour alone. Loading, empty and error states. Paging of people + name filter.
   - Inline edit of weekly hours: Enter saves, Esc cancels; saving state; on success re-fetch that person's row;
     on failure keep old numbers, keep the typed value, show the error inline with retry.
   - Tests: week maths (widen/shift), over-allocation classification, failed save keeps old numbers.
   - Commit per part.
3. **Review** of the full diff by a separate reviewer before calling it done.
4. **Run and look** (`make up` / `docker compose up --build`): compare grid numbers with values computed
   independently from `db/seed.sql`, edit a person, force a failed save (out-of-range value / API stopped).
5. **Notes**: keep `.notes/worklog.md` current. `DECISIONS.md` is written by the human, not by the AI.

## Reference numbers (computed from seed.sql outside the DB, weekdays only)

| Person | Week of 2025-12-29 | 2026-01-05 | 2026-01-12 |
|---|---|---|---|
| Ana Ferreira (40) | 40 | 0 | 30 |
| Bo Lindqvist (40) | 0 | 32 | 8 |
| Cem Aydin (20) | 0 | 4 | 12 |
| Dee Okafor (40) | 0 | 45 | 40 |
| Eli Nakamura (0) | 0 | 20 | 0 |

Counting weekends too would make Ana 56 and Bo 48 — that is how a wrong weekend rule would show up.

## Contract

### Domain rules
- Weeks run Monday–Sunday; a week is keyed by its Monday (`YYYY-MM-DD`).
- The requested range is widened to whole weeks (`from` -> Monday, `to` -> Sunday).
- Only Monday–Friday count. Each assignment row adds `hours_per_day` per weekday inside
  `[max(start_date, from), min(end_date, to)]`.
- Rows are not de-duplicated: the seed splits one booking into many identical rows; they all sum.
- Capacity of a week = `weekly_hours` (no history, no time off). This rule lives only in the server.
- Over-allocated = allocated > capacity (capacity 0 with any allocation is over).
- Range limit: 105 weeks after widening.

### GET /api/capacity
Params: `from`, `to` (required); `limit` (default 100, 1..500); `offset` (default 0); `q` (name substring,
case-insensitive); `person_id` (refresh one row).

```json
{
  "from": "2025-12-29", "to": "2026-01-18",
  "weeks": ["2025-12-29", "2026-01-05", "2026-01-12"],
  "total": 500, "limit": 100, "offset": 0,
  "people": [
    { "id": 1, "name": "Ana Ferreira", "weekly_hours": 40,
      "weeks": [ { "allocated": 40, "capacity": 40 }, { "allocated": 0, "capacity": 40 }, { "allocated": 30, "capacity": 40 } ] }
  ]
}
```
`people[i].weeks` is aligned with `weeks`. Errors: `{"error": "..."}` — 400 bad params, 500 DB (detail logged only).

### PATCH /api/people/{id}
Body `{"weekly_hours": 32}`, finite, 0..168, unknown fields rejected.
200 `{"id": 1, "name": "Ana Ferreira", "weekly_hours": 32}`; 400 bad id/JSON; 422 out of range; 404 not found.

### Refresh after a save
Re-fetch only that person's row (`person_id=`) for the current range and replace it. The capacity rule stays in
one place (the server), and it is one small query instead of reloading the page.
