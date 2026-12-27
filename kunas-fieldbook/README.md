# Fieldbook 4×4 for Umbrel

Install **Fieldbook** from the KUNAS community store on an x86-64 Umbrel. Open its tile on your phone while connected to the same trusted network. Sign in to Umbrel, then sign in with your Fieldbook username or email. New drivers can select **Register** to create a separate account. The app runs under Umbrel on port 28117, including after a restart. No terminal session or user login service is needed.

![Fieldbook sign-in screen](sign-in.png)

## Account and appearance

**Explore as guest** opens Home with a sample route. Sign in to save private trails or record drives. Use **Remember me** on your personal device to keep your login until its token expires. With the switch off, Fieldbook uses a browser session cookie. Use **Sign out** before sharing a device. **Forgot password?** requires working outbound email and a reachable reset link on your server.

Use the sun or moon to switch themes. Your browser remembers this choice. On phones, tap your initial to open your profile, change distance units or check pending uploads.

![Fieldbook home](home.png)

## Browse and follow a trail

**Map** shows every trail saved in your account with a readable GPX. **Fit** frames them together. Tap any line or starting point to see distance, surface, difficulty and access notes. **Trails** lets you search by name or conditions and select a trail even when lines overlap. Close the trail card to return to the full map.

- **Details** opens the track, sharing controls, drive logs and photo viewer.
- Use **⇄** before starting to swap the start and finish. **Navigate** follows your position and shows the direction of the saved line, approximate distance remaining and distance from the trail. Drag to look around or tap **Recenter** to follow again.
- Navigation does not record a drive. It ends if you hide the page. The indicator uses the closest part of the track, so overlapping lines, crossings and poor GPS reception can affect progress. Gaps between segments are excluded. There are no road directions or automatic detours. Check conditions and access separately.
- Select **Local grid** to display tracks without online map requests. Street and topo providers receive your IP address and the viewed area when you enable online layers.

## Plan a trail

Open **Plan** and choose **Draw trail** or **Import GPX**. Use **Go to** for decimal latitude and longitude, or **Locate** for your current position. When drawing, tap two or more points, undo any mistakes and tap **Finish**. Fieldbook connects points with straight lines. Review the surface, difficulty and access information before saving privately. You can browse saved trails on Map while an unfinished drawing stays in Plan.

## My drives

**Drives** groups your own drawn trails, GPS recordings and logged drives by trail. Use **Driven** or **Drawn** to filter them. A trail can qualify for both. Imports without drive logs stay in Map and Trails. An existing trail with a drive log opens its history. Select **View track** on a recording, then **Map recording** to see that drive's actual GPX. Use **Show plan** to return to the planned line.

## Record a drive on your phone

Open Fieldbook using an HTTPS address trusted by your phone. If you used HTTP previously, reconnect there first to finish any pending uploads. The server account stays the same. Browser queues and drafts are specific to each address and browser.

- **Drives → Record GPS** starts a new recording. To log a drive on an existing trail, select it on Map and choose **Details → Record GPS for this trail**. The planned path appears as a dashed blue line.
- Allow location access. The recorder waits for an accuracy estimate of 50 m or better. It skips movement below 4 m and separates pauses or gaps over 90 seconds. A segment needs at least two points to be saved.
- Keep the recorder visible and the screen awake. Switching away pauses recording. Use **Drives → Resume drive** to reopen a draft and tap **Resume** to continue. Signed-in drafts are stored locally in this browser until discarded or queued. Use a private device.
- Tap **Finish**, review the track, then save the trail or drive. If disconnected, reconnect to Umbrel using the same address and driver account. Check the pending count in your profile before clearing browser data. Load Fieldbook and your planned route before leaving coverage. There are no downloaded offline map packs.

## Storage and updates

Update in place to keep existing Fieldbook accounts and records. The app does not copy records from independent test servers. Export GPX routes from the original app before moving them. GPX alone does not migrate drive logs or photos.

Back up the entire app data directory while stopped, including keys.json, records, uploads and the search index. Restore them together. Web requests pass through Umbrel's proxy. The database and search engine listen only on loopback inside the container. The one-time setup container sets ownership of the data directory. The running app uses UID 1000.

## Source and license

Fieldbook modifies [Wanderer](https://github.com/open-wanderer/wanderer/tree/c036070b21fc73bf98dc8fac1dfea164a35b3836) under [AGPL-3.0](LICENSE). See the [interface and map credits](FIELDBOOK-UI.md) for OpenStreetMap attribution. The source directory includes the patches against that revision, additional assets, startup code and build instructions. [Meilisearch 1.36.0](https://github.com/meilisearch/meilisearch/releases/tag/v1.36.0) runs as a separate process.

From this directory in a fresh checkout on Linux AMD64 with Git and Docker, run the following to recreate and test the package using a disposable Docker host.

```sh
sh source/prepare.sh
docker build -t ghcr.io/9vibes/kunas-fieldbook:0.4.0 source/context
bash source/smoke.sh
```

The [build workflow](../.github/workflows/fieldbook.yml) checks startup and restart before publishing. Store installs pull the image pinned in docker-compose.yml.
