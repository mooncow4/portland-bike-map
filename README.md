# Portland bike map

A static web app: no server code, no accounts, no keys. Put the contents of this folder on any https web host. Live location and offline use need https.

- `app.js` map, search, directions screen, ride mode. `router.js` bike routing. `search.js` place search. `style.css` look.
- `data/` is built from City of Portland open data and OpenFreeMap tiles (OpenStreetMap), downloaded December 27, 2026.
- After changing any file, raise `V` in `sw.js` so phones fetch the new copy.

Climbs and greenery come from `build/terrain.py`, run after `build/build.mjs`. Riding speeds are in `BIKES` and route tastes in `MODES` and `SCENIC` in `router.js`.

Business listings go out of date. To rename or add one, edit `build/corrections.json`, then rebuild:
`python3 build/overture.py` (writes pdx.parquet), `python3 build/businesses.py pdx.parquet build/corrections.json data/businesses.json`, `node build/place-check.cjs`.

Credits: Overture Maps Foundation places, release 2026-12-16.0 (CDLA-Permissive-2.0, Apache-2.0, CC0; includes Foursquare, Meta, Microsoft, AllThePlaces and others), City of Portland (Recommended Bicycle Routes, Streets; provided "as is" under the City's Data Distribution Policy), AWS Terrain Tiles (USGS 3DEP elevation), OpenStreetMap contributors (ODbL), OpenMapTiles, OpenFreeMap, MapLibre GL JS (BSD-3-Clause), Overpass font (SIL OFL).
