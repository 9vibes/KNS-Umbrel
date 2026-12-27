# Fieldbook 4×4 for Umbrel

Install **Fieldbook** from the KUNAS community store on an x86-64 Umbrel. Open its tile on your phone while connected to the same trusted network. Sign in to Umbrel, then select **Sign in → Create account** in Fieldbook. Choose a separate password. The app runs under Umbrel on port 28117, including after a restart. No terminal session or user login service is needed.

![Fieldbook planner with a synthetic two-segment loop](planner.png)

## First drive

1. In **Plan**, select a segment and try the sample loop or import a GPX file. Save your private route.
2. Find it in **Library**. Record a drive with a note and photo, then open **Drives**. Set miles or kilometers in your profile.
3. To test interrupted saves, open a saved route before disconnecting. Log a drive, keep that browser open and reconnect to the same address. Check the pending count in the profile and retry if needed. Clearing site data can erase queued records. Loading the app from scratch requires a connection.
4. A view link can be revoked. The Umbrel login gate still applies. Anyone past that gate can create a driver account. Keep the app on a trusted network.

The example is synthetic and does not establish road access or passability. The embedded Ocala map is limited to the demonstration area. Tracks elsewhere appear on a coordinate grid.

## Storage and updates

This is a fresh installation. It does not copy accounts, browser queues or records from separate test servers. Export GPX routes from the original app before moving them. GPX alone does not migrate drive logs or photos.

Back up the entire app data directory while stopped, including keys.json, records, uploads and the search index. Restore them together. Web requests pass through Umbrel's proxy. The database and search engine listen only on loopback inside the container. The one-time setup container sets ownership of the data directory. The running app uses UID 1000.

## Source and license

Fieldbook modifies [Wanderer](https://github.com/open-wanderer/wanderer/tree/c036070b21fc73bf98dc8fac1dfea164a35b3836) under [AGPL-3.0](LICENSE). See the [interface and map credits](FIELDBOOK-UI.md) for OpenStreetMap attribution. The source directory includes the complete patch against that revision, additional assets, startup code and build instructions. [Meilisearch 1.36.0](https://github.com/meilisearch/meilisearch/releases/tag/v1.36.0) runs as a separate process.

From this directory in a fresh checkout on Linux AMD64 with Git and Docker, run the following to recreate and test the package using a disposable Docker host.

```sh
sh source/prepare.sh
docker build -t ghcr.io/9vibes/kunas-fieldbook:0.1.0 source/context
bash source/smoke.sh
```

The [build workflow](../.github/workflows/fieldbook.yml) checks startup and restart before publishing. Store installs pull the image pinned in docker-compose.yml.
