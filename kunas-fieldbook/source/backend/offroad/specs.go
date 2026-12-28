// Package offroad owns the TrailSpotr fields on trails (including recordings).
package offroad

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

// Positive integers use PocketBase's zero default for unknown. Zero inches
// is a valid measurement, so clearance has a separate presence bit.
type Specs struct {
	Difficulty int      `json:"difficulty,omitempty"`
	Clearance  *float64 `json:"clearanceIn,omitempty"`
	Drive      string   `json:"drivetrain,omitempty"`
	Surface    string   `json:"surface,omitempty"`
	Segment    int      `json:"segment,omitempty"`
	Source     string   `json:"accessSource,omitempty"`
	Verified   string   `json:"verifiedOn,omitempty"`
}

func (s Specs) Columns() dbx.Params {
	var inches float64
	if s.Clearance != nil {
		inches = *s.Clearance
	}
	return dbx.Params{
		"or_difficulty":    s.Difficulty,
		"or_clearance_in":  inches,
		"or_has_clearance": s.Clearance != nil,
		"or_drivetrain":    s.Drive,
		"or_surface":       s.Surface,
		"or_segment":       s.Segment,
		"or_access_source": s.Source,
		"or_verified_on":   s.Verified,
	}
}

func read(r *core.Record) Specs {
	s := Specs{
		Difficulty: r.GetInt("or_difficulty"),
		Drive:      r.GetString("or_drivetrain"),
		Surface:    r.GetString("or_surface"),
		Segment:    r.GetInt("or_segment"),
		Source:     r.GetString("or_access_source"),
		Verified:   r.GetString("or_verified_on"),
	}
	if r.GetBool("or_has_clearance") {
		n := r.GetFloat("or_clearance_in")
		s.Clearance = &n
	}
	return s
}

func (s Specs) valid() bool {
	if s.Difficulty < 0 || s.Difficulty > 10 || s.Segment < 0 || s.Segment > 9007199254740991 || (s.Clearance != nil && *s.Clearance < 0) {
		return false
	}
	switch s.Drive {
	case "", "2WD", "4WD", "4x4 Lockers", "AWD":
	default:
		return false
	}
	switch s.Surface {
	case "", "Mixed", "Gravel", "Rock", "Mud", "Sand":
	default:
		return false
	}
	if s.Verified != "" {
		if d, err := time.Parse(time.DateOnly, s.Verified); err != nil || d.Year() == 0 {
			return false
		}
	}
	return utf8.RuneCountInString(s.Source) <= 120 && strings.IndexFunc(s.Source, unicode.IsControl) < 0
}

// Accept the same replacement object via multipart and the JSON API. Null
// members and omitted members clear values. An omitted object is NOT a clear.
func decode(v any) (Specs, error) {
	var s Specs
	bad := errors.New("invalid offroad object")
	raw, ok := v.(string)
	if !ok {
		data, err := json.Marshal(v)
		if err != nil {
			return s, err
		}
		raw = string(data)
	}
	var fields map[string]json.RawMessage
	if len(raw) > 4096 || json.Unmarshal([]byte(raw), &fields) != nil || fields == nil {
		return s, bad
	}
	for k, value := range fields {
		var dest any
		switch k {
		case "difficulty":
			dest = &s.Difficulty
		case "clearanceIn":
			dest = &s.Clearance
		case "segment":
			dest = &s.Segment
		case "drivetrain":
			dest = &s.Drive
		case "surface":
			dest = &s.Surface
		case "accessSource":
			dest = &s.Source
		case "verifiedOn":
			dest = &s.Verified
		default:
			return s, bad
		}
		if string(value) == "null" {
			continue
		}
		if json.Unmarshal(value, dest) != nil || k == "difficulty" && s.Difficulty == 0 || k == "segment" && s.Segment == 0 {
			return s, bad
		}
	}
	s.Source = strings.TrimSpace(s.Source)
	if !s.valid() {
		return s, bad
	}
	return s, nil
}

var header = regexp.MustCompile(`^(?:Drawn route|Recorded GPS|From drive|Imported GPX)\nSegment ([1-9][0-9]*) • (Sand|Rock|Mud|Gravel|Mixed|Unknown)\nDifficulty (?:([1-9]|10)/10|unknown) • Clearance (?:([0-9]+(?:\.[0-9]+)?|\.[0-9]+) in|unknown)\nDrivetrain: (Unknown|4WD|AWD|2WD)(?:\n|$)`)
var access = regexp.MustCompile(`^Access: ([^•\r\n]+) • (date unknown|[0-9]{4}-[0-9]{2}-[0-9]{2})$`)
var repeated = regexp.MustCompile(`(?m)^(Segment |Difficulty |Drivetrain:|Access:)`)
var entities = strings.NewReplacer("&lt;", "<", "&gt;", ">", "&amp;", "&")

// Legacy only recognizes the generated header at byte zero, never prose,
// imported HTML, incomplete blocks, duplicate headers or the hiking rating.
func Legacy(description string) (Specs, bool) {
	text := strings.ReplaceAll(description, "\r\n", "\n")
	m := header.FindStringSubmatch(text)
	if m == nil {
		return Specs{}, false
	}
	var s Specs
	n, err := strconv.Atoi(m[1])
	if err != nil {
		return Specs{}, false
	}
	s.Segment = n
	if m[2] != "Unknown" {
		s.Surface = m[2]
	}
	if m[3] != "" {
		s.Difficulty, _ = strconv.Atoi(m[3])
	}
	if m[4] != "" {
		x, err := strconv.ParseFloat(m[4], 64)
		if err != nil {
			return Specs{}, false
		}
		s.Clearance = &x
	}
	if m[5] != "Unknown" {
		s.Drive = m[5]
	}
	rest := text[len(m[0]):]
	first, notes, _ := strings.Cut(rest, "\n")
	if a := access.FindStringSubmatch(first); a != nil {
		if a[1] != "unverified" {
			s.Source = entities.Replace(a[1])
		}
		if a[2] != "date unknown" {
			s.Verified = a[2]
		}
		rest = notes
	}
	if repeated.MatchString(rest) || !s.valid() {
		return Specs{}, false
	}
	return s, true
}
