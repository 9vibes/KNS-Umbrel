package migrations

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
	"pocketbase/offroad"
)

const recorded = "Recorded GPS\r\nSegment 2 • Rock\r\nDifficulty 7/10 • Clearance 9.5 in\r\nDrivetrain: 4WD\r\nAccess: Forest &amp; Park • 2024-02-29\r\nKeep these notes."

func TestOffroadLegacy(t *testing.T) {
	for _, bad := range []string{"Notes\n" + recorded, recorded + "\nDifficulty 3/10 • Clearance unknown", strings.Replace(recorded, "2024", "2023", 1), strings.Replace(recorded, "7/10", "11/10", 1), strings.Replace(recorded, "Segment 2", "Segment 0", 1), strings.Replace(recorded, "Forest", "Forest • Land", 1)} {
		if _, ok := offroad.Legacy(bad); ok {
			t.Errorf("inferred from %q", bad)
		}
	}
	for _, source := range []string{"Imported GPX", "Drawn route", "From drive", "Recorded GPS"} {
		s, ok := offroad.Legacy(source + "\nSegment 1 • Unknown\nDifficulty unknown • Clearance unknown\nDrivetrain: Unknown\nAccess: unverified • date unknown")
		if !ok || s != (offroad.Specs{Segment: 1}) {
			t.Fatal(source, s)
		}
	}
}

func TestOffroadPersistence(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(app.Bootstrap())
	defer app.ResetBootstrapState()
	users, err := app.FindCollectionByNameOrId("users")
	must(err)
	makeUser := func(email string) (string, string) {
		u := core.NewRecord(users)
		u.SetEmail(email)
		u.SetPassword("secret-long-password")
		must(app.Save(u))
		token, err := u.NewAuthToken()
		must(err)
		return u.Id, token
	}
	uid, token := makeUser("owner@example.com")
	_, other := makeUser("other@example.com")
	actors := core.NewBaseCollection("activitypub_actors")
	actors.Fields.Add(&core.RelationField{Name: "user", CollectionId: users.Id, MaxSelect: 1})
	must(app.Save(actors))
	actor := core.NewRecord(actors)
	actor.Set("user", uid)
	must(app.Save(actor))
	trails := core.NewBaseCollection("trails")
	trails.Fields.Add(&core.RelationField{Name: "author", CollectionId: actors.Id, MaxSelect: 1}, &core.TextField{Name: "description"}, &core.TextField{Name: "difficulty"})
	owner := types.Pointer("author.user = @request.auth.id")
	trails.ViewRule = owner
	trails.ListRule = owner
	trails.CreateRule = owner
	// Simulate a collaborator who may edit notes, but not owner specs.
	trails.UpdateRule = types.Pointer(`@request.auth.id != ""`)
	must(app.Save(trails))
	old := core.NewRecord(trails)
	old.Set("author", actor.Id)
	old.Set("description", recorded)
	old.Set("difficulty", "easy")
	must(app.Save(old))
	must(app.RunInTransaction(addOffroad))
	must(app.RunInTransaction(addLockers))
	offroad.Bind(app)
	router, err := apis.NewRouter(app)
	must(err)
	mux, err := router.BuildMux()
	must(err)
	send := func(method, path, auth, body, content string, status int) map[string]any {
		t.Helper()
		req := httptest.NewRequest(method, "/api/collections/trails/records"+path, strings.NewReader(body))
		req.Header.Set("Authorization", auth)
		req.Header.Set("Content-Type", content)
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s: %d %s", path, res.Code, res.Body.String())
		}
		var data map[string]any
		must(json.Unmarshal(res.Body.Bytes(), &data))
		return data
	}
	const j = "application/json"
	path := "/" + old.Id
	send("GET", path, other, "", j, 404)
	got := send("GET", path+"?fields=id,description,difficulty,offroad", token, "", j, 200)
	spec := got["offroad"].(map[string]any)
	if got["description"] != recorded || got["difficulty"] != "easy" || spec["difficulty"] != 7.0 || spec["verifiedOn"] != "2024-02-29" || spec["accessSource"] != "Forest & Park" || spec["clearanceIn"] != 9.5 || spec["segment"] != 2.0 || spec["drivetrain"] != "4WD" || spec["surface"] != "Rock" {
		t.Fatal(got)
	}
	send("PATCH", path, other, `{"offroad":{}}`, j, 403)
	// PocketBase strips hidden modifiers before the request hook.
	got = send("PATCH", path, token, `{"or_segment+":1}`, j, 200)
	if got["offroad"].(map[string]any)["segment"] != 2.0 {
		t.Fatal(got)
	}
	for _, bad := range []string{`{"offroad":{"difficulty":0}}`, `{"offroad":{"clearanceIn":-1}}`, `{"offroad":{"segment":1.5}}`, `{"offroad":{"verifiedOn":"2026-02-29"}}`, `{"offroad":{"surface":"fake"}}`, `{"offroad":{"typo":1}}`, `{"offroad":"oops"}`} {
		send("PATCH", path, token, bad, j, 400)
	}
	got = send("PATCH", path, token, `{"offroad":{"difficulty":9,"clearanceIn":0,"segment":null}}`, j, 200)
	if got["or_difficulty"] != nil || got["description"] != recorded {
		t.Fatal(got)
	}
	got = send("PATCH", path, token, `{"description":"old client notes"}`, j, 200)
	spec = got["offroad"].(map[string]any)
	if spec["difficulty"] != 9.0 || spec["clearanceIn"] != 0.0 || len(spec) != 2 {
		t.Fatal(got)
	}
	var buf bytes.Buffer
	form := multipart.NewWriter(&buf)
	must(form.WriteField("author", actor.Id))
	must(form.WriteField("description", recorded))
	must(form.WriteField("offroad", `{"difficulty":3,"surface":"Mud","drivetrain":"4x4 Lockers"}`))
	must(form.Close())
	got = send("POST", "", token, buf.String(), form.FormDataContentType(), 200)
	if got["offroad"].(map[string]any)["difficulty"] != 3.0 || got["offroad"].(map[string]any)["drivetrain"] != "4x4 Lockers" {
		t.Fatal(got)
	}
	got = send("PATCH", "/"+got["id"].(string), token, `{"offroad":{}}`, j, 200)
	if len(got["offroad"].(map[string]any)) != 0 {
		t.Fatal(got)
	}
	// A stale legacy save cannot recreate explicitly cleared specifications.
	got = send("PATCH", "/"+got["id"].(string), token, `{"description":"Recorded GPS\nSegment 1 • Sand\nDifficulty 10/10 • Clearance 11 in\nDrivetrain: 4WD"}`, j, 200)
	if len(got["offroad"].(map[string]any)) != 0 {
		t.Fatal(got)
	}
	must(app.RunInTransaction(removeLockers))
	must(app.RunInTransaction(removeOffroad))
	row, err := app.FindRecordById("trails", old.Id)
	must(err)
	if row.Collection().Fields.GetByName("or_segment") != nil || row.GetString("description") != "old client notes" || row.GetString("author") != actor.Id {
		t.Fatal("down damaged trail")
	}
}
