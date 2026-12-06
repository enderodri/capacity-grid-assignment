# Worklog

Running notes on how this got built — decisions, assumptions, dead ends, and anything
left unfinished. Append as you go; a line or two per entry is right.

---

- Seed facts that shape the numbers: one booking is split into ~15 identical `assignments` rows (14 copies + one
  double) that together make 2/4/6/8 h/day. Identical rows are intentional — summing them all is correct; a
  `DISTINCT` would silently under-count.
- Weekends: many assignments end on Saturday/Sunday. Decided to count Monday–Friday only — the hand-made rows
  (Ana 8 h/day Mon 29 Dec – Sun 4 Jan) land exactly on 40/40 that way, and 56/40 otherwise.
- Weeks are Monday–Sunday and the requested range is widened to whole weeks, so no column shows a partial week
  against a full week of capacity.
- Eli Nakamura has `weekly_hours = 0` and 20 h allocated: any percentage would divide by zero, so cells show hours
  and "over" is simply allocated > capacity.
- No teams or managers in the schema: the endpoint returns everyone, paginated and filterable by name.
- `weekly_hours` has no history: editing it changes past weeks too. Left as is; noted for later.
- Plan and API contract in `.notes/plan.md`.
- Query cost: allocation is computed by expanding each overlapping assignment into days (`generate_series`) for
  the current page of people only. Seed bookings last 1–14 days, so a 2-year range for 100 people stays small.
  Deferred: if real bookings run for months, count weekdays per week arithmetically instead of per day, and an
  overlap index (GiST on `daterange(start_date, end_date)`) would beat the btree on (start_date, end_date) — not
  possible here because the schema is fixed input.
- Over-allocation and the 0–168 bound exist on both sides: the client uses them only for display and a pre-check
  before sending; the server stays the authority (it re-validates and computes capacity).

## Verification on the running stack (2026-12-06)
- `docker compose up --build`: health reports 500 people. `/api/capacity?from=2025-12-29&to=2026-01-16` matches the
  hand-computed table in plan.md exactly (Ana 40/0/30, Bo 0/32/8, Cem 0/4/12, Dee 0/45/40, Eli 0/20/0); 54 over cells
  across all 500 people. Bad range / bad date / 157-week range -> 400; PATCH 200 h -> 422; unknown id -> 404.
- Browser: editing Cem 20 -> 10 re-rendered his row as 0/10, 4/10, 12/10 (over, +2) with no page reload. Restored to 20.
- Found while looking: typing 200 showed the browser's native tooltip instead of our inline message, because the form
  was validating natively. Added `noValidate` so the one inline message (same wording as the server) is what shows.
- Found while looking: with the API stopped, the save failed with "Request failed (502)" after ~10 s (the dev proxy's
  wait). Old numbers and the typed value stayed, which is right, but the text meant nothing to a manager. 502–504 now
  read "Server not responding — try again." The ~10 s wait comes from the proxy; no client timeout was added.
- Windows/Docker note: Vite in the container did not see edits made from Windows (no file events across the bind
  mount), so frontend changes needed `docker compose restart web`. Environment quirk, not changed (compose is fixed).
- Left for later (from review): a network error without the dev proxy still shows the browser's "Failed to fetch";
  any decimal is accepted for weekly hours (the input's 0.5 step was only a hint, the server accepts numeric).
