# TrailSpotr interface

TrailSpotr uses [TREK 5.3.0](https://github.com/liketrek/TREK/tree/v5.3.0) as a visual reference. The account screen places a low-poly mountain scene on the left and the account form on the right at 1024 pixels and wider. Smaller screens use a centered wordmark and a single form. The guest action opens Home without creating an account.

Home uses raised tabs, translucent cards and a dashed planning button. Map keeps track lines visible behind floating controls. The sun and moon buttons switch the same palette on account screens, the map, forms and dialogs. A device preference sets the initial theme. TrailSpotr stores an explicit choice locally. The interface respects reduced motion and supports reduced transparency where available.

The driver view is served at /drive.html. Home, Map, Trails, Plan and Drives share one navigation bar. The private grid shows the current driver’s trails. An empty trail collection directs drivers to Plan. An empty drive journal offers GPS recording. Keep the attribution visible for any online map layer.

## Account and Settings

A fresh installation prompts for the default app password from Umbrel. Show the generated username only after a successful check. Require email, a new passphrase of at least 15 characters and confirmation before opening Home. The initial password never starts a driver session. Existing accounts see Sign In directly. Disable registration and guest browsing on the server and keep the sign-in screen open for unauthenticated deep links. Owner-created view links remain read-only.

Keep the green status dot in the header and label the offline state. Open the avatar menu for User profile, Settings and Sign out. The settings dialog uses the same three sections and selected-tab treatment on desktop and mobile. Account changes use the signed-in account record and retain the driver ID used for trail ownership and the upload queue.

Remember unit preferences on the server and apply them to the map scale, GPS accuracy, distances, filters and elevations. Keep tile URLs and keys separate. Store custom XYZ map and hillshade sources under the driver in the current browser. Only activate a new source when the driver selects it. A key stays in tab storage unless the driver opts to remember it. Require a fresh key when changing a keyed URL. Keep custom layers away from shared views.

Accept [MapTiler hosted styles](https://docs.maptiler.com/cloud/api/maps/) under Maps & units. Convert a pasted style.json link to the corresponding 256 px raster template locally. Move the key to the masked field and clear it if the URL changes. Include MapTiler and OpenStreetMap attribution when active. Send only the site origin as the referrer for MapTiler browser keys.

Trail data imports use the GPX checks and retry queue from Plan. Show per-file errors and export the original GPX bytes from the signed-in driver’s Trails. Use unique filenames in each archive. ZIP handling uses [fflate 0.8.3](https://github.com/101arrowz/fflate) with its [MIT license](source/ui/fflate-LICENSE.txt).

## Trails and Drives

Keep GPX imports and drawings in Trails. Drives lists the signed-in driver's recordings, including rides started with a trail as a guide. Never classify a GPX by its creator, timestamps or the presence of a log entry. The recorded source stays with the file when a draft moves to the offline queue. Older attachments of uncertain origin remain in the trail log.

Use the same detail view, media tools, elevation chart, segments, stats and GPX export for both collections. Keep the GPS line locked when editing drive details. **Promote to trail** creates a private copy on the server with the cover, route, details and photo waypoints. Leave comments, access links and logs with the original. A repeated request resumes an interrupted copy or reopens the existing trail. Only the signed-in owner can promote a recording.

## Map and Plan

Keep the overview free of side panels. Fit all saved trails and show controls, search and GPS feedback directly on the map. Open the panels after a selection and dismiss them with the close button. Show individual drives on the map from their details. Include them in the trail overview only after promotion.

Use the same floating search field in Map and Plan. Hide search and disable its shortcut as soon as trail navigation or guidance to the start begins. Restore search when navigation ends, including on a GPS permission denial. Keep the search field clear of Layers, My location, the compass, Fit and zoom. On mobile, stack the controls in one column along the right edge. Place Fit, zoom in and zoom out in a single vertical group directly below the compass in portrait and landscape. Leave enough room for the whole column when a trail is open. Let the bottom panel collapse without ending the current drawing, navigation or recording. The map keeps its attribution visible. Allow room for a phone keyboard and respect reduced motion and transparency settings.

Parse decimal and degrees, minutes and seconds (DMS) coordinates on the device. Search only the active driver's saved trails. A pin previews a location. Only **Start here** or **Add point** writes that location into the drawing. Dismissing the picker by tapping the map must leave the route untouched.

A driver can explicitly send a place name via the server's search endpoint to [OpenStreetMap Nominatim](https://nominatim.openstreetmap.org/). Do not send keystrokes, trail lists or coordinates to the geocoder. Online map layers remain a separate preference.

## Routing and offline guidance

In **Settings → Routing**, choose a routing server for this account on this device.

- **Umbrel** is the default. Download a region to calculate routes on your own server. You can switch back to Umbrel without downloading your regions again.
- **Public server** works without a region download. Paste a trusted HTTPS Valhalla base URL, including any path prefix. **Test connection** requests [server status](https://valhalla.github.io/valhalla/api/status/) without sending coordinates. Choose **Use server** to enable routing. The provider must allow browser requests (CORS) to its route and trace_route endpoints. Use a hostname without embedded credentials, API keys or query parameters. Check the provider’s terms and limits. Some servers disable status or matching.
- Your browser contacts the selected public server directly. The provider sees your IP, the app origin and any points sent for planning, directions or navigation. Rerouting and **Drive to start** can send current GPS positions. TrailSpotr omits cookies, login tokens, names and photos. **Match trails for estimates** starts off. Enabling it lets opening an untimed trail send its points automatically. With it off, estimated times use a planning speed or already prepared directions.
- A provider failure leaves your original track intact. No other server is contacted as a fallback. Changing servers clears saved turn lists for this tab.

Open **Settings → Routing** to enable routing on this device. Use the sliders in **Plan → Draw trail** to open the same settings. Pick **Freehand**, **Road** or **Off-road** for each leg. Off-road favors mapped vehicle tracks. Check actual access, closures and conditions. A route never grants permission to drive a road. Undo removes one tap and its entire generated leg. In the saved trail editor, choose **Extend** to add a routed leg to the current segment.

Use **Drive to start** for the selected direction of travel. **Get directions** checks the current single-segment track against the road network before offering a turn list and ETA. Multi-segment, long or poorly matched tracks retain original track guidance. Automatic rerouting is optional. A temporary dashed green line can lead back to the original trail. Rejoining the trail clears that overlay. The original GPX stays intact.

Each signed-in account has its own downloads on Umbrel. The pinned [Valhalla engine](https://github.com/valhalla/valhalla/tree/3.9.3) builds one network from selected [Geofabrik extracts](https://download.geofabrik.de/) with data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. The app serves routing requests through its existing authenticated API. Geofabrik sees your chosen region and server IP. With Umbrel selected, route calculations stay inside TrailSpotr. Adding, updating and removing regions rebuilds the network. Under **Settings → Routing**, choose **Build speed** on the device starting the job. Auto targets half the available processors. Fast targets three quarters and Light uses up to two threads. Each build keeps headroom for other services and respects the CPU and memory limits available to TrailSpotr, with a ceiling of 16 threads. The displayed count can change when the download finishes. The network transfer is separate and shows an average download rate. If a saved extract has the same strong ETag and size, skip its download and rebuild. Older installations learn the ETag on the first update. Keep free space for a second copy during a rebuild. Only one build runs at a time. The previous network remains available until the replacement is ready. Interrupted or cancelled downloads do not replace it.

**Keep directions in this tab** retains up to six prepared routes in session storage when available. To use guidance away from Umbrel, open the trail, check that the turn list is ready, and keep this tab open with the screen awake. Signing out removes those directions. New routes and automatic rerouting require a connection to the selected routing server. Regional routing data does not include offline background map tiles. **Local grid** works without a tile service.

## Map orientation

Place the compass immediately after My location in the toolbar. Keep the dial the same width as My location. Wrap the red rotation arrows around its left and right edges. Give each arc a generous tap area and keep the center available to reset north. Each tap on an arc rotates the map 15°. The red needle points north. After an accurate fix, the location button toggles between heading up and north up. In heading mode, position the driver below the center of the unobstructed map to show more of the route ahead. Keep the position arrow, waypoints, line and tap targets aligned at every bearing.

Use GPS course or the bearing between reliable fixes, holding the last course at a stop. Reuse the recording or navigation watch when active. End the separate foreground watch on manual rotation, reset, drag, exit or when the page is hidden.

## Selected trail on Map

Open the same selection from View on map, trail search or a tapped track. At 1024 pixels wide and 541 pixels high or larger, float independently scrolling cards on each side of the map. The left holds the cover, route statistics, elevation, access notes, drive history and comments. The right holds segments and waypoint photos. Center the search field at the top and the horizontal map controls at the bottom between the cards. Open Layers just above the controls. Keep the route, elevation cursor and GPS marker clear of the toolbar. Collapse the cards together and keep the controls at the bottom.

On smaller screens use one scrolling panel and keep the controls on the right. Reuse the same segment and waypoint controls when switching layouts. Keep Details, Reverse and Navigate in reach while scrolling. The elevation cursor follows the current direction. Add a waypoint at the chart position or hold a point on the map. Show the distance of each waypoint from the active start.

Reuse the cover, location, unit settings and recorded statistics from Trail details. Each segment row uses its own elevation profile. Selecting a row emphasizes only that segment, with other legs dimmed. Show all restores the complete route. Preserve the original segment numbers in reverse order and keep navigation independent of segment focus.

## Editing in Plan

Show **Edit trail** or **Edit drive** only on the cover of the dedicated details page for the signed-in owner. From the expanded map use **Details** to reach the cover. Plan opens directly to new trail creation. Reuse the floating controls and collapsing panel. The Route tab highlights one segment at a time. Limit visible handles at low zoom and offer both drag and tap positioning. Keep each segment separate. Preserve times and extensions on retained points, and clear a moved point’s old elevation. Leave the GPX untouched for metadata changes.

Keep the save controls in reach when scrolling Details on phones. Label cover and waypoint saves separately. Check ownership and the previous filename, title, description and GPX waypoint overrides before replacing the line. Queue edits per driver with the original retry key.

## Trail details

Open a saved trail from Home, Trails or the map detail button. Keep the title readable over a cover photo or the bundled mountain illustration. The overview map and elevation chart share one cursor. Touch, pointer, scroll wheel and keyboard controls move the cursor by distance. A segment selection changes the map bounds and the statistics. Keep segment boundaries and unavailable heights visible as gaps.

Use local NOAA terrain for missing samples and all-zero profiles. Label estimates and link to the provider credits. Keep terrain samples out of the editable line. Ask before sending tile requests for finer Mapzen elevation via Umbrel. Retain the local chart if detailed tiles fail.

Use the same layer preference as Map for the overview and photo picker. The photo picker reads embedded GPS on the device and shows the selected coordinates before saving. Use the chart cursor when the image has no usable location. A manual adjustment during the read takes priority. Keep the photo location and trail point available as shortcuts. Show the selected icon on the movable pin, in the waypoint list and on photo markers in both maps. Re-encode the image on the device so its original metadata stays off the server. Store comments, cover changes and photo waypoints through the driver's existing upload queue.

The header shows the saved location or a label for the track’s starting point. Resolve it locally on the server using the bundled Census Bureau and GeoNames data. The nearest populated place is marked “Near” when only a town center is known. Provide coordinates if the index does not match.

Show distance, ascent, descent, high point, difficulty, total time and drivetrain together. Split the strip into four measurements and three trail attributes on smaller screens. Use the saved elapsed time in seconds over all recorded segments. Preserve measured times and leave missing GPS drive times as a dash. For saved trails without usable timing, show **Est. time** in Details and on Map. Prefer matched directions when enabled. Check long trails in sections of up to 25 km, with up to eight requests in total. Use the full trail distance divided by the selected planning speed if any section fails. Exclude gaps between GPX segments and stops. Label the source and let the driver tap it to change **Planning speed** in Routing. The default is 10 mph (16.1 km/h). Never save estimates to a GPX or treat them as a recorded time.

## Waypoint editing and collection filters

Hold a spot on Map or on the trail overview to place a waypoint. Panning and pinching cancel the hold. Choose a saved trail when the map has several and none is selected. Use **Add point** to start at the elevation cursor. Keep the name, icon and position editable with or without a photo. Require confirmation before deletion.

Queue waypoint changes under the current driver. Check ownership and the last saved revision on the server. Waypoint edits alone leave the GPX intact. A new line omits the hidden points when it replaces the file. An owner-only record hides the original point by file and waypoint index. Edits create a replacement in the trail’s regular waypoints.

Trails and My drives each have their own search and filter state. Above 900 pixels the controls sit beside the results. On smaller screens the same form opens in a dialog with a live result count. The distance and ascent fields follow the selected units.

## Waypoint assets

The driver page uses the existing [ExifReader 4.55.1](https://github.com/mattiasw/ExifReader/tree/v4.55.1) library under MPL 2.0. [Font Awesome Free](https://fontawesome.com/license/free) by Fonticons, Inc. supplies the solid icon font under the SIL OFL. The build copies the locked packages’ browser assets and license notices to `/waypoints/` and generates the search catalog from the supported Wanderer names. Use Node 24 with `npm run dev` or `npm run build` to generate them. The picker needs no external script, font or geocoder.

## Pending uploads

Keep TrailSpotr's login and search cookie names separate from Wanderer's on a shared host. When a server rejects an upload with a 401, stop the batch and offer **Sign in again**. Resume only the authenticated driver's uploads.

The profile shows the current driver's pending uploads with their local timestamps, failure details and a GPX export when available. Preserve the original bytes and operation key when retrying. Only match submissions from the same driver with the same endpoint, fields, file names and contents. A new import should be able to save independently while another is pending.

## Map credit

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).


The bundled [Leaflet](https://leafletjs.com/) renderer is distributed under its [BSD license](source/leaflet/LICENSE). Street tiles use [OpenStreetMap](https://www.openstreetmap.org/copyright). Topography uses [OpenTopoMap](https://opentopomap.org/) with OpenStreetMap and SRTM data and CC BY-SA map styling. Only request tiles for the current viewport. Never send GPX files, account identifiers or sharing tokens to a tile provider.


[Leaflet Rotate 0.6.2](https://www.npmjs.com/package/leaflet-rotate/v/0.6.2) provides map rotation. The [unminified distribution](source/leaflet/rotate.js) is bundled under [GPL-3.0](source/leaflet/rotate-license.txt). See the [upstream source](https://github.com/Raruto/leaflet-rotate).

## Account screen credits

The original night mountain illustration is bundled locally. For the earlier atlas illustration, the [Natural Earth](https://www.naturalearthdata.com/) public-domain coastline was projected from [world-atlas](https://github.com/topojson/world-atlas) 110m land data. The artwork contains no driver coordinates. [Poppins](source/ui/Poppins-OFL.txt) and [MuseoModerno](source/ui/MuseoModerno-OFL.txt) are bundled locally from Fontsource under the SIL Open Font License. No third-party fonts or map tiles are requested for sign-in.
