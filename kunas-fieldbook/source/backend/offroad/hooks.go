package offroad

import "github.com/pocketbase/pocketbase/core"

func Bind(app core.App) {
	app.OnRecordCreateRequest("trails").BindFunc(save)
	app.OnRecordUpdateRequest("trails").BindFunc(save)
	// The normal trail view rule gates this projection, including on replay.
	app.OnRecordEnrich("trails").BindFunc(func(e *core.RecordEnrichEvent) error {
		if err := e.Next(); err != nil {
			return err
		}
		// Don't serialize internal upload receipts or GPX hook markers.
		for k := range e.Record.CustomData() {
			e.Record.Hide(k)
		}
		e.Record.Set("offroad", read(e.Record))
		e.Record.Unhide("offroad").WithCustomData(true)
		return nil
	})
}

func save(e *core.RecordRequestEvent) error {
	info, err := e.RequestInfo()
	if err != nil {
		return err
	}
	for k := range (Specs{}).Columns() {
		if _, ok := info.Body[k]; ok {
			return e.BadRequestError("Use offroad to set trail specifications", nil)
		}
	}
	r := e.Record
	var specs Specs
	if raw, ok := info.Body["offroad"]; ok {
		author := r.GetString("author")
		if !r.IsNew() {
			author = r.Original().GetString("author")
		}
		if !e.HasSuperuserAuth() {
			actor, err := e.App.FindRecordById("activitypub_actors", author)
			if err != nil || e.Auth == nil || e.Auth.Collection().Name != "users" || actor.GetString("user") != e.Auth.Id || author != r.GetString("author") {
				return e.ForbiddenError("Only the trail owner may edit specifications", nil)
			}
		}
		specs, err = decode(raw)
		if err != nil {
			return e.BadRequestError("Invalid offroad specifications", err)
		}
	} else if r.IsNew() {
		// Support queued creates from before the upgrade. Never infer on update:
		// a legacy notes or file edit must not resurrect cleared or stale values.
		specs, _ = Legacy(r.GetString("description"))
	} else {
		return e.Next()
	}
	for k, v := range specs.Columns() {
		r.Set(k, v)
	}
	return e.Next()
}
