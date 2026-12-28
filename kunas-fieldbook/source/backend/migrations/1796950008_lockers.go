package migrations

import (
	"fmt"
	"slices"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() { m.Register(addLockers, removeLockers) }

func addLockers(app core.App) error    { return setLockers(app, true) }
func removeLockers(app core.App) error { return setLockers(app, false) }

func setLockers(app core.App, enable bool) error {
	c, err := app.FindCollectionByNameOrId("trails")
	if err != nil {
		return err
	}
	field, ok := c.Fields.GetByName("or_drivetrain").(*core.SelectField)
	if !ok {
		return fmt.Errorf("expected trails.or_drivetrain select field")
	}
	const lockers = "4x4 Lockers"
	i := slices.Index(field.Values, lockers)
	if enable && i < 0 {
		field.Values = append(field.Values, lockers)
	} else if !enable && i >= 0 {
		// Don't silently downgrade trails that require lockers.
		var count int
		if err := app.DB().NewQuery(`SELECT count(*) FROM trails WHERE or_drivetrain='4x4 Lockers'`).Row(&count); err != nil {
			return err
		}
		if count > 0 {
			return fmt.Errorf("cannot roll back: %d trails require lockers", count)
		}
		field.Values = slices.Delete(field.Values, i, i+1)
	} else {
		return nil
	}
	return app.Save(c)
}
