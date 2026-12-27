# Fieldbook interface

The design reference for the off-road web and phone experience is [TREK](https://github.com/liketrek/TREK), especially its Plan and Tours views. Keep the track visible while editing. Use compact icon navigation, a dark selected pill, light floating panels, numbered map points and a collapsible map workspace. On phones keep the map above the scrollable controls. Use Fieldbook branding. Preserve keyboard access, GPX privacy and offline retries when changing the interface.

The driver view is served at /drive.html. Home, Map, Trails, Plan and Drives share one navigation bar. The local preview uses a vector basemap for the Ocala sample. The map credit must stay visible. The sample track is synthetic and does not establish permission or passability. Outside Ocala the local preview uses a coordinate grid. The interactive Map and Plan views can display worldwide tiles after opt-in. Map is the saved-trail browser and navigation view. Plan is the workspace for drawings and GPX imports. Drives is a personal journal with Driven and Drawn filters. Keep private records scoped to the active driver across all views.

## Map credit

[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The locally drawn ocala.svg uses an extract from 2026-12-27 for 29.11–29.21 N and 81.91–81.70 W. Coordinates are linearly projected and the SVG is aligned with the GPX preview. No external map requests are required on the driver page.


The bundled [Leaflet](https://leafletjs.com/) renderer is distributed under its [BSD license](source/leaflet/LICENSE). Street tiles use [OpenStreetMap](https://www.openstreetmap.org/copyright). Topography uses [OpenTopoMap](https://opentopomap.org/) with OpenStreetMap and SRTM data and CC BY-SA map styling. Only request tiles for the current viewport. Never send GPX files, account identifiers or sharing tokens to a tile provider.
