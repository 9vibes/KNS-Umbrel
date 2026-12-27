# Fieldbook 4×4 for Umbrel

Install **Fieldbook** from the KUNAS community store on an x86-64 Umbrel. Open its tile on your phone while connected to the same trusted network. Sign in to Umbrel, then select **Sign in → Create account** in Fieldbook. Choose a separate password. The app runs under Umbrel on port 28117, including after a restart. No terminal session or user login service is needed.

![Fieldbook home](home.png)

## Plan a trail

1. Open **Map** and choose **Street**, **Topo** or **Local grid**. Online layers send the viewed tile area and your IP address to the selected provider. The local grid keeps the route overlay available without those requests.
2. Tap **Locate** or enter decimal latitude and longitude in **Go to**. Choose **Draw trail** and tap at least two points. Undo removes the last point. Finish opens the details form. Check the surface and conditions, then save privately. Lines between points are straight. They do not imply access, road routing or passability.
3. Use **Import GPX** for an existing track. Open **Trails** to search by name or conditions. **Map → Fit** frames all of your saved trails with readable GPX files. Tap a route, then its name, to open the details.
4. To share, create a view link in a saved route. Revoking the link removes access. Umbrel authentication still applies. Anyone past that gate can create a driver account.

## Record a drive on your phone

Open Fieldbook using an HTTPS address trusted by your phone. If you used HTTP previously, reconnect there first to finish any pending uploads. The server account stays the same. Browser queues and drafts are specific to each address and browser.

- **Home → Record GPS** starts a new trail. To log a drive on an existing trail, open it and select **Record GPS for this trail**. The planned path appears as a dashed blue line.
- Allow location access. The recorder waits for an accuracy estimate of 50 m or better. It skips movement below 4 m and separates pauses or gaps over 90 seconds. A segment needs at least two points to be saved.
- Keep Map visible and the screen awake. Switching away pauses recording. Resume on Map. Signed-in drafts are stored locally in this browser until discarded or queued. Use a private device.
- Tap **Finish**, review the track, then save the trail or drive. If disconnected, reconnect to Umbrel using the same address and driver account. Check the pending count in your profile before clearing browser data. Load Fieldbook and your planned route before leaving coverage. There are no downloaded offline map packs.

## Storage and updates

Update in place to keep existing Fieldbook accounts and records. The app does not copy records from independent test servers. Export GPX routes from the original app before moving them. GPX alone does not migrate drive logs or photos.

Back up the entire app data directory while stopped, including keys.json, records, uploads and the search index. Restore them together. Web requests pass through Umbrel's proxy. The database and search engine listen only on loopback inside the container. The one-time setup container sets ownership of the data directory. The running app uses UID 1000.

## Source and license

Fieldbook modifies [Wanderer](https://github.com/open-wanderer/wanderer/tree/c036070b21fc73bf98dc8fac1dfea164a35b3836) under [AGPL-3.0](LICENSE). See the [interface and map credits](FIELDBOOK-UI.md) for OpenStreetMap attribution. The source directory includes the complete patch against that revision, additional assets, startup code and build instructions. [Meilisearch 1.36.0](https://github.com/meilisearch/meilisearch/releases/tag/v1.36.0) runs as a separate process.

From this directory in a fresh checkout on Linux AMD64 with Git and Docker, run the following to recreate and test the package using a disposable Docker host.

```sh
sh source/prepare.sh
docker build -t ghcr.io/9vibes/kunas-fieldbook:0.2.1 source/context
bash source/smoke.sh
```

The [build workflow](../.github/workflows/fieldbook.yml) checks startup and restart before publishing. Store installs pull the image pinned in docker-compose.yml.
