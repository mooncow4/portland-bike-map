# Portland bike map

A static web app: no server code, no accounts, no keys. Put the contents of this folder on any https web host. Live location and offline use need https.

- `app.js` map, search, directions screen, ride mode. `router.js` bike routing. `style.css` look.
- `data/` is built from City of Portland open data and OpenFreeMap tiles (OpenStreetMap), downloaded December 27, 2026.
- After changing any file, raise `V` in `sw.js` so phones fetch the new copy.

Credits: City of Portland (Recommended Bicycle Routes, Streets; provided "as is" under the City's Data Distribution Policy), OpenStreetMap contributors (ODbL), OpenMapTiles, OpenFreeMap, MapLibre GL JS (BSD-3-Clause), Overpass font (SIL OFL).
