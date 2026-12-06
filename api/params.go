package main

import (
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	defaultLimit = 100
	maxLimit     = 500
	maxWeeks     = 105
)

// capacityParams are the validated query parameters of GET /api/capacity.
// From is always a Monday and To always a Sunday.
type capacityParams struct {
	From     time.Time
	To       time.Time
	Limit    int
	Offset   int
	Q        string // trimmed, unescaped; empty means no filter
	PersonID *int
}

// weeks returns the Monday of every week in the widened range.
func (p capacityParams) weeks() []time.Time {
	out := []time.Time{}
	for d := p.From; !d.After(p.To); d = d.AddDate(0, 0, 7) {
		out = append(out, d)
	}
	return out
}

// parseCapacityParams validates the query string. Errors are safe to show to the client.
func parseCapacityParams(v url.Values) (capacityParams, error) {
	var p capacityParams

	from, err := parseDate(v, "from")
	if err != nil {
		return p, err
	}
	to, err := parseDate(v, "to")
	if err != nil {
		return p, err
	}
	if from.After(to) {
		return p, errors.New("from must not be after to")
	}
	// Widen to whole Monday-Sunday weeks so every cell covers a full week.
	p.From = from.AddDate(0, 0, -((int(from.Weekday()) + 6) % 7))
	p.To = to.AddDate(0, 0, (7-int(to.Weekday()))%7)
	if n := int(p.To.Sub(p.From).Hours()/24)/7 + 1; n > maxWeeks {
		return p, fmt.Errorf("range is %d weeks, the maximum is %d", n, maxWeeks)
	}

	p.Limit = defaultLimit
	if s := v.Get("limit"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 || n > maxLimit {
			return p, fmt.Errorf("limit must be an integer between 1 and %d", maxLimit)
		}
		p.Limit = n
	}
	if s := v.Get("offset"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 0 {
			return p, errors.New("offset must be a non-negative integer")
		}
		p.Offset = n
	}
	if s := v.Get("person_id"); s != "" {
		n, err := strconv.Atoi(s)
		if err != nil || n < 1 {
			return p, errors.New("person_id must be a positive integer")
		}
		p.PersonID = &n
	}
	p.Q = strings.TrimSpace(v.Get("q"))
	return p, nil
}

func parseDate(v url.Values, key string) (time.Time, error) {
	s := v.Get(key)
	if s == "" {
		return time.Time{}, fmt.Errorf("%s is required (YYYY-MM-DD)", key)
	}
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return time.Time{}, fmt.Errorf("%s must be a date in YYYY-MM-DD format", key)
	}
	return t, nil
}

// likeEscaper makes a user string literal inside an ILIKE pattern (backslash is the default escape).
var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
