package migrations

import (
	"fmt"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"

	"pocketbase/offroad"
)

func init() { m.Register(addOffroad, removeOffroad) }

func addOffroad(app core.App) error {
	c, err := app.FindCollectionByNameOrId("trails")
	if err != nil {
		return err
	}
	for k := range (offroad.Specs{}).Columns() {
		if c.Fields.GetByName(k) != nil {
			return fmt.Errorf("trails.%s already exists", k)
		}
	}
	zero := types.Pointer(0.0)
	c.Fields.Add(
		&core.NumberField{Name: "or_difficulty", Hidden: true, OnlyInt: true, Min: zero, Max: types.Pointer(10.0)},
		&core.NumberField{Name: "or_clearance_in", Hidden: true, Min: zero},
		&core.BoolField{Name: "or_has_clearance", Hidden: true},
		&core.NumberField{Name: "or_segment", Hidden: true, OnlyInt: true, Min: zero},
		&core.SelectField{Name: "or_drivetrain", Hidden: true, MaxSelect: 1, Values: []string{"2WD", "AWD", "4WD"}},
		&core.SelectField{Name: "or_surface", Hidden: true, MaxSelect: 1, Values: []string{"Sand", "Mud", "Rock", "Gravel", "Mixed"}},
		&core.TextField{Name: "or_access_source", Hidden: true, Max: 120},
		// Calendar day, not an instant. No timezone conversion on export.
		&core.TextField{Name: "or_verified_on", Hidden: true, Max: 10, Pattern: `^\d{4}-\d{2}-\d{2}$`},
	)
	if err := app.Save(c); err != nil {
		return err
	}
	// Keyset batches and narrow writes inside the migration transaction. Never
	// re-save GPX, fire notifications, alter timestamps or rewrite descriptions.
	last := ""
	for {
		var rows []struct {
			ID          string `db:"id"`
			Description string `db:"description"`
		}
		if err := app.DB().NewQuery(`SELECT id,description FROM trails WHERE id>{:last} ORDER BY id LIMIT 200`).Bind(dbx.Params{"last": last}).All(&rows); err != nil {
			return err
		}
		if len(rows) == 0 {
			return nil
		}
		for _, row := range rows {
			last = row.ID
			if specs, ok := offroad.Legacy(row.Description); ok {
				if _, err := app.DB().Update("trails", specs.Columns(), dbx.HashExp{"id": row.ID}).Execute(); err != nil {
					return err
				}
			}
		}
	}
}

// An explicit migration down drops only the added columns. Back up before
// down if new structured-only edits must survive; descriptions stay intact.
func removeOffroad(app core.App) error {
	c, err := app.FindCollectionByNameOrId("trails")
	if err != nil {
		return err
	}
	for name := range (offroad.Specs{}).Columns() {
		c.Fields.RemoveByName(name)
	}
	return app.Save(c)
}
