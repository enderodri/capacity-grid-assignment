package main

import (
	"encoding/json"
	"errors"
	"io"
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

// decodeUpdateBody reads the single JSON object of a PATCH body. It returns a zero status on
// success; otherwise the HTTP status and message to send (413 too large, 400 bad JSON or trailing data).
func decodeUpdateBody(dec *json.Decoder, req *updatePersonRequest) (int, string) {
	err := dec.Decode(req)
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		return http.StatusRequestEntityTooLarge, "body is too large"
	}
	if err != nil {
		return http.StatusBadRequest, "body must be JSON like {\"weekly_hours\": 32}"
	}
	// Anything after the first object (a second value, garbage) is a bad request.
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		if errors.As(err, &tooBig) {
			return http.StatusRequestEntityTooLarge, "body is too large"
		}
		return http.StatusBadRequest, "body must be a single JSON object"
	}
	return 0, ""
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
	if status, msg := decodeUpdateBody(dec, &req); status != 0 {
		writeJSON(w, status, map[string]string{"error": msg})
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
