package main

import (
	"net/url"
	"testing"
)

func TestParseCapacityParams(t *testing.T) {
	tests := []struct {
		name     string
		query    string
		wantFrom string
		wantTo   string
		wantErr  bool
	}{
		{"widens to Monday and Sunday", "from=2026-01-07&to=2026-01-14", "2026-01-05", "2026-01-18", false},
		{"widens across a year boundary", "from=2025-12-31&to=2026-01-02", "2025-12-29", "2026-01-04", false},
		{"Sunday stays in its own week", "from=2026-01-04&to=2026-01-04", "2025-12-29", "2026-01-04", false},
		{"Monday to Sunday is unchanged", "from=2026-01-05&to=2026-01-11", "2026-01-05", "2026-01-11", false},
		{"exactly 105 weeks after widening", "from=2026-01-05&to=2028-01-09", "2026-01-05", "2028-01-09", false},
		{"106 weeks after widening", "from=2026-01-05&to=2028-01-10", "", "", true},
		{"from after to", "from=2026-01-10&to=2026-01-09", "", "", true},
		{"missing from", "to=2026-01-09", "", "", true},
		{"missing to", "from=2026-01-09", "", "", true},
		{"bad date format", "from=09-01-2026&to=2026-01-10", "", "", true},
		{"impossible date", "from=2026-02-30&to=2026-03-10", "", "", true},
		{"limit zero", "from=2026-01-05&to=2026-01-11&limit=0", "", "", true},
		{"limit too big", "from=2026-01-05&to=2026-01-11&limit=501", "", "", true},
		{"limit not a number", "from=2026-01-05&to=2026-01-11&limit=abc", "", "", true},
		{"negative offset", "from=2026-01-05&to=2026-01-11&offset=-1", "", "", true},
		{"offset not a number", "from=2026-01-05&to=2026-01-11&offset=x", "", "", true},
		{"person_id zero", "from=2026-01-05&to=2026-01-11&person_id=0", "", "", true},
		{"person_id not a number", "from=2026-01-05&to=2026-01-11&person_id=a", "", "", true},
		{"valid optional params", "from=2026-01-05&to=2026-01-11&limit=500&offset=10&person_id=3&q=ana", "2026-01-05", "2026-01-11", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			q, err := url.ParseQuery(tt.query)
			if err != nil {
				t.Fatal(err)
			}
			p, err := parseCapacityParams(q)
			if tt.wantErr {
				if err == nil {
					t.Fatalf("expected an error, got from=%s to=%s", p.From.Format("2006-01-02"), p.To.Format("2006-01-02"))
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got := p.From.Format("2006-01-02"); got != tt.wantFrom {
				t.Errorf("from = %s, want %s", got, tt.wantFrom)
			}
			if got := p.To.Format("2006-01-02"); got != tt.wantTo {
				t.Errorf("to = %s, want %s", got, tt.wantTo)
			}
		})
	}
}

func TestParseCapacityParamsDefaultsAndWeeks(t *testing.T) {
	q, _ := url.Parse("?from=2025-12-31&to=2026-01-14")
	p, err := parseCapacityParams(q.Query())
	if err != nil {
		t.Fatal(err)
	}
	if p.Limit != 100 || p.Offset != 0 || p.PersonID != nil || p.Q != "" {
		t.Errorf("unexpected defaults: %+v", p)
	}
	weeks := p.weeks()
	want := []string{"2025-12-29", "2026-01-05", "2026-01-12"}
	if len(weeks) != len(want) {
		t.Fatalf("got %d weeks, want %d", len(weeks), len(want))
	}
	for i, w := range weeks {
		if got := w.Format("2006-01-02"); got != want[i] {
			t.Errorf("week %d = %s, want %s", i, got, want[i])
		}
	}
}

func TestLikeEscaper(t *testing.T) {
	if got := likeEscaper.Replace(`50%_a\b`); got != `50\%\_a\\b` {
		t.Errorf("got %q", got)
	}
}
