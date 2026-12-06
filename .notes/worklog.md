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
