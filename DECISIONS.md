# Decisions

Yours to write, not your AI's. Short is good — bullets are fine, and half a page is
plenty. We read this first.

## What did the spec not tell you?

- Weeks run Monday–Sunday, but only weekdays count. Date ranges expand to full weeks.
- Duplicate assignment rows are treated as separate bookings rather than guessing which are valid.
- Current weekly hours determine capacity across all weeks. People with zero capacity and booked work are marked as over-allocated.
- To support thousands of people, the API uses pagination, SQL-side filtering and a 105-week limit.
- Saving refreshes only the affected person's row. Failed saves preserve the input and display an inline error.

## What did you notice that looked wrong?

- Duplicate bookings and assignments spanning weekends in the seed data.
- Browser validation messages and unclear API errors. Both fixed.
- Per-day query expansion could become expensive with larger datasets.

## What did the AI get wrong that you caught?

- A race condition between saving and loading a page could display stale allocation data. Identified during review and fixed.

## What would you do differently with a week?

- Optimize weekday calculations and add a GiST date-range index.
- Introduce capacity history and time-off management.
- Add team-based access for managers.
- Add end-to-end tests against a real database.