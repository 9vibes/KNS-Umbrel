# TrailSpotr 4×4 for Umbrel

Install **TrailSpotr** from the KUNAS community store on an x86-64 Umbrel. If you already have Fieldbook, update it in place and reload your browser. Keep your existing username or email and password. The app ID, storage directory and port stay the same, so your trails, drives and photos stay in place. Keep using the same address for any pending uploads and local drafts.

![TrailSpotr sign-in screen](sign-in.png)

## First installation

1. Open TrailSpotr’s settings in Umbrel and copy the **default app password**. Keep it private. The Umbrel dashboard uses a separate password.
2. Open TrailSpotr over trusted HTTPS and paste the app password. Choose **Continue**.
3. Save your generated username, enter your email, then choose and confirm a unique password. Use at least 15 characters and at most 72 UTF-8 bytes. A long passphrase from a password manager works well.
4. Select **Save password and sign in**. You can change your username later in **Settings → Account**.

The setup step expires ten minutes after verification. Start over if the server restarts before you finish. After setup, the default password shown by Umbrel no longer works. It cannot recover an account. Existing installations with users skip setup.

![TrailSpotr first launch](setup.png)

## Access and privacy

There is no guest mode or public registration. A driver can still create a read-only link to a specific trail. Anyone who has that link and can reach the app can open the shared trail until the driver revokes it.

Keep the Umbrel dashboard private. Use a TLS reverse proxy for public access, redirect HTTP to HTTPS at the edge, and expose only the app through the proxy. Keep Umbrel login protection enabled when possible. Apply request limits at the edge. The app limits failed attempts per network peer, and a reverse proxy may represent several drivers. Check existing accounts and shared links before opening access to the internet.

Password reset email requires working mail delivery and the correct public URL. Keep a backup of your app data and a copy of the final password in a password manager.

## Account and appearance

On wide screens the mountain scene appears on the left and the form on the right. Phones show the form alone.

If you have trouble signing in on a phone, open TrailSpotr directly from Umbrel in your usual browser. Use your TrailSpotr account. If autofill offers a different app’s password, type your TrailSpotr username and password. Email capitalization is ignored for a unique match. If you have two accounts with addresses that differ only by case, use the username or exact address.

When a browser drops the sign-in cookie, TrailSpotr verifies the same account again and keeps the sign-in in the open tab. You can leave Brave Shields on. With this temporary session, **Remember me** cannot keep you signed in after you close or reload the tab. Sign in again with the same account to see your saved trails. Keep the tab open while recording.

If you see a session warning, open TrailSpotr in a fresh tab at the same address. Keep site data intact while you have pending uploads or drafts. If your browser also blocks device storage, offline saves may be unavailable.

Use the sun or moon to switch themes. Your browser remembers this choice. Tap your initial at the top right for **User profile**, **Settings** or **Sign out**. User profile shows your trail and drive counts and pending uploads. The green dot means your browser reports a network connection. Check the upload list for sync status.

![TrailSpotr home](home.png)

## Settings

Open your avatar menu and choose **Settings**.

- **Account** lets you edit your username, email or password. Enter your current password to change the email address or password. The server may send a verification message to a new address.
- **Maps & units** switches distances and elevations between metric and imperial. Units sync with your TrailSpotr account.
- **Trail data** handles GPX transfers for your own saved Trails.

### Custom map sources

