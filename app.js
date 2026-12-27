(async () => {
const $ = id => document.getElementById(id), R = window.BikeRouter;
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null)); return n; };
const btn = (cls, label, fn) => { const b = el('button', cls, label); b.onclick = fn; return b; };
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('pdxbike.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('pdxbike.' + k, JSON.stringify(v)); } catch {} } };
const ICON = {
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', layers: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5', locate: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 6a6 6 0 100 12 6 6 0 000-12z',
  north: 'M12 3l5 17-5-4-5 4z', swap: 'M8 4v15M4 15l4 4 4-4M16 20V5M12 9l4-4 4 4', sound: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12',
  straight: 'M12 21V4M6 10l6-6 6 6', right: 'M6 21v-8a3 3 0 013-3h10M14 5l5 5-5 5', left: 'M18 21v-8a3 3 0 00-3-3H5M10 5l-5 5 5 5',
  sright: 'M7 21v-8L17 5M10 4.500h7.500V12', sleft: 'M17 21v-8L7 5M14 4.500H6.500V12', uturn: 'M7 21V9a5 5 0 0110 0v7M13 12.500l4 4 4-4', end: 'M6 21V4h12l-3 4 3 4H6'
};
const icon = (n, s = 26) => { const t = document.createElement('template'); t.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`; return t.content.firstChild; };
$('searchback').append(icon('back')); $('layersbtn').append(icon('layers')); $('locate').append(icon('locate')); $('north').append(icon('north')); $('voice').append(icon('sound'));

// Bike route types, in the City of Portland's own terms
const CATS = [
  ['Calmer riding'],
  ['ng', 'Neighborhood greenway', 'Low traffic streets with markings and signs that guide cyclists', '#0f8a4b', '#35c47c', 5],
  ['sr', 'Shared roadway', 'On a lower traffic or lower speed street', '#74ad2f', '#9ccf5b', 3.2],
  ['mup', 'Multi-use path', 'Closed to motor vehicles', '#7a35b0', '#bd86ea', 4.6],
  ['mupu', 'Unpaved path', 'Multi-use path without paving', '#7a35b0', '#bd86ea', 3.4, [1.6, 1]],
  ['On busier streets'],
  ['pbl', 'Protected or buffered lane', 'Includes bike lanes on lower traffic streets', '#1147ad', '#5e93ff', 4.8],
  ['bl', 'Bike lane', 'Or a wide shoulder, on higher traffic streets', '#2b93d9', '#63bdf2', 3.4],
  ['wol', 'Wide outside lane', 'Shared roadway on a moderate or higher traffic street', '#c98a00', '#f0b93a', 3.4],
  ['Take care'],
  ['srdc', 'Shared roadway, difficult', 'Lower traffic, but with poor sight lines and higher speeds', '#e2641f', '#ff9257', 3.4, [2.6, 1]],
  ['dc', 'Difficult connection', 'Fast or heavy traffic with narrow lanes or other problems', '#cf1f2e', '#ff6b74', 3.6, [1.6, 1]],
  ['sw', 'Sidewalk connection', 'Go slowly and yield to pedestrians', '#8d6b52', '#c9a58a', 3.4, [1, 1]]
];
const PTS = [['di', 'Difficult intersections', 'Use caution', '#cf1f2e'], ['climb', 'Steep hills', 'Climbs marked by the city', '#8a4b12'], ['bikeshop', 'Bike shops', 'Listed by the city', '#0b5d3e']];
const CAT = Object.fromEntries(CATS.filter(c => c.length > 1).map(c => [c[0], { id: c[0], name: c[1], text: c[2], light: c[3], dark: c[4], w: c[5], dash: c[6] }]));
const off = new Set(store.get('off', []));

const miles = m => { const mi = m / 1609.344; return mi < 0.19 ? Math.max(50, Math.round(m * 3.28084 / 50) * 50) + ' ft' : mi.toFixed(mi < 10 ? 1 : 0) + ' mi'; };
const mins = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' hr ' + (m % 60) + ' min'; };
let toastT; const toast = (t, ms = 5000) => { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, ms); };

// ---------- loading, with progress in bytes received
const SIZE = { basemap: 8.8e6, businesses: 4.6e6, routes: 1.3e6, streets: 1.7e6, places: .8e6 }, got = {};
const bar = () => { if (!$('loadbar')) return; const f = Math.min(1, ((got.basemap || 0) + (got.routes || 0)) / (SIZE.basemap + SIZE.routes)); $('loadbar').style.width = f * 100 + '%'; };
async function load(name) {
  const r = await fetch(`data/${name}.json`); if (!r.ok) throw new Error(name + ' ' + r.status);
  if (!r.body) return r.json();
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[name] = n += value.length; bar(); }
  return JSON.parse(await new Blob(parts).text());
}
const wantStreets = load('streets'), wantPlaces = load('places'); wantStreets.catch(() => {}); wantPlaces.catch(() => {});
let tiles, routes;
try { [tiles, routes] = await Promise.all([load('basemap'), load('routes'), ...['Overpass', 'Overpass Semibold', 'Overpass Bold'].map(f => document.fonts.load(`600 24px "${f}"`, 'Portland').catch(() => {}))]); }
catch (e) { $('loadtext').textContent = 'The map data did not load. Check your connection and reload.'; console.error(e); return; }

maplibregl.addProtocol('pack', async ({ url }) => {
  const s = tiles[url.slice(7)]; if (!s) return { data: new ArrayBuffer(0) };
  const b = Uint8Array.from(atob(s), c => c.charCodeAt(0));
  return { data: await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer() };
});

// ---------- map style
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
const empty = { type: 'FeatureCollection', features: [] };
let routeData = empty, dimmed = false;
function style() {
  const d = isDark(), c = d ? { land: '#141c19', green: '#1a3023', water: '#123446', road: '#36443e', edge: '#121a17', big: '#4a5851', hwy: '#5a5d4c', text: '#dfe8e3', dim: '#9fb0a7', halo: '#16201c', rail: '#46534d', wtext: '#7fb4cd', grey: '#1b2521' }
    : { land: '#f3f4f1', green: '#d5e8c9', water: '#a8d4ea', road: '#ffffff', edge: '#d3d8d4', big: '#ffffff', hwy: '#e6dfc8', text: '#26332d', dim: '#5c6a63', halo: '#ffffff', rail: '#c2c8c4', wtext: '#2f6f8f', grey: '#e8eae6' };
  const src = 'base', w = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s], ln = { 'line-cap': 'round', 'line-join': 'round' };
  const road = (id, cls, stops, col, minzoom) => [0, 1].map(k => ({ id: id + (k ? '' : '-edge'), type: 'line', source: src, 'source-layer': 'transportation', minzoom, filter: ['in', ['get', 'class'], ['literal', cls]], layout: ln, paint: { 'line-color': k ? col : c.edge, 'line-width': k ? w(...stops) : w(...stops.map((v, i) => i % 2 ? v + (v > 1.5 ? 1.6 : .6) : v)) } }));
  const roads = [road('r-minor', ['minor', 'busway', 'bus_guideway'], [12, .5, 14, 2, 16, 7, 18, 20], c.road, 12), road('r-mid', ['tertiary', 'secondary'], [10, .5, 14, 3.5, 16, 10, 18, 26], c.big, 10), road('r-main', ['primary', 'trunk'], [10, 1, 14, 5, 16, 13, 18, 30], c.big, 9), road('r-hwy', ['motorway'], [9, 1, 12, 3, 14, 6, 18, 30], c.hwy, 9)];
  const label = (size, font = 'Overpass Semibold') => ({ 'text-font': [font], 'text-size': size, 'text-max-width': 8 });
  const lp = (col = c.text) => ({ 'text-color': col, 'text-halo-color': c.halo, 'text-halo-width': 1.6 });
  const dim = dimmed ? .3 : 1, bikes = [];
  for (const id of ['sw', 'mupu', 'wol', 'srdc', 'dc', 'sr', 'bl', 'pbl', 'mup', 'ng']) {
    const k = CAT[id], vis = off.has(id) ? 'none' : 'visible', f = ['==', ['get', 'cat'], id];
    bikes.push({ id: 'case-' + id, type: 'line', source: 'bike', filter: f, minzoom: 12, layout: { ...ln, visibility: vis }, paint: { 'line-color': c.halo, 'line-opacity': dim, 'line-width': w(12, k.w * .5 + 1, 14, k.w + 2, 17, k.w * 2 + 3) } });
    bikes.push({ id: 'bike-' + id, type: 'line', source: 'bike', filter: f, layout: { 'line-join': 'round', 'line-cap': k.dash ? 'butt' : 'round', visibility: vis }, paint: { 'line-color': d ? k.dark : k.light, 'line-opacity': dim, 'line-width': w(10, k.w * .28, 12, k.w * .5, 14, k.w, 17, k.w * 2), ...(k.dash && { 'line-dasharray': k.dash }) } });
  }
  const pv = id => off.has(id) ? 'none' : 'visible';
  return { version: 8, sources: {
    base: { type: 'vector', tiles: ['pack://{z}/{x}/{y}'], minzoom: 9, maxzoom: 14, attribution: '<a href="https://www.portlandmaps.com/metadata/index.cfm?&action=DisplayLayer&LayerID=54399" target="_blank" rel="noopener">City of Portland</a> · <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>' },
    bike: { type: 'geojson', data: routes.lines, tolerance: .3 }, pts: { type: 'geojson', data: routes.points }, route: { type: 'geojson', data: routeData } },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': c.land } },
    { id: 'use', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['industrial', 'railway', 'school', 'college', 'university', 'hospital']]], paint: { 'fill-color': c.grey } },
    { id: 'cover', type: 'fill', source: src, 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], paint: { 'fill-color': c.green, 'fill-opacity': ['match', ['get', 'class'], 'wood', .9, .7], 'fill-antialias': false } },
    { id: 'park', type: 'fill', source: src, 'source-layer': 'park', paint: { 'fill-color': c.green, 'fill-antialias': false } },
    { id: 'cem', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['==', ['get', 'class'], 'cemetery'], paint: { 'fill-color': c.green, 'fill-opacity': .6 } },
    { id: 'creek', type: 'line', source: src, 'source-layer': 'waterway', minzoom: 12, paint: { 'line-color': c.water, 'line-width': 1.4 } },
    { id: 'water', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': c.water } },
    { id: 'runway', type: 'line', source: src, 'source-layer': 'aeroway', filter: ['==', ['get', 'class'], 'runway'], paint: { 'line-color': c.edge, 'line-width': w(10, 1.5, 14, 14, 17, 60) } },
    { id: 'rail', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 12, filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], paint: { 'line-color': c.rail, 'line-width': w(12, .8, 16, 2), 'line-dasharray': [4, 2] } },
    { id: 'path', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 14, filter: ['in', ['get', 'class'], ['literal', ['path', 'track']]], paint: { 'line-color': c.rail, 'line-width': w(14, .8, 17, 2.4), 'line-dasharray': [2, 1] } },
    { id: 'service', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 14, filter: ['==', ['get', 'class'], 'service'], paint: { 'line-color': c.road, 'line-width': w(14, .8, 17, 5) } },
    ...roads.map(r => r[0]), ...roads.map(r => r[1]), ...bikes,
    { id: 'route-case', type: 'line', source: 'route', filter: ['==', ['geometry-type'], 'LineString'], layout: ln, paint: { 'line-color': d ? '#0c1210' : '#fff', 'line-width': w(10, 8, 14, 13, 17, 20) } },
    { id: 'route', type: 'line', source: 'route', layout: ln, paint: { 'line-color': d ? '#fff' : '#11201a', 'line-width': w(10, 4.5, 14, 7.5, 17, 12) } },
    { id: 'climb', type: 'symbol', source: 'pts', minzoom: 13.5, filter: ['==', ['get', 'type'], 'climb'], layout: { visibility: pv('climb'), 'icon-image': 'climb', 'icon-size': .5, 'icon-allow-overlap': false } },
    { id: 'n-road', type: 'symbol', source: src, 'source-layer': 'transportation_name', minzoom: 12, layout: { ...label(['interpolate', ['linear'], ['zoom'], 12, 12, 15, 14, 18, 18]), 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'symbol-spacing': 280, 'text-padding': 4 }, paint: lp() },
    { id: 'n-water', type: 'symbol', source: src, 'source-layer': 'water_name', layout: { ...label(14), 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-letter-spacing': .08 }, filter: ['==', ['geometry-type'], 'LineString'], paint: lp(c.wtext) },
    { id: 'poi', type: 'symbol', source: src, 'source-layer': 'poi', minzoom: 15, filter: ['any', ['in', ['get', 'class'], ['literal', ['toilets', 'drinking_water', 'park', 'hospital', 'college', 'stadium', 'zoo', 'railway']]], ['>=', ['zoom'], 16]], layout: { ...label(13, 'Overpass'), 'text-field': ['get', 'name'], 'icon-image': ['match', ['get', 'class'], ['toilets', 'drinking_water'], 'dot-water', ['park', 'zoo'], 'dot-park', ['hospital'], 'dot-red', 'dot'], 'icon-size': .5, 'text-anchor': 'top', 'text-offset': [0, .7], 'text-optional': true, 'symbol-sort-key': ['get', 'rank'] }, paint: lp(c.dim) },
    { id: 'di', type: 'symbol', source: 'pts', minzoom: 12, filter: ['==', ['get', 'type'], 'di'], layout: { visibility: pv('di'), 'icon-image': 'warn', 'icon-size': .5, 'icon-allow-overlap': true } },
    { id: 'bikeshop', type: 'symbol', source: 'pts', minzoom: 12.5, filter: ['==', ['get', 'type'], 'bikeshop'], layout: { visibility: pv('bikeshop'), ...label(13), 'icon-image': 'shop', 'icon-size': .5, 'icon-allow-overlap': true, 'text-field': ['step', ['zoom'], '', 14.5, ['get', 'name']], 'text-anchor': 'top', 'text-offset': [0, .9], 'text-optional': true }, paint: lp() },
    { id: 'n-hood', type: 'symbol', source: src, 'source-layer': 'place', minzoom: 11.5, maxzoom: 15.5, filter: ['in', ['get', 'class'], ['literal', ['suburb', 'neighbourhood', 'quarter']]], layout: { ...label(['interpolate', ['linear'], ['zoom'], 12, 13, 15, 17], 'Overpass Bold'), 'text-field': ['get', 'name'], 'symbol-sort-key': ['get', 'rank'], 'text-padding': 12 }, paint: lp(c.dim) },
    { id: 'n-city', type: 'symbol', source: src, 'source-layer': 'place', maxzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village']]], layout: { ...label(['match', ['get', 'class'], 'city', 21, 15], 'Overpass Bold'), 'text-field': ['get', 'name'], 'symbol-sort-key': ['get', 'rank'] }, paint: lp() }
  ] };
}
function images(map) {
  const make = (name, s, fn) => { if (map.hasImage(name)) return; const cv = el('canvas'); cv.width = cv.height = s; const x = cv.getContext('2d'); fn(x, s); map.addImage(name, x.getImageData(0, 0, s, s)); };
  const disc = (col, r) => (x, s) => { x.beginPath(); x.arc(s / 2, s / 2, s * .46, 0, 7); x.fillStyle = '#fff'; x.fill(); x.beginPath(); x.arc(s / 2, s / 2, s * r, 0, 7); x.fillStyle = col; x.fill(); };
  make('dot', 22, disc('#6b7a72', .32)); make('dot-water', 26, disc('#1a7fb8', .34)); make('dot-park', 24, disc('#3c8a3f', .32)); make('dot-red', 26, disc('#cf1f2e', .32));
  make('warn', 48, (x, s) => { x.beginPath(); x.moveTo(24, 4); x.lineTo(46, 43); x.lineTo(2, 43); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 4; x.strokeStyle = '#fff'; x.fillStyle = '#cf1f2e'; x.fill(); x.stroke(); x.fillStyle = '#fff'; x.fillRect(21.5, 17, 5, 13); x.fillRect(21.5, 33, 5, 5); });
  make('climb', 40, (x, s) => { disc('#8a4b12', .42)(x, s); x.strokeStyle = '#fff'; x.lineWidth = 3.6; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(11, 27); x.lineTo(18, 15); x.lineTo(22, 21); x.lineTo(25, 17); x.lineTo(30, 27); x.stroke(); });
  make('shop', 48, (x, s) => { disc('#0b5d3e', .42)(x, s); x.strokeStyle = '#fff'; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round'; for (const cx of [15, 33]) { x.beginPath(); x.arc(cx, 28, 6, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(15, 28); x.lineTo(21, 18); x.lineTo(30, 18); x.lineTo(33, 28); x.moveTo(21, 18); x.lineTo(25, 28); x.lineTo(30, 18); x.stroke(); });
}
const map = new maplibregl.Map({ container: 'map', style: style(), center: [-122.655, 45.523], zoom: 12.4, minZoom: 9.6, maxZoom: 19, maxBounds: [[-123.3, 45.05], [-122, 46.02]], attributionControl: false, pitchWithRotate: false, fadeDuration: 150 });
window.bikemap = map;
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 90 }), 'bottom-left');
map.on('styleimagemissing', () => images(map)); map.on('error', e => console.error(e.error?.message || e));
const restyle = () => { map.setStyle(style(), { diff: true }); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', restyle);
new MutationObserver(restyle).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
map.once('load', () => { images(map); $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 350); document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'); document.querySelector('.maplibregl-ctrl-attrib')?.removeAttribute('open'); });

// ---------- streets and search data arrive after the map
let G = null; const ready = wantStreets.then(d => { G = new R.Graph(d); }).catch(e => { console.error(e); toast('Directions did not load. Reload to try again.'); });
const { norm } = window.PlaceSearch, finder = new window.PlaceSearch.Finder(), nap = () => new Promise(r => setTimeout(r));
async function index(list) { for (let i = 0; i < list.length; i += 1200) { for (const d of list.slice(i, i + 1200)) finder.add(d); await nap(); } if (document.body.classList.contains('search')) showHits(); }
let listed = false; // true once every business is searchable
const mine = store.get('mine', []); mine.forEach(d => finder.add({ ...d, mine: true, conf: 10 }));
wantPlaces.then(async p => {
  await index(p.map(([name, kind, lon, lat]) => ({ name, kind, at: [lon, lat], conf: 9 })).concat(routes.points.features.filter(f => f.properties.type === 'bikeshop' && f.properties.name).map(f => ({ name: f.properties.name, kind: 'bike shop', at: f.geometry.coordinates, conf: 9, link: f.properties.link }))));
  await index(window.PlaceSearch.unpack(await load('businesses'))); listed = true; if (document.body.classList.contains('search')) showHits();
}).catch(e => { console.error(e); listed = true; });
let addr = null; const needAddr = () => addr ||= load('addresses').catch(e => { addr = null; throw e; });

const ALIAS = { omsi: 'oregon museum of science and industry', psu: 'portland state university', ohsu: 'oregon health and science university', pdx: 'portland international airport', 'portland airport': 'portland international airport' };
const DIRS = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);
let streets = null;
function streetIndex() { // name number -> its pieces of street
  if (streets) return streets; const by = new Map();
  for (let e = 0; e < G.m; e++) { const n = G.name[e]; if (!n) continue; if (!by.has(n)) by.set(n, []); by.get(n).push(e); }
  return streets = [...by].map(([n, es]) => { const k = norm(G.names[n]), w = k.split(' '); return { n, es, name: G.names[n], k, bare: DIRS.has(w[0]) && w.length > 1 ? w.slice(1).join(' ') : k }; });
}
const findStreets = (q, max) => { q = norm(q); if (!q) return []; return streetIndex().map(s => ({ s, r: s.k === q || s.bare === q ? 0 : s.k.startsWith(q) || s.bare.startsWith(q) ? (s.k[q.length] === ' ' || s.bare[q.length] === ' ' ? 1 : 2) : 9 })).filter(x => x.r < 9).sort((a, b) => a.r - b.r || b.s.es.length - a.s.es.length).slice(0, max).map(x => x.s); };
const along = (e, f) => { const g = G.geo[e]; let r = f * G.len[e]; for (let i = 1; i < g.length; i++) { const d = R.dist(...g[i - 1], ...g[i]); if (r <= d || i === g.length - 1) { const t = d ? Math.min(1, r / d) : 0; return [g[i - 1][0] + (g[i][0] - g[i - 1][0]) * t, g[i - 1][1] + (g[i][1] - g[i - 1][1]) * t]; } r -= d; } };
const from = () => { if (lastFix && inTown(lastFix)) return lastFix; const c = map.getCenter(); return [c.lng, c.lat]; };
async function search(q) {
  const out = [], k = norm(q); if (k.length < 2) return out;
  const m = /^(\d+)\s+(.*[a-z].*)$/i.exec(q.trim()), x = q.split(/\s+(?:&|and|at|@)\s+|\s*[&@\/]\s*/i).filter(Boolean);
  if (G && x.length === 2) {
    const A = findStreets(x[0], 12), B = findStreets(x[1], 12);
    for (const a of A) { const an = new Set(a.es.flatMap(e => [G.a[e], G.b[e]])); for (const b of B) { if (a === b) continue; const e = b.es.find(e => an.has(G.a[e]) || an.has(G.b[e])); if (e === undefined) continue; const n = an.has(G.a[e]) ? G.a[e] : G.b[e]; out.push({ name: `${a.name} and ${b.name}`, kind: 'Street corner', at: [G.nx[n], G.ny[n]] }); if (out.length > 7) break; } if (out.length > 7) break; }
  }
  if (G && m) {
    const num = +m[1], D = await needAddr(), near = [];
    for (const s of findStreets(m[2].replace(/,.*$/, ''), 30)) for (const e of s.es) { const r = D.adr[e]; if (!r) continue;
      for (const i of [0, 2]) { const lo = Math.min(r[i], r[i + 1]), hi = Math.max(r[i], r[i + 1]); if (!hi || num < lo || num > hi || (hi - num) % 2 && (lo - num) % 2) continue; const c = D.cities[D.city[e]]; near.push({ name: `${num} ${s.name}`, kind: c || 'Address', at: along(e, hi === lo ? .5 : (num - r[i]) / (r[i + 1] - r[i])), r: c === 'Portland' ? 0 : 1 }); break; } }
    near.sort((a, b) => a.r - b.r); const seen = new Set(); for (const a of near) { const u = a.name + a.kind; if (!seen.has(u)) { seen.add(u); out.push(a); } }
  }
  const nearby = finder.query(ALIAS[k] || q, from(), 20).filter(d => d.at[0]);
  const st = G && !m && x.length < 2 ? findStreets(q, 4).map(s => ({ name: s.name, kind: 'Street', at: along(s.es[s.es.length >> 1], .5) })) : [];
  const strong = /\b(st|ave|blvd|rd|dr|ct|pl|ln|pkwy)$/.test(k) || DIRS.has(k.split(' ')[0]);
  out.push(...(strong ? [...st, ...nearby] : [...nearby.slice(0, 6), ...st, ...nearby.slice(6)])); return out.slice(0, 20);
}

const detail = h => [h.kind && cap(h.kind), h.addr && tidy(h.addr), h.city, lastFix && inTown(lastFix) && miles(R.dist(...lastFix, ...h.at)) + ' away'].filter(Boolean).join(', ');
let target = 'show', hitList = [], qn = 0;
const cap = s => s[0].toUpperCase() + s.slice(1);
function openSearch(t, value = '') { target = t; document.body.classList.add('search'); $('searchback').hidden = false; $('layersbtn').hidden = true; const q = $('q'); q.value = value; q.placeholder = t === 'from' ? 'Where from?' : t === 'to' ? 'Where to?' : 'Search Portland'; q.focus(); showHits(); }
function closeSearch() { document.body.classList.remove('search'); $('searchback').hidden = true; $('layersbtn').hidden = false; $('results').hidden = true; $('q').placeholder = 'Search Portland'; $('q').blur(); target = 'show'; }
async function showHits() {
  const me = ++qn, q = $('q').value, box = $('results'); let l = [];
  if (norm(q).length < 2) { if (target === 'from' && canLocate()) l.push({ name: 'My location', kind: 'Use GPS', me: true }); l.push(...store.get('recent', [])); }
  else { if (!G) { box.hidden = false; box.replaceChildren(el('p', '', 'Loading streets')); await ready; } try { l = await search(q); } catch (e) { console.error(e); } }
  if (me !== qn || !document.body.classList.contains('search')) return; hitList = l;
  box.replaceChildren(...l.map(h => { const b = el('button', '', el('b', '', h.name), el('small', '', h.me ? h.kind : detail(h))); b.onclick = () => pick(h); return b; }));
  const many = l.filter(h => h.nw).length > 1 && target === 'show'; if (many) { const b = el('button', 'all', el('b', '', 'Show all on the map')); b.onclick = () => showAll(q, l); box.prepend(b); }
  if (norm(q).length > 2) { const b = el('button', '', el('b', '', `Add “${q.trim()}”`), el('small', '', 'Not listed? Mark where it is. Saved on this phone')); b.onclick = () => { const t = target, name = q.trim(); closeSearch(); $('q').value = ''; adding = { name, t }; toast(`Tap the map where ${name} is.`, 9000); }; box.append(b); }
  if (!listed && norm(q).length > 1) box.prepend(el('p', '', 'Still loading businesses')); else if (!l.length) box.prepend(el('p', '', norm(q).length < 2 ? 'Try a place, an address like 1120 SW 5th Ave, or a corner like SE 26th and Clinton.' : 'Nothing found. Try fewer words, or the street address.'));
  box.hidden = false;
}
async function pick(h) {
  const t = target; closeSearch(); $('q').value = '';
  if (h.me) { const p = await whereAmI(); if (!p) return; h = { name: 'My location', at: p, live: true }; }
  else { const r = store.get('recent', []).filter(x => x.name !== h.name); store.set('recent', [{ name: h.name, kind: h.kind, addr: h.addr, at: h.at }, ...r].slice(0, 6)); }
  if (t === 'from' || t === 'to') { trip[t] = h; directions(); } else { map.easeTo({ center: h.at, zoom: Math.max(map.getZoom(), 15) }); place(h); }
}
$('q').addEventListener('focus', () => { if (!document.body.classList.contains('search')) openSearch('show', $('q').value); });
$('q').addEventListener('input', showHits); $('searchback').onclick = () => { $('q').value = ''; closeSearch(); };
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && hitList[0]) { if (target === 'show' && hitList.filter(h => h.nw).length > 1 && hitList[0].nw) showAll($('q').value, hitList); else pick(hitList[0]); } if (e.key === 'Escape') { $('q').value = ''; closeSearch(); } });

// All results as pins with a list, like a normal map app
let adding = null, found = []; const clearFound = () => { found.forEach(m => m.remove()); found = []; };
function showAll(q, l) {
  l = l.filter(h => h.nw).slice(0, 20); closeSearch(); if (view === 'trip') clearTrip(); drop?.remove(); drop = null; clearFound(); $('q').value = '';
  const open = h => { clearFound(); map.easeTo({ center: h.at, zoom: Math.max(map.getZoom(), 15) }); place(h, () => showAll(q, l)); };
  found = l.map(h => { const m = pin('pin small', h.at); m.getElement().title = h.name; m.getElement().addEventListener('click', e => { e.stopPropagation(); open(h); }); return m; });
  sheet('found', q.trim(), `${l.length} places, tap one for directions`, el('div', 'list', ...l.map(h => btn('', el('b', '', h.name), () => open(h))).map((b, i) => (b.append(el('small', '', detail(l[i]))), b))));
  const b = new maplibregl.LngLatBounds(); l.slice(0, 8).forEach(h => b.extend(h.at)); requestAnimationFrame(() => map.fitBounds(b, { padding: pad(), maxZoom: 15.5, duration: 500 }));
}

// ---------- bottom sheet
let view = '';
function sheet(name, title, sub, ...body) {
  view = name; if (name !== 'found') clearFound(); const s = $('sheet'), x = btn('ic', '', closeSheet); x.append(icon('close')); x.setAttribute('aria-label', 'Close');
  const h = el('h2', '', title); s.replaceChildren(...(title ? [el('header', '', el('div', '', h, sub && el('p', '', sub)), x)] : []), ...body.filter(Boolean)); s.hidden = false; s.scrollTop = 0; document.body.classList.add('open');
}
const sheetSize = new ResizeObserver(() => document.body.style.setProperty('--sheet', $('sheet').hidden ? '0px' : $('sheet').offsetHeight + 'px')); sheetSize.observe($('sheet'));
function closeSheet() { if (view === 'trip') clearTrip(); clearFound(); drop?.remove(); drop = null; view = ''; $('sheet').hidden = true; document.body.classList.remove('open'); }
function legend() {
  const sample = k => { const t = document.createElement('template'), c = isDark() ? k.dark : k.light; t.innerHTML = `<svg width="44" height="14" aria-hidden="true"><line x1="3" x2="41" y1="7" y2="7" stroke="${c}" stroke-width="${k.w * 1.4}" ${k.dash ? `stroke-dasharray="${k.dash.map(v => v * 5).join(' ')}"` : 'stroke-linecap="round"'}/></svg>`; return t.content.firstChild; };
  const row = (id, mark, name, text) => { const b = el('button', 'key', mark, el('span', '', name, el('small', '', text)), el('i', 'sw')); b.setAttribute('role', 'switch'); const set = () => b.setAttribute('aria-checked', !off.has(id)); set(); b.onclick = () => { off.has(id) ? off.delete(id) : off.add(id); store.set('off', [...off]); set(); for (const l of ['bike-' + id, 'case-' + id, id]) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', off.has(id) ? 'none' : 'visible'); }; return b; };
  const pic = c => { const i = el('span'); i.style.cssText = `width:18px;height:18px;border-radius:50%;background:${c};justify-self:center`; return i; };
  const all = Object.keys(CAT), flip = btn('plain', '', () => { const hide = all.some(i => !off.has(i)); all.forEach(i => hide ? off.add(i) : off.delete(i)); store.set('off', [...off]); restyle(); legend(); }); flip.textContent = all.some(i => !off.has(i)) ? 'Hide all route types' : 'Show all route types';
  sheet('legend', 'Bike route types', 'Categories from the city’s Portland by Bicycle map', ...CATS.map(c => c.length === 1 ? el('h3', '', c[0]) : row(c[0], sample(CAT[c[0]]), c[1], `${c[2]}. ${routes.miles[c[0]] || 0} mi`)), el('h3', '', 'Along the way'), ...PTS.map(p => row(p[0], pic(p[3]), p[1], p[2])), el('div', 'row', flip), about());
}
const about = () => { const p = el('p'); p.style.marginTop = '18px'; const a = (t, h) => { const l = el('a', '', t); l.href = h; l.target = '_blank'; l.rel = 'noopener'; return l; }; p.append('Bike routes, streets and address ranges: ', a('City of Portland open data', 'https://www.portlandmaps.com/metadata/index.cfm?&action=DisplayLayer&LayerID=54399'), ', provided as is. Businesses: ', a('Overture Maps Foundation', 'https://docs.overturemaps.org/attribution/'), ', including Foursquare, Meta, Microsoft and others, December 2026. Elevation: ', a('AWS Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'), ' (USGS 3DEP). Base map and more places: ', a('OpenFreeMap', 'https://openfreemap.org'), ', © OpenMapTiles, ', a('© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'), '. Data downloaded December 27, 2026. Conditions change, so follow signs and use your own judgment.'); return p; };
$('layersbtn').onclick = () => view === 'legend' ? closeSheet() : (view === 'trip' && clearTrip(), legend());

let drop = null;
const pin = (cls, at, moved) => { if (!at[0]) at = [-122.655, 45.523]; const m = new maplibregl.Marker({ element: el('div', cls), draggable: !!moved }).setLngLat(at).addTo(map); if (moved) m.on('dragend', () => { const p = m.getLngLat(); moved([p.lng, p.lat]); }); return m; };
function place(h, back) {
  drop?.remove(); drop = pin('pin', h.at);
  const out = (t, u) => { const a = el('a', '', t); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; }, more = el('p', 'links');
  if (h.link) more.append(out('Website', h.link)); if ((h.nw || h.addr) && !h.mine && !/neighborhood|city|park/i.test(h.kind)) more.append(out('Hours and reviews on Google', 'https://www.google.com/search?q=' + encodeURIComponent([h.name, h.addr, h.city || 'Portland OR'].filter(Boolean).join(' '))));
  if (h.mine) more.append(btn('plain', 'Remove my place', () => { const i = mine.findIndex(x => x.name === h.name && x.at[0] === h.at[0]); if (i >= 0) mine.splice(i, 1); store.set('mine', mine); store.set('recent', store.get('recent', []).filter(x => x.name !== h.name)); h.at = [0, 0]; closeSheet(); toast('Removed'); }));
  sheet('place', h.name, h.nw ? detail(h) : [h.kind && cap(h.kind), h.addr].filter(Boolean).join(', '), h.text && el('p', '', h.text), more.childNodes.length && more, el('div', 'row', btn('main', 'Directions', () => { trip.to = h; fromHere(); }), btn('plain', 'Start here', () => { trip.from = h; directions(); }), back && btn('plain', 'Back to results', back)));
}
map.on('click', e => {
  if (ride) return; const p = e.point, box = [[p.x - 12, p.y - 12], [p.x + 12, p.y + 12]], at = [e.lngLat.lng, e.lngLat.lat];
  if (adding) { const { name, t } = adding, d = { name, kind: 'My place', at }; adding = null; $('toast').hidden = true; mine.push(d); store.set('mine', mine); const h = { ...d, mine: true, conf: 10 }; finder.add(h); target = t; return pick(h); }
  const has = l => l.filter(i => map.getLayer(i)), pt = map.queryRenderedFeatures(box, { layers: has(['bikeshop', 'di', 'climb', 'poi']) })[0], ln = map.queryRenderedFeatures(box, { layers: has(Object.keys(CAT).map(i => 'bike-' + i)) })[0];
  if (view === 'trip' && (!trip.from || !trip.to)) { const h = { name: streetAt(at), at }; trip[trip.to ? 'from' : 'to'] = h; return directions(); }
  if (view === 'trip') return;
  if (pt) { const q = pt.properties, K = { di: 'Difficult intersection. Use caution', climb: 'Steep hill', bikeshop: 'Bike shop' }; return place({ name: q.name && q.name !== 'Climb' ? tidy(q.name) : K[q.type] || 'Place', kind: K[q.type] || (q.class || '').replace(/_/g, ' '), at: pt.geometry.coordinates.slice(), link: q.link }); }
  if (ln) { const q = ln.properties, k = CAT[q.cat]; return place({ name: q.name || k.name, kind: q.name ? k.name : '', text: q.note ? q.note + '.' : k.text + '.', at }); }
  place({ name: streetAt(at), kind: 'Dropped pin', at });
});
const tidy = s => s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Ne|Nw|Se|Sw)\b/g, x => x.toUpperCase()) : s;
const streetAt = at => { const s = G?.snap(at[0], at[1], e => G.name[e]); return s && s.d < 150 ? 'Near ' + G.names[G.name[s.e]] : 'Dropped pin'; };

// ---------- directions
const trip = { from: null, to: null, mode: store.get('mode', 'balanced'), bike: store.get('bike', 'bike'), r: null }; let pins = [];
const MODE = [['quiet', 'Calmest'], ['balanced', 'Balanced'], ['direct', 'Fastest'], ['scenic', 'Scenic']], RIDES = [['bike', 'Regular bike'], ['ebike', 'E-bike']];
const feet = m => Math.round(m * 3.28084 / 10) * 10 + ' ft';
// Trails worth naming, with the city's many spellings of one trail counted together
const trailsOf = r => { const t = {}; for (const [n, m] of Object.entries(r.trails)) { if (!/trail|path|corridor|esplanade|greenway|springwater|slough|crossing/i.test(n)) continue; const k = /springwater/i.test(n) ? 'Springwater Corridor' : /esplanade/i.test(n) ? 'Eastbank Esplanade' : /I-205/.test(n) ? 'I-205 Path' : /marine dr/i.test(n) ? 'Marine Drive Trail' : /willamette greenway/i.test(n) ? 'Willamette Greenway Trail' : n.replace(/^(N|S|E|W|NE|NW|SE|SW) /, ''); t[k] = (t[k] || 0) + m; } return Object.entries(t).filter(x => x[1] > 480).sort((x, y) => y[1] - x[1]).slice(0, 3); };
function profile(r) { // height along the ride
  const z = r.hills.map(h => h[1]), lo = Math.min(...z), hi = Math.max(...z), span = Math.max(30, hi - lo), X = d => (d / r.meters * 300).toFixed(1), Y = v => (56 - (v - lo) / span * 48).toFixed(1), line = r.hills.map(h => X(h[0]) + ' ' + Y(h[1])).join('L');
  const t = document.createElement('template'); t.innerHTML = `<svg class="hill" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="Height along the ride, from ${feet(lo)} to ${feet(hi)}"><path d="M0 60L${line}L300 60Z"/><path class="top" d="M${line}"/></svg>`;
  return el('div', 'hills', t.content.firstChild, el('small', '', `${feet(r.up)} of climbing` + (r.steep > .04 ? `, steepest block about ${Math.round(r.steep * 100)}%` : ', no steep blocks')));
}
const pad = () => innerWidth >= 760 ? { top: 90, right: 70, bottom: 60, left: 460 } : { top: 90, right: 60, bottom: Math.min(innerHeight * .56, $('sheet').offsetHeight) + 40, left: 40 };
function setRoute(r) { trip.r = r; routeData = r ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r.coords } } : empty; const was = dimmed; dimmed = !!r; map.getSource('route')?.setData(routeData); if (was !== dimmed) for (const id in CAT) for (const l of ['bike-', 'case-']) if (map.getLayer(l + id)) map.setPaintProperty(l + id, 'line-opacity', dimmed ? .3 : 1); }
function clearTrip() { trip.from = trip.to = null; pins.forEach(p => p.remove()); pins = []; setRoute(null); }
const stepText = (s, i, n) => { const on = s.name || (s.cls === 'path' ? 'the path' : 'the street'); if (!i) return 'Start on ' + on; const a = Math.abs(s.turn), side = s.turn > 0 ? 'right' : 'left'; return a < 25 ? 'Continue on ' + on : a < 55 ? `Bear ${side} on ${on}` : a > 160 ? 'Double back on ' + on : `Turn ${side} on ${on}`; };
const stepIcon = (s, i) => { const a = Math.abs(s.turn), r = s.turn > 0; return !i || a < 25 ? 'straight' : a > 160 ? 'uturn' : a < 55 ? (r ? 'sright' : 'sleft') : r ? 'right' : 'left'; };
const mainCat = s => Object.entries(s.cats).sort((a, b) => b[1] - a[1])[0][0];
async function directions(fit = true) {
  drop?.remove(); drop = null; pins.forEach(p => p.remove()); pins = [];
  const { from, to } = trip, f = (k, h, ph) => { const b = btn(`f ${k}${h ? '' : ' none'}`, '', () => openSearch(k)); b.append(el('span', '', h ? h.name : ph)); return b; };
  const swap = btn('ic', '', () => { [trip.from, trip.to] = [trip.to, trip.from]; directions(); }); swap.append(icon('swap')); swap.setAttribute('aria-label', 'Swap start and end');
  const ends = el('div', 'ends', el('div', '', f('from', from, 'Choose a start'), f('to', to, 'Choose where to')), swap);
  const ride = el('div', 'seg', ...RIDES.map(([id, name]) => { const b = btn('', name, () => { trip.bike = id; store.set('bike', id); directions(); }); b.setAttribute('aria-pressed', trip.bike === id); return b; }));
  const seg = el('div', 'seg modes', ...MODE.map(([id, name]) => { const b = btn('', '', () => { trip.mode = id; store.set('mode', id); directions(); }); b.append(el('span', '', name), el('small', '', '')); b.dataset.mode = id; b.setAttribute('aria-pressed', trip.mode === id); return b; }));
  if (from) pins.push(pin('pin a', from.at, at => { trip.from = { name: streetAt(at), at }; directions(false); })); if (to) pins.push(pin('pin', to.at, at => { trip.to = { name: streetAt(at), at }; directions(false); }));
  if (!from || !to) { setRoute(null); return sheet('trip', 'Bike directions', 'Search, or tap the map to set a point', ends, ride, seg); }
  if (!G) { sheet('trip', 'Bike directions', 'Loading streets', ends, ride, seg); await ready; if (!G || trip.from !== from || trip.to !== to) return; }
  const r = G.route(from.at, to.at, trip.mode, trip.bike); setRoute(r);
  if (!r) return sheet('trip', 'No route found', 'One end may be outside Portland or cut off from streets. Try moving a pin.', ends, ride, seg);
  const cats = Object.entries(r.by).filter(([, v]) => v > 15).sort((a, b) => b[1] - a[1]), onBike = r.meters - (r.by[''] || 0), col = c => c ? CAT[c][isDark() ? 'dark' : 'light'] : 'var(--dim)', nm = c => c ? CAT[c].name : 'Other streets';
  const sum = el('div', 'sum', el('b', '', mins(r.seconds)), el('span', '', `${miles(r.meters)}, ${Math.round(onBike / r.meters * 100)}% on city bike routes`));
  const mix = el('div', 'mix', ...cats.map(([c, v]) => { const i = el('i'); i.style.cssText = `flex:${v};background:${col(c)}`; return i; })), key = el('div', 'mixkey', ...cats.map(([c, v]) => { const i = el('i'); i.style.background = col(c); return el('span', '', i, `${nm(c)} ${miles(v)}`); }));
  const hard = (r.by.dc || 0) + (r.by.srdc || 0), list = el('ol', '', ...r.steps.map((s, i) => el('li', '', icon(stepIcon(s, i)), el('span', '', stepText(s, i), el('small', '', nm(mainCat(s)))), el('em', '', miles(s.L)))), el('li', '', icon('end'), el('span', '', 'Arrive at ' + to.name)));
  const start = canLocate() ? [btn('main', 'Start ride', () => startRide(false)), btn('plain', 'Preview', () => startRide(true))] : [btn('main', 'Preview ride', () => startRide(true))];
  const names = trailsOf(r), scenic = trip.mode === 'scenic' && el('p', 'why', ''), base = scenic && G.route(from.at, to.at, 'balanced', trip.bike);
  if (scenic) { const more = Math.round((r.seconds - base.seconds) / 60), gain = r.paths - base.paths; scenic.textContent = gain < 300 && r.green - base.green < 300 ? 'There is no longer path or green stretch close enough to this trip, so this is about the same as Balanced.' : `${more > 0 ? mins(more * 60) + ' longer than Balanced' : 'About as quick as Balanced'}, with ${miles(r.paths)} on car-free paths.`; }
  const via = names.length && el('p', '', 'Follows ' + names.map(n => `${n[0]} (${miles(n[1])})`).join(', ') + '.');
  sheet('trip', 'Bike directions', '', ends, ride, seg, sum, scenic, via, profile(r), mix, key, hard > 60 && el('p', '', `Take care: ${miles(hard)} of this is marked difficult by the city.`), el('div', 'row', ...start), list, el('p', '', `Time is an estimate: about ${trip.bike === 'ebike' ? 12 : 10} mph on the flat with stops, slower uphill. ` + (trip.bike === 'ebike' && r.by.mupu ? 'Some unpaved park trails do not allow e-bikes, so check signs. ' : '') + 'Some turn limits are not in the street data, so follow signs.'));
  if (fit) { const b = new maplibregl.LngLatBounds(); r.coords.forEach(c => b.extend(c)); requestAnimationFrame(() => map.fitBounds(b, { padding: pad(), maxZoom: 16, duration: 600 })); }
  // the time each kind of route would take, filled in one at a time so the screen stays quick
  for (const [id] of MODE) { const x = id === trip.mode ? r : (await nap(), trip.from === from && trip.to === to && view === 'trip' && G.route(from.at, to.at, id, trip.bike)); const s = seg.querySelector(`[data-mode=${id}] small`); if (!x || !s.isConnected) break; s.textContent = mins(x.seconds); };
}
// Start from the rider's location when they have not picked a start and the phone allows it
async function fromHere() { directions(); if (trip.from || !canLocate()) return; const p = await whereAmI(); if (p && inTown(p) && !trip.from && view === 'trip') { trip.from = { name: 'My location', at: p, live: true }; directions(); } }
$('go').onclick = fromHere;

// ---------- location
let lastFix = null, meMark = null, watch = null, follow = false, waiting = [];
const canLocate = () => 'geolocation' in navigator && isSecureContext && (document.permissionsPolicy || document.featurePolicy)?.allowsFeature('geolocation') !== false && !blocked;
let blocked = false;
const NOGPS = () => self !== top ? 'Live location is not available in this preview. Tap the map to set your start.' : 'Location is off. Allow location for this page in your browser settings, or tap the map to set your start.';
function showMe(at, heading) { if (!meMark) meMark = new maplibregl.Marker({ element: el('div', 'me'), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(at).addTo(map); meMark.setLngLat(at); const h = heading != null && !isNaN(heading); meMark.getElement().classList.toggle('dir', h); if (h) meMark.setRotation(heading); }
function onFix(p) { const c = p.coords, at = [c.longitude, c.latitude]; lastFix = at; waiting.splice(0).forEach(f => f(at)); if (ride && !ride.sim) rideAt(at, c.speed > 1 ? c.heading : null, c.accuracy); else if (!ride) { showMe(at, c.speed > 1 ? c.heading : null); if (follow) map.easeTo({ center: at }); } }
function startWatch() { if (watch != null) return; watch = navigator.geolocation.watchPosition(onFix, e => { if (e.code === 1) { blocked = true; navigator.geolocation.clearWatch(watch); watch = null; follow = false; $('locate').classList.remove('on'); toast(NOGPS()); } else if (!lastFix) toast('Still looking for your location.'); waiting.splice(0).forEach(f => f(null)); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }); }
function whereAmI() { if (!canLocate()) { toast(NOGPS()); return Promise.resolve(null); } if (lastFix && watch != null) return Promise.resolve(lastFix); return new Promise(res => { waiting.push(res); startWatch(); }); }
const inTown = p => p[0] > -122.84 && p[0] < -122.47 && p[1] > 45.42 && p[1] < 45.66;
$('locate').onclick = async () => { if (ride) { ride.free = false; return rideCam(); } const p = await whereAmI(); if (!p) return; showMe(p); if (!inTown(p)) return toast('You are outside the area this map covers.'); follow = true; $('locate').classList.add('on'); map.easeTo({ center: p, zoom: Math.max(15.5, map.getZoom()) }); };
map.on('dragstart', () => { follow = false; $('locate').classList.remove('on'); if (ride) { ride.free = true; $('locate').classList.remove('on'); } });
map.on('rotate', () => { const b = map.getBearing(); $('north').hidden = !!ride || Math.abs(b) < 1; $('north').firstChild.style.transform = `rotate(${-b}deg)`; }); $('north').onclick = () => map.easeTo({ bearing: 0, pitch: 0 });

// ---------- ride mode
let ride = null, lock = null, voice = store.get('voice', true);
const say = t => { if (!voice || !('speechSynthesis' in window)) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t.replace(/\b(SE|SW|NE|NW|N|S|E|W)\b(?= )/g, d => ({ SE: 'Southeast', SW: 'Southwest', NE: 'Northeast', NW: 'Northwest', N: 'North', S: 'South', E: 'East', W: 'West' })[d]).replace(/\bAve\b/g, 'Avenue').replace(/\bSt\b(?!\s[A-Z])/g, 'Street').replace(/\bBlvd\b/g, 'Boulevard').replace(/\bPkwy\b/g, 'Parkway').replace(/ ft\b/, ' feet').replace(/ mi\b/, ' miles')); u.lang = 'en-US'; speechSynthesis.speak(u); } catch {} };
const setVoice = () => { $('voice').setAttribute('aria-pressed', voice); }; setVoice(); $('voice').onclick = () => { voice = !voice; store.set('voice', voice); setVoice(); if (!voice) window.speechSynthesis?.cancel(); toast(voice ? 'Voice on' : 'Voice off', 1500); };
const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }; document.addEventListener('visibilitychange', () => { if (ride && !document.hidden) wake(); });
function startRide(sim) {
  ride = { r: trip.r, sim, done: 0, off: 0, said: {}, free: false, bear: 0 }; document.body.classList.add('ride'); $('banner').hidden = false; pins[0]?.remove(); wake();
  ride.big = el('b'); ride.eta = el('b'); const s = btn('', 'End', endRide);
  sheet('ride', '', '', el('div', 'ridebar', el('div', '', ride.big, el('small', '', 'to go')), el('div', '', ride.eta, el('small', '', sim ? 'arrival (preview)' : 'arrival')), s));
  if (sim) { let d = 0, last = performance.now(); const tick = now => { if (!ride?.sim) return; d += Math.min(200, now - last) / 1000 * (window.previewSpeed || 28); last = now; rideAt(pointAt(ride.r, Math.min(d, ride.r.meters)), null, 5); if (ride) ride.t = setTimeout(() => tick(performance.now()), 120); }; tick(last); }
  else { startWatch(); if (lastFix) rideAt(lastFix, null, 10); }
}
const clockAt = (r, d) => { const c = r.clock; let i = 1; while (i < c.length - 1 && c[i][0] < d) i++; const [a, s] = c[i - 1], [b, t] = c[i]; return s + (t - s) * Math.max(0, Math.min(1, (d - a) / (b - a || 1))); };
function pointAt(r, d) { let i = 1; while (i < r.cum.length - 1 && r.cum[i] < d) i++; const a = r.coords[i - 1], b = r.coords[i], t = Math.max(0, Math.min(1, (d - r.cum[i - 1]) / (r.cum[i] - r.cum[i - 1] || 1))); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
function locateOn(r, at, done) { // nearest point on the route, favouring the part just ahead
  let best = null; for (let i = 1; i < r.coords.length; i++) { const h = R.nearest([r.coords[i - 1], r.coords[i]], ...at), a = r.cum[i - 1] + h.along, s = h.d + (a < done - 40 ? 60 : a > done + 400 ? 40 : 0); if (!best || s < best.s) best = { s, d: h.d, along: a, i }; } return best;
}
function rideAt(at, heading, acc) {
  let r = ride.r; const h = locateOn(r, at, ride.done);
  if (h.d > Math.max(35, Math.min(acc || 0, 60) * 1.2)) { if (++ride.off >= 3 && G) { const n = G.route(at, trip.to.at, trip.mode, trip.bike); if (n) { ride.r = r = n; ride.done = 0; ride.off = 0; ride.said = {}; setRoute(n); say('New route'); toast('New route from here', 2500); return rideAt(at, heading, acc); } } } else { ride.off = 0; ride.done = h.along; }
  const on = h.d <= 25, a = r.coords[h.i - 1], b = r.coords[h.i]; ride.at = on ? pointAt(r, h.along) : at; ride.bear = heading != null && !isNaN(heading) ? heading : on ? R.bearing(a, b) : ride.bear; showMe(ride.at, ride.bear);
  const left = r.meters - ride.done, k = r.steps.findIndex((s, i) => i && r.cum[s.at] > ride.done + 4), s = r.steps[k], to = s ? r.cum[s.at] - ride.done : left;
  $('turnicon').replaceChildren(icon(s ? stepIcon(s, k) : 'end', 64)); $('turndist').textContent = to < 15 && s ? 'Now' : miles(to); $('turntext').textContent = s ? stepText(s, k) : 'Arrive at ' + trip.to.name;
  ride.big.textContent = miles(left); ride.eta.textContent = new Date(Date.now() + (r.seconds - clockAt(r, ride.done)) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const key = s ? k : 'end', tell = ride.said[key] || 0; if (s && to < 30 && tell < 2) { ride.said[key] = 2; say(stepText(s, k)); } else if (s && to < 160 && to > 60 && tell < 1) { ride.said[key] = 1; say(`In ${miles(to)}, ${stepText(s, k).toLowerCase().replace(s.name.toLowerCase(), s.name)}`); }
  if (left < 20) { say('You have arrived'); toast('You have arrived'); return endRide(); }
  if (!ride.free) rideCam();
}
function rideCam() { if (!ride?.at) return; $('locate').classList.add('on'); map.easeTo({ center: ride.at, zoom: 17, bearing: ride.bear, pitch: 45, padding: { top: innerHeight * .34, bottom: 90, left: 0, right: 0 }, duration: ride.sim ? 260 : 900, easing: t => t }); }
function endRide() { clearTimeout(ride?.t); ride = null; try { lock?.release(); } catch {} document.body.classList.remove('ride'); $('banner').hidden = true; $('locate').classList.remove('on'); if (!canLocate()) { meMark?.remove(); meMark = null; } map.easeTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 400 }); map.once('moveend', () => { if (!ride && trip.to) directions(); }); }

if (self === top && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
