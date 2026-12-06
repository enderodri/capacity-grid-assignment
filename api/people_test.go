package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestDecodeUpdateBody(t *testing.T) {
	tests := []struct {
		name       string
		body       string
		maxBytes   int64
		wantStatus int
		wantHours  float64
	}{
		{"valid", `{"weekly_hours": 32}`, 1 << 10, 0, 32},
		{"valid with trailing whitespace", "{\"weekly_hours\": 8}\n  ", 1 << 10, 0, 8},
		{"trailing object", `{"weekly_hours":1}{}`, 1 << 10, http.StatusBadRequest, 0},
		{"trailing garbage", `{"weekly_hours":1} x`, 1 << 10, http.StatusBadRequest, 0},
		{"unknown field", `{"weekly_hours":1,"name":"x"}`, 1 << 10, http.StatusBadRequest, 0},
		{"not json", `nope`, 1 << 10, http.StatusBadRequest, 0},
		{"empty body", ``, 1 << 10, http.StatusBadRequest, 0},
		{"too large", `{"weekly_hours":1,"pad":"` + strings.Repeat("x", 2000) + `"}`, 1 << 10, http.StatusRequestEntityTooLarge, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// Same limit mechanics as the handler: MaxBytesReader reports *http.MaxBytesError.
			r := http.MaxBytesReader(nil, readCloser{strings.NewReader(tt.body)}, tt.maxBytes)
			dec := json.NewDecoder(r)
			dec.DisallowUnknownFields()
			var req updatePersonRequest
			status, _ := decodeUpdateBody(dec, &req)
			if status != tt.wantStatus {
				t.Fatalf("status = %d, want %d", status, tt.wantStatus)
			}
			if status == 0 && (req.WeeklyHours == nil || *req.WeeklyHours != tt.wantHours) {
				t.Fatalf("weekly_hours = %v, want %v", req.WeeklyHours, tt.wantHours)
			}
		})
	}
}

type readCloser struct{ *strings.Reader }

func (readCloser) Close() error { return nil }
