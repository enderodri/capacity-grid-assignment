package main

import (
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
)

// Allocation rows are NOT de-duplicated: the seed splits one booking into several identical
// rows and they all count. Weekends are excluded: capacity is a Monday-Friday notion.
// Weeks are generated as timestamps (not dates) so date_trunc does not depend on the session time zone.
const capacityQuery = `
WITH page AS (
  SELECT id, name, weekly_hours
  FROM people
  WHERE ($3::text IS NULL OR name ILIKE '%' || $3::text || '%')
    AND ($4::int IS NULL OR id = $4::int)
  ORDER BY name, id
  LIMIT $5 OFFSET $6
), daily AS (
  SELECT a.person_id, date_trunc('week', d)::date AS week, a.hours_per_day
  FROM assignments a
  JOIN page p ON p.id = a.person_id
  CROSS JOIN LATERAL generate_series(
    greatest(a.start_date, $1::date)::timestamp,
    least(a.end_date, $2::date)::timestamp,
    interval '1 day'
  ) AS d
  WHERE a.start_date <= $2::date
    AND a.end_date >= $1::date
    AND extract(isodow from d) < 6
), weekly AS (
  SELECT person_id, week, sum(hours_per_day) AS hours
  FROM daily
  GROUP BY person_id, week
)
SELECT p.id, p.name, p.weekly_hours::float8, w.week::date,
       coalesce(round(x.hours, 2), 0)::float8 AS allocated
FROM page p
CROSS JOIN generate_series($1::date::timestamp, $2::date::timestamp, interval '7 days') AS w(week)
LEFT JOIN weekly x ON x.person_id = p.id AND x.week = w.week::date
ORDER BY p.name, p.id, w.week`

const capacityCountQuery = `
SELECT count(*)
FROM people
WHERE ($1::text IS NULL OR name ILIKE '%' || $1::text || '%')
  AND ($2::int IS NULL OR id = $2::int)`

type weekCell struct {
	Allocated float64 `json:"allocated"`
	Capacity  float64 `json:"capacity"`
}

type personCapacity struct {
	ID          int        `json:"id"`
	Name        string     `json:"name"`
	WeeklyHours float64    `json:"weekly_hours"`
	Weeks       []weekCell `json:"weeks"`
}

type capacityResponse struct {
	From   string           `json:"from"`
	To     string           `json:"to"`
	Weeks  []string         `json:"weeks"`
	Total  int              `json:"total"`
	Limit  int              `json:"limit"`
	Offset int              `json:"offset"`
	People []personCapacity `json:"people"`
}

// handleCapacity serves GET /api/capacity: allocated hours and capacity per person per week.
// See .notes/plan.md for the contract.
func (s *server) handleCapacity(w http.ResponseWriter, r *http.Request) {
	p, err := parseCapacityParams(r.URL.Query())
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	var q *string
	if p.Q != "" {
		esc := likeEscaper.Replace(p.Q)
		q = &esc
	}

	weeks := p.weeks()
	resp := capacityResponse{
		From:   p.From.Format(time.DateOnly),
		To:     p.To.Format(time.DateOnly),
		Weeks:  make([]string, len(weeks)),
		Limit:  p.Limit,
		Offset: p.Offset,
		People: []personCapacity{},
	}
	for i, wk := range weeks {
		resp.Weeks[i] = wk.Format(time.DateOnly)
	}

	// One repeatable-read snapshot so total and the page agree even if people change in between.
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		serverError(w, "capacity begin", err)
		return
	}
	defer tx.Rollback(ctx) // no-op after Commit

	if err := tx.QueryRow(ctx, capacityCountQuery, q, p.PersonID).Scan(&resp.Total); err != nil {
		serverError(w, "capacity count", err)
		return
	}

	rows, err := tx.Query(ctx, capacityQuery, p.From, p.To, q, p.PersonID, p.Limit, p.Offset)
	if err != nil {
		serverError(w, "capacity query", err)
		return
	}
	defer rows.Close()

	// Rows arrive ordered by person then week, so each person's cells line up with resp.Weeks.
	for rows.Next() {
		var (
			id        int
			name      string
			capacity  float64
			week      time.Time
			allocated float64
		)
		if err := rows.Scan(&id, &name, &capacity, &week, &allocated); err != nil {
			serverError(w, "capacity scan", err)
			return
		}
		n := len(resp.People)
		if n == 0 || resp.People[n-1].ID != id {
			resp.People = append(resp.People, personCapacity{
				ID: id, Name: name, WeeklyHours: capacity, Weeks: make([]weekCell, 0, len(weeks)),
			})
			n++
		}
		cur := &resp.People[n-1]
		// Misalignment would silently put numbers under the wrong week: treat it as a bug.
		if len(cur.Weeks) >= len(resp.Weeks) || week.Format(time.DateOnly) != resp.Weeks[len(cur.Weeks)] {
			serverError(w, "capacity alignment", fmt.Errorf("person %d: unexpected week %s at position %d", id, week.Format(time.DateOnly), len(cur.Weeks)))
			return
		}
		cur.Weeks = append(cur.Weeks, weekCell{Allocated: allocated, Capacity: capacity})
	}
	if err := rows.Err(); err != nil {
		serverError(w, "capacity rows", err)
		return
	}
	rows.Close()
	if err := tx.Commit(ctx); err != nil {
		serverError(w, "capacity commit", err)
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// serverError logs the real error and returns a generic 500 body.
func serverError(w http.ResponseWriter, what string, err error) {
	log.Printf("%s: %v", what, err)
	writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "internal server error"})
}