1. Under **Maps & units**, select **Add tiles** for a base map or **Add shader** for a transparent hillshade overlay.
2. For MapTiler, paste the hosted style link into **Tile URL or MapTiler style URL**. For example, use `https://api.maptiler.com/maps/satellite-v4/style.json` and enter your browser key. TrailSpotr suggests a name and separates a key included in a pasted link. It uses the [matching 256 px raster tiles](https://docs.maptiler.com/cloud/api/maps/) and adds attribution. Choose a style available as raster tiles on your plan.
3. For other providers, give the source a name and paste the HTTPS raster XYZ template with the placeholders `{z}`, `{x}` and `{y}`. For a keyed service, put `{key}` in the path or query where the provider expects it and use the separate **API key** field. Add the required attribution. For hillshade, set the shading strength.
4. Save the source and open **Map → Layers**. Choose a base map, then an optional overlay. Confirm the provider before enabling it. Tap the active overlay to turn it off. **Local grid** disables all online tiles.

Use a key intended for browser maps. The browser contacts the selected providers directly with tile coordinates and their respective keys. Layer definitions stay in this browser under your TrailSpotr account. Keys stay in tab storage unless you select **Remember key in this browser**, which saves them in local storage. Avoid remembering keys on a shared device. To remove a source and its stored key, use **Edit → Remove**.

![Map layers and units in Settings](settings.png)

### Move GPX files

**Export ZIP** downloads a separate GPX for each saved trail. If two trails have the same name, TrailSpotr adds a number. Review the count and any skipped tracks before relying on the archive. **Download ZIP** lets you save the result again. Drives, photos, comments and edits stored outside the GPX stay in TrailSpotr. Use an Umbrel data backup to preserve the entire app.

Use **Choose files** to select several GPX files or a ZIP, then **Import**. Allow up to 12 MB per GPX and 256 MB per ZIP. Imports create private trails. Reimporting saved files can create additional copies. Review skipped files and use **User profile** to check pending uploads. If Safari needs a connection to read a local file, leave the tab open while you reconnect.

![Importing and exporting GPX files from Trail data](trail-data.png)

## Routing and offline guidance

![Regional routing settings in TrailSpotr](routing.png)

In **Settings → Routing**, choose a routing server for this account on this device.

- **LOCAL** is the default. Download a region to calculate routes on your own server. You can switch back to LOCAL without downloading your regions again.
- **Public server** works without a region download. Use the prefilled https://valhalla1.openstreetmap.de address or enter a trusted HTTPS Valhalla base URL. Public routing never falls back to LOCAL. **Test connection** requests [server status](https://valhalla.github.io/valhalla/api/status/) without sending coordinates. Choose **Use server** to enable routing. The provider must allow browser requests (CORS) to its route and trace_route endpoints. Use a hostname without embedded credentials, API keys or query parameters. Check the provider’s terms and limits. Some servers disable status or matching.
- Your browser contacts the selected public server directly. The provider sees your IP, the app origin and any points sent for planning, directions or navigation. Rerouting and **Drive to start** can send current GPS positions. TrailSpotr omits cookies, login tokens, names and photos. **Match trails for estimates** starts off. Enabling it lets opening an untimed trail send its points automatically. With it off, estimated times use a planning speed or already prepared directions.
- A provider failure leaves your original track intact. No other server is contacted as a fallback. Changing servers clears saved turn lists for this tab.

Open **Settings → Routing** to enable routing on this device. Use the sliders in **Plan → Draw trail** to open the same settings. Pick **Freehand**, **Road** or **Off-road** for each leg. Off-road favors mapped vehicle tracks. Check actual access, closures and conditions. A route never grants permission to drive a road. Undo removes one tap and its entire generated leg. In the saved trail editor, choose **Extend** to add a routed leg to the current segment.

Choose **Build speed** before installing or updating a region. Auto targets half the available CPUs. Fast targets three quarters, up to 16 threads. Light limits the build to two. The server checks memory and CPU availability again when building starts and can lower the thread count. Some build stages run sequentially. The download shows average transfer speed and depends on the connection to Geofabrik. Once TrailSpotr has a saved file version, it checks for changes before repeating a download or build. Existing installations get that version information the next time the region updates.

Use **Drive to start** for the selected direction of travel. **Get directions** checks the current single-segment track against the road network before offering a turn list and ETA. Multi-segment, long or poorly matched tracks retain original track guidance. Automatic rerouting is optional. A temporary dashed green line can lead back to the original trail. Rejoining the trail clears that overlay. The original GPX stays intact.

Each signed-in account has its own downloads on Umbrel. The pinned [Valhalla engine](https://github.com/valhalla/valhalla/tree/3.9.3) builds one network from selected [Geofabrik extracts](https://download.geofabrik.de/) with data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The app serves routing requests through its existing authenticated API. Geofabrik sees your chosen region and server IP. With Umbrel selected, route calculations stay inside TrailSpotr. Adding, updating and removing regions rebuilds the network. Keep free space for a second copy during a rebuild. Only one build runs at a time. The previous network remains available until the replacement is ready. Interrupted or cancelled downloads do not replace it.

**Keep directions in this tab** retains up to six prepared routes in session storage when available. To use guidance away from Umbrel, open the trail, check that the turn list is ready, and keep this tab open with the screen awake. Signing out removes those directions. New routes and automatic rerouting require a connection to the selected routing server. Regional routing data does not include offline background map tiles. **Local grid** works without a tile service.

Download up to 12 regions per account within the combined limit of 3 GiB of source extracts. Combined builds include adjacent regions for cross-border routes. Size estimates include rebuild space. Large networks can take substantial time, RAM and additional disk space. Start with a single state. For the lowest impact on a busy Umbrel, run builds when the server is otherwise idle. Cancel a download or build in **Settings → Routing**. The install does not download any regions automatically.

The routing service checks up to 99 km of a single continuous GPX track for matching turns. A route can miss a track or match a nearby road, especially in areas with incomplete mapping. Check your intended route, surface, gates and access restrictions. The route calculation has no live information about closures or road conditions. Custom maps and elevation providers remain separate. New plans and imported GPX files continue to work without Valhalla.

## Search on Map or Plan

Tap the search bar or press **/** on a keyboard. The search bar hides and its shortcut turns off while you navigate a trail or drive to the trailhead. Choose **End navigation** to bring search back. Use arrow keys and Enter to select a result. Escape closes search. Type the name of a saved trail to open its details in Map, or enter coordinates in either format.

| Format | Example |
| --- | --- |
| Decimal latitude, longitude | `38.573, -109.55` |
| Degrees, minutes and seconds | `38°34′22.8″N 109°33′00″W` |

Both examples lead to the same point in Moab, Utah. For decimal pairs, enter latitude first and use negative numbers for south and west. You can also use hemisphere letters. The map displays latitudes through approximately 85.05° north and south.

Tap a result to place a temporary pin. **Start here** begins a new route in Plan. **Add point** adds the exact location to your current drawing. Use **×** to clear the pin. The arrow on the floating route panel collapses or expands it.

Coordinate conversion and saved trail matching happen locally. Only **Search places online** sends your typed text through the TrailSpotr server to OpenStreetMap. Keep private information out of online searches. Online map layers request tiles separately.


## Browse and follow a trail

**Map** opens with a full view of your saved trails. Select a line to open its panels. Use **×** to close them. To view a recording that you haven't promoted, open the drive and tap **View on map**. **Fit trails** frames them together. Open **View on map** from a trail or tap its line or starting point on Map. Use **Trails** to choose by name when lines overlap. Desktop screens show trail details on the left and segments and waypoint photos on the right. On desktop, the map controls sit at the bottom between the two panels. Choose **Layers** to open the menu above them. On phones, **Fit trails**, **Zoom in** and **Zoom out** are stacked below the compass on the right. Scroll through one panel with **Navigate** always in reach.


- The header shows the selected trail and its location. TrailSpotr uses the saved cover, then the first waypoint photo if available, then a mountain illustration.
- Scroll for distance, total time, difficulty, ascent, descent, high point, surface, drivetrain and clearance. A dash means there is no recorded value. Estimated elevations are labeled.
- Move across the elevation chart or use the arrow keys to follow the route on the map. The dot shows the position along the trail. The trail details include start and finish coordinates, access information, notes, drive logs and comments.
- Tap a segment to highlight it, zoom to its bounds and explore its elevation. **Show all** restores the full trail. Navigation still follows the whole course.
- Tap **Add** to place a waypoint at the current chart position or hold the map at the desired location. Open a waypoint photo to see it full size or edit its details. Waypoint distances follow the chosen direction of travel.
- To edit your trail, open **Details** and choose **Edit trail** on the cover. Collapse the panels with the arrow or close them with **×** to return to all saved trails.
- **Details** opens the trail page. **Log & sharing** opens trail history, GPS recording, GPX export and link controls.
- Use **⇄** before starting to swap the start and finish. **Navigate** follows your position and shows the direction of the saved line, approximate distance remaining and distance from the trail. Drag to look around or tap **Recenter** to follow again.
- Navigation does not record a drive. It ends if you hide the page. The indicator uses the closest part of the track, so overlapping lines, crossings and poor GPS reception can affect progress. Gaps between segments are excluded. Enable optional routing to add matched directions and temporary detours. Check conditions and access separately.
- Choose **Layers** and then **Local grid** to display tracks without online map requests. Street and topo providers receive your IP address and the viewed area when you enable online layers.

## Follow your direction of travel

1. Tap **My location** and allow location access. If TrailSpotr already has a GPS fix during recording or navigation, skip this step.
2. Tap the location arrow to enable **Heading up**. The road ahead stays at the top and your recorded path appears behind you. If the phone does not provide a heading, TrailSpotr waits for enough movement to estimate it from successive GPS positions. The map holds its last direction while stopped.
3. Tap the location arrow again to return to **North up**. You can also tap the center of the compass. The red needle always points north. Tap the red arc along the left or right edge of the compass to rotate the map 15° in that direction and switch off automatic rotation.

Heading is calculated on your device. It follows travel, so turning the phone in your hand will not change the map. Dragging the map leaves heading mode. Rotating or resetting the map does not end a recording.

## Find a trail or drive

Use the sidebar on **Trails** or **Drives**, or tap **Filters** on your phone. Search by name or conditions. The search on Drives also checks drive notes. Filter both collections by difficulty, surface, distance, ascent and photos. Trails also has source and activity filters. Choose more than one surface to match any of them. Sort by date, name, distance or ascent. Select **Reset** to clear the current page’s filters and search. The other page keeps its selections. Map still shows all saved trails.

![Trail filters and example results](filters.png)

## Explore trail details

Open **Trails** and tap a saved trail. Use **Add cover** to choose a title image. Tap **View on map** to open the trail on the main map.

Under the name, TrailSpotr shows the trail’s saved location or looks up the start of the track on your Umbrel. No outside service receives the coordinates for this lookup. A label beginning with **Near** gives the closest town in the local index within 35 km. If a place is unavailable, TrailSpotr shows the start coordinates when known.

The summary adds **Difficulty**, **Total time** and **Drivetrain**. Difficulty and drivetrain come from the saved trail. Total time adds the recorded durations of all GPX segments, excluding gaps between segments. Selecting a segment changes the distance and elevations while the three trail-wide values stay visible.

When a trail has no elapsed time, look for **Est. time** on the details page and map. With routing enabled, TrailSpotr checks saved directions or tries to match the trail on Umbrel. Public matching for estimates requires separate opt-in. Long trails are checked in sections of up to 25 km, with a maximum of eight sections. A partial or divergent match falls back to a planning estimate for the whole trail. Turn guidance still has its own distance and segment limits.

Tap the speed below the estimate to change **Settings → Routing → Planning speed**. The fallback divides trail distance by your assumed moving speed, initially 10 mph (16.1 km/h). It also works offline or when routing is off. Neither estimate includes stops or predicts trail conditions. Recorded GPS durations take priority. A drive with no usable timing keeps a dash. Estimates never change your GPX.

Place names use [U.S. Census Bureau boundaries](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) and adapted [GeoNames](https://www.geonames.org/export/) data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [offline place data](source/fieldbook-places/README.md) for coverage and rebuild instructions.

![Trail details with a sample route and elevation profile](detail.png)

Slide a finger across **Elevation** or move your mouse over the chart. The blue dot follows that distance on the overview map. Select a segment to focus the map and see its distance, ascent, descent and high point. Gaps between segments contribute no distance or climb.

When GPX heights are missing, TrailSpotr estimates the profile from [NOAA ETOPO1](https://www.ncei.noaa.gov/products/etopo-global-relief-model) on your Umbrel. It also treats an all-zero track as missing heights. The grid is coarse and may miss short climbs. TrailSpotr keeps measured samples on tracks with recorded relief. Estimates appear in the chart and statistics and leave the source file intact.

For a closer look, tap **Improve detail** and confirm. Umbrel requests [Mapzen terrain tiles on AWS](https://registry.opendata.aws/terrain-tiles/) for the trail area. Amazon S3 sees the approximate area and the server IP. Your GPX, photos and account stay on Umbrel. After reloading, the local profile is the default again. Very long routes or areas outside coverage may lack detail. See [data credits](source/ui/terrain-credits.txt) and [grid build instructions](source/fieldbook-terrain/README.md).

### Add or change a waypoint

Press and hold on **Map** or the overview in a trail’s details. If you have several trails on Map, choose the one that should get the pin. Stop navigation before adding a waypoint. You can also select a location on the elevation chart and tap **Add point**. Give the pin a name, choose an icon and tap **Save waypoint**. A photo is optional.

Tap **Edit** beside a waypoint or tap its pin. For a photo pin, choose **Edit waypoint** in the photo viewer. Move the pin, rename it, change the icon, or add, replace or remove a photo. Tap **Save changes** to keep your edits. To remove the waypoint, tap **Delete** and confirm.

TrailSpotr remembers edits and deletions of imported waypoints separately from the original GPX. When you save a new route line, TrailSpotr omits replaced and deleted GPX pins from the new file so they stay hidden. If a waypoint changed on another device, open your profile to discard the conflicting local change and reload the saved version.

### Place a pin from a photo

1. Under **Waypoints**, tap **Add point** and choose **Add a photo**. TrailSpotr reads the photo’s GPS on your device and moves the pin to that location. If the photo has no usable GPS, the pin starts at the blue dot you selected on the elevation chart.
2. Check the coordinates. Tap the map or drag the pin to adjust it. **Trail point** moves the pin back to the chart position. **Photo GPS** returns it to the photo location. A warning appears more than 150 m from the trail. You can still save an off-trail waypoint.
3. Name the waypoint. Tap the icon to choose a symbol or search for one. Try “camp”, “water crossing” or “4x4”.
4. Tap **Save waypoint**. Tap the photo pin on the overview or full map to open it.


TrailSpotr saves the final pin, name, icon and a resized JPEG without the original camera metadata. The original file stays on your device. The selected location can reveal where a photo was taken. Check the pin and your trail’s sharing settings before saving. Online map layers request tiles for the visible area. Use **Local grid** to keep the area private from tile providers.

To leave a note about the trail, write it under **Comments** and tap **Post**. Pending saves retry when you reconnect with the same account and browser. If your phone cannot open a photo offline, keep the photo editor open until the preview loads on reconnect, then save it.

## Plan a trail

Open **Plan** and choose **Draw trail** or **Import GPX**. Use the search bar for exact coordinates or tap the crosshair for your current position. When drawing, tap two or more points, undo any mistakes and tap **Finish**. Freehand connects taps with straight lines. Road and Off-road can follow the mapped network in downloaded regions. Review the surface, difficulty and access information before saving privately. You can browse saved trails on Map while an unfinished drawing stays in Plan.

## Edit a saved trail

Open a trail in **Trails** or choose **Details** on the expanded map. Tap **Edit trail** on the cover to open the editor in Plan. Only the account that saved the trail can edit it. Shared links are read-only. Select **Details → Download current GPX** before changing the line if you want a backup.


- **Route** lets you choose a segment. Drag a white handle, or tap the line and then the new position. Zoom in for more handles. **Insert** adds a point to the nearest leg and **Extend** continues from the segment end. Select a point to delete it. Undo and redo work across segments.
- **Details** changes the name, difficulty, drivetrain, surface, clearance and notes. Add or change the cover here.
- **Waypoints** opens existing pins for editing. Tap the map to place a new one. You can add a photo, move the pin, choose an icon or delete the waypoint.

**Save changes** updates the original trail. A details-only edit leaves the GPX untouched. Changing the route replaces its GPX and keeps the trail ID, drive logs, visibility, photos and comments. Cover and waypoint actions save separately and stay saved if you cancel route edits.

Open your trail while connected. If you lose the connection, save and reconnect in the same browser and account to sync. If another device has updated the trail, check pending changes in your profile. Export any pending GPX before discarding a conflicting change.

## Recover a pending GPX

**After upgrading from 0.5.0, sign in to TrailSpotr once more.** TrailSpotr now uses its own sign-in and search cookie names so that running Wanderer on another port of the same Umbrel does not replace your login.

Keep your original GPX and the browser data on the device you used to import it. Open TrailSpotr at the same address, sign in with the same driver account and tap your initial. A ring around it means an upload is pending.

- Check **Trails** first. A previous retry may already have saved the trail.
- If your session expired, choose **Sign in again** and use the same driver account. TrailSpotr retries your pending uploads automatically.
- If your GPX is pending, **Export GPX** saves a local copy of the original track. **Retry uploads** uses the original upload keys. Reopening TrailSpotr while connected also retries pending uploads.
- If the trail is missing from both places, import your original GPX again in **Plan**. An older version could skip a new file when retrying an unrelated upload.
- Check the reason beside a failed upload. A different track can be saved while the first one is pending, even if both files have the same name. Changing a trail's details creates a separate submission.

## My drives

**Drives** shows GPS rides recorded with your TrailSpotr account. Open a recording to see its cover, location, time, distance, difficulty, drivetrain, elevation, segments, waypoints and comments. **Edit drive** on the cover changes the details and waypoints while keeping your recorded line intact.


- Tap **Promote to trail** to create a private, editable trail with the GPS track, details, cover and waypoints. Your original stays in Drives with its own comments and history. No sharing link is created. **View trail** reopens that same copy.
- Tap **Export GPX** to download a track. GPX files can include exact coordinates and timestamps. To save one you received from another driver, use **Plan → Import GPX**. Imported and drawn routes appear in **Trails**.
- Open **Trail log & sharing** on a trail to record a guided ride or add dated notes and photos. Guided rides appear in Drives and link back from the trail log. Older log attachments remain in **Trail history** because the previous log allowed both recordings and uploaded files.

## Record a drive on your phone

Open TrailSpotr using an HTTPS address trusted by your phone. If you used HTTP previously, reconnect there first to finish any pending uploads. The server account stays the same. Browser queues and drafts are specific to each address and browser.

- **Drives → Record GPS** starts a new recording. To record a drive on an existing trail, select it on Map and choose **Details → Trail log & sharing → Record GPS for this trail**. The planned path appears as a dashed blue line.
- Allow location access. The recorder waits for an accuracy estimate of 50 m or better. It skips movement below 4 m and separates pauses or gaps over 90 seconds. A segment needs at least two points to be saved.
- Keep the recorder visible and the screen awake. Switching away pauses recording. Use **Drives → Resume drive** to reopen a draft and tap **Resume** to continue. Signed-in drafts are stored locally in this browser until discarded or queued. Use a private device.
- Tap **Finish**, review the track, then tap **Save private drive**. If disconnected, reconnect to Umbrel using the same address and driver account. Check the pending count in your profile before clearing browser data. Load TrailSpotr and your planned route before leaving coverage. There are no downloaded offline map packs.

## Storage and updates

Update in place to keep existing TrailSpotr accounts and records. The app does not copy records from independent test servers. Export GPX routes from the original app before moving them. GPX alone does not migrate drive logs or photos.

Back up the entire app data directory while stopped, including keys.json, records, uploads and the search index. Restore them together. Web requests pass through Umbrel's proxy. The database and search engine listen only on loopback inside the container. The one-time setup container sets ownership of the data directory. The running app uses UID 1000.

## Source and license

TrailSpotr modifies [Wanderer](https://github.com/open-wanderer/wanderer/tree/c036070b21fc73bf98dc8fac1dfea164a35b3836) under [AGPL-3.0](LICENSE). See the [interface and map credits](FIELDBOOK-UI.md) for OpenStreetMap attribution. The source directory includes the patches against that revision, additional assets, startup code and build instructions. [Meilisearch 1.36.0](https://github.com/meilisearch/meilisearch/releases/tag/v1.36.0) runs as a separate process.

From this directory in a fresh checkout on Linux AMD64 with Git and Docker, run the following to recreate and test the package using a disposable Docker host.

```sh
sh source/prepare.sh
docker build -t ghcr.io/9vibes/kunas-fieldbook:0.16.3 source/context
bash source/smoke.sh
```

The [build workflow](../.github/workflows/fieldbook.yml) checks terrain access, in-place GPX edits, stale saves, elevation calculations, startup, private GPX import, photo GPS, waypoint icons, edits and deletions, GPX overrides, covers, comments, retries and restart before publishing. Store installs pull the image pinned in docker-compose.yml.

## TrailSpotr releases and recovery

Develop on `development`. Push the tested commit to `master` by fast-forward only. Development runs the package and upgrade checks but cannot publish an image or update the store. On master, the release workflow calculates the next patch version from the manifest, builds and tests the candidate, verifies the registry digest, and commits both image pins, the manifest and build example together. For a minor release or custom notes, add `kunas-fieldbook/next-release.txt` with the next version on line one and notes below. The release commit removes the file. Fast-forward development to the release commit before the next change. Never force-push if another change lands during the build.

Before upgrading, finish syncing queued drives and stop TrailSpotr. Back up the **entire** app data directory including `keys.json`, `records`, media, uploads, search and routing data together. Keep this backup private. GPX export alone cannot restore an account or its photos. Verify the backup on an isolated instance before upgrading. After upgrade, sign in and compare trail counts, GPX downloads, photos and specifications with the originals.

To roll back, stop the new version, retain its data separately, restore the untouched pre-upgrade backup to a clean data directory with original permissions and run the matching older image. Do not point an old image at a migrated database. Changes since backup must be reconciled separately. CI exercises this on disposable volumes with the pinned 0.15.2 image, not on your installed data.
