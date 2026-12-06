package main

import (
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5"
)

const maxWeeklyHours = 168 // hours in a week

const updatePersonQuery = `
UPDATE people SET weekly_hours = $2
WHERE id = $1
RETURNING id, name, weekly_hours::float8`

type updatePersonRequest struct {
	WeeklyHours *float64 `json:"weekly_hours"` // pointer: tells "missing" apart from 0
}

type personResponse struct {
	ID          int     `json:"id"`
	Name        string  `json:"name"`
	WeeklyHours float64 `json:"weekly_hours"`
}

// handleUpdatePerson serves PATCH /api/people/{id} with body {"weekly_hours": n}.
func (s *server) handleUpdatePerson(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id must be a positive integer"})
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, 1<<10)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	var req updatePersonRequest
	if err := dec.Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "body must be JSON like {\"weekly_hours\": 32}"})
		return
	}
	if req.WeeklyHours == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "weekly_hours is required"})
		return
	}
	h := *req.WeeklyHours
	if math.IsNaN(h) || math.IsInf(h, 0) || h < 0 || h > maxWeeklyHours {
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": "weekly_hours must be between 0 and 168"})
		return
	}

	var out personResponse
	err = s.db.QueryRow(r.Context(), updatePersonQuery, id, h).Scan(&out.ID, &out.Name, &out.WeeklyHours)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "person not found"})
		return
	}
	if err != nil {
		serverError(w, "update person", err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
