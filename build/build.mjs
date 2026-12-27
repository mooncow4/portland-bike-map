// Builds the app's data files from City of Portland open data and OpenFreeMap (OpenStreetMap) tiles.
// Usage: node build.mjs <raw dir> <out dir>
import fs from 'fs'; import zlib from 'zlib'; import { createRequire } from 'module';
const [RAW, OUT] = process.argv.slice(2), req = createRequire(process.env.NPM_DIR + '/x.js');
const { VectorTile } = req('@mapbox/vector-tile'), { default: Pbf } = await import(process.env.NPM_DIR + '/node_modules/pbf/index.js'), vtpbf = req('vt-pbf');
const br = {}; { const m = { exports: br }; new Function('module', 'exports', fs.readFileSync(new URL('../router.js', import.meta.url), 'utf8'))(m, br); }
const { dist, bearing, nearest } = br.BikeRouter, J = f => JSON.parse(fs.readFileSync(`${RAW}/${f}`));
const save = (f, d) => { const s = typeof d === 'string' ? d : JSON.stringify(d); fs.writeFileSync(`${OUT}/${f}`, s); console.log(f, (s.length / 1e6).toFixed(2), 'MB, gz', (zlib.gzipSync(s).length / 1e6).toFixed(2)); };

// ---------- names
const KEEP = /^(N|S|E|W|NE|NW|SE|SW|NB|SB|EB|WB|US|I\d*|MLK)$/;
function title(s) {
  if (!s || /UNNAMED|^\s*$|^I-?\d+ FWY/.test(s)) return '';
  return s.trim().replace(/\s+/g, ' ').split(' ').map(w => KEEP.test(w.toUpperCase()) ? w.toUpperCase() : /^\d/.test(w) ? w.toLowerCase()
    : (w[0].toUpperCase() + w.slice(1).toLowerCase()).replace(/^Mc(\w)/, (_, c) => 'Mc' + c.toUpperCase()).replace(/-(\w)/g, (_, c) => '-' + c.toUpperCase())).join(' ')
    .replace(/\bBrg\b/, 'Bridge').replace(/\b(I)(5|84|205|405)\b/, 'I-$2');
}
const LONG = { Southeast: 'SE', Southwest: 'SW', Northeast: 'NE', Northwest: 'NW', North: 'N', South: 'S', East: 'E', West: 'W' };
const SUF = { Street: 'St', Avenue: 'Ave', Boulevard: 'Blvd', Drive: 'Dr', Court: 'Ct', Place: 'Pl', Road: 'Rd', Lane: 'Ln', Parkway: 'Pkwy', Terrace: 'Ter', Highway: 'Hwy', Circle: 'Cir' };
const short = n => { const w = n.split(' '); if (w.length > 1 && LONG[w[0]]) w[0] = LONG[w[0]]; const l = w.length - 1; if (l && SUF[w[l]]) w[l] = SUF[w[l]]; return w.join(' '); };

// ---------- city bike routes
const CAT = { NG: 'ng', SR_LT: 'sr', BBL: 'pbl', BL: 'bl', BL_VHT: 'bl', 'BL-MUP': 'bl', 'BL-SR_LT': 'bl', 'BL-SR_MT': 'bl', MUP_P: 'mup', MUP_U: 'mupu', SC: 'sw', SR_MT: 'wol', SR_DC: 'srdc', DC: 'dc', 'BL-DC': 'dc', 'SR_MT-DC': 'dc' };
const NOTE = { BL_VHT: 'Very high traffic beside this lane', 'BL-MUP': 'Bike lane one way, path the other way', 'BL-SR_LT': 'Bike lane one way, shared low traffic street the other way', 'BL-SR_MT': 'Bike lane one way, shared busier street the other way', 'BL-DC': 'Bike lane one way, difficult the other way', 'SR_MT-DC': 'Shared street one way, difficult the other way' };
const r5 = c => [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5];
const bikes = []; let unlabelled = 0;
for (const f of J('city183.json').features) {
  const p = f.properties, cat = CAT[p.ConnectionType]; if (!cat) { unlabelled++; continue; }
  const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const c of parts) { const b = { cat, note: NOTE[p.ConnectionType], name: title(p.StreetName), c: c.map(r5).filter((q, i, a) => !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]) }; if (b.c.length > 1) bikes.push(b); }
}
console.log('bike segments', bikes.length, 'without a category in the city data', unlabelled);
const miles = {}; for (const b of bikes) { let L = 0; for (let i = 1; i < b.c.length; i++) L += dist(...b.c[i - 1], ...b.c[i]); b.L = L; miles[b.cat] = (miles[b.cat] || 0) + L / 1609.34; }
for (const k in miles) miles[k] = Math.round(miles[k]); console.log(miles);

// ---------- street graph
const TYPE = t => t >= 1200 && t < 1300 ? 'trunk' : (t >= 1300 && t < 1400) || t === 5301 ? 'primary' : t >= 1400 && t < 1450 ? 'secondary' : (t >= 1450 && t < 1500) || (t >= 5400 && t < 5500) ? 'tertiary' : t === 1700 ? 'service' : t === 1800 || t === 1950 ? 'rough' : 'residential';
const nodes = [], nodeId = new Map(), edges = [];
// a few corner ids in the city data are used twice, miles apart, so an id only counts when the place agrees
const node = (key, c) => { const l = nodeId.get(key) || []; for (const i of l) if (dist(...nodes[i], ...c) < 25) return i; nodeId.set(key, [...l, nodes.length]); nodes.push(c); return nodes.length - 1; };
for (const f of J('streets.json')) {
  const p = f.properties, g = f.geometry; if (!g) continue;
  const c = (g.type === 'LineString' ? g.coordinates : g.coordinates.flat()).map(r5); if (c.length < 2) continue;
  const a = node(p.PDX_F_NODE + ':' + p.F_ZLEV, c[0]), b = node(p.PDX_T_NODE + ':' + p.T_ZLEV, c[c.length - 1]);
  if (a === b && c.length < 4) continue;
  edges.push({ a, b, c, name: title(p.FULL_NAME), cls: TYPE(p.TYPE), one: p.DIRECTION, adr: [p.LEFTADD1, p.LEFTADD2, p.RGTADD1, p.RGTADD2].map(Number), city: p.LCITY || p.RCITY || '', cat: '' });
}
console.log('streets', edges.length, 'nodes', nodes.length);
const CELL = .0015, key = (x, y) => Math.floor(x / CELL) * 1e6 + Math.floor(y / CELL);
function index(list) { const m = new Map(); list.forEach((o, i) => { const s = new Set(); for (let k = 1; k < o.c.length; k++) { const [ax, ay] = o.c[k - 1], [bx, by] = o.c[k], n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / CELL * 2) + 1; for (let j = 0; j <= n; j++) s.add(key(ax + (bx - ax) * j / n, ay + (by - ay) * j / n)); } for (const k of s) { if (!m.has(k)) m.set(k, []); m.get(k).push(i); } }); return m; }
const near = (m, p) => { const s = new Set(); for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (const i of m.get(key(p[0] + dx * CELL, p[1] + dy * CELL)) || []) s.add(i); return s; };
const mid = (c, f) => { let T = 0; const d = []; for (let i = 1; i < c.length; i++) T += d[i] = dist(...c[i - 1], ...c[i]); let r = T * f; for (let i = 1; i < c.length; i++) { if (r <= d[i] || i === c.length - 1) { const t = d[i] ? Math.min(1, r / d[i]) : 0; return { p: [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t], b: bearing(c[i - 1], c[i]) }; } r -= d[i]; } };
const skew = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
function match(o, list, idx, max) { // which item in list runs along o, by three samples
  const votes = {}; for (const f of [.2, .5, .8]) { const m = mid(o.c, f); let best = null; for (const i of near(idx, m.p)) { const h = nearest(list[i].c, ...m.p); if (h.d < max && skew(m.b, bearing(list[i].c[h.i], list[i].c[h.i + 1])) < 25 && (!best || h.d < best.d)) best = { d: h.d, i }; } if (best) (votes[list[best.i].cat ?? 'x'] ||= []).push(best.i); }
  const w = Object.entries(votes).sort((a, b) => b[1].length - a[1].length)[0]; return w && w[1].length >= 2 ? w[1][0] : -1;
}
const bi = index(bikes); let onStreet = 0;
const ONSTREET = new Set(['ng', 'sr', 'pbl', 'bl', 'wol', 'srdc', 'dc']), streetBikes = bikes.filter(b => ONSTREET.has(b.cat)), si = index(streetBikes);
for (const e of edges) { let k = match(e, streetBikes, si, 9); if (k >= 0) { e.cat = streetBikes[k].cat; onStreet++; } }
const ei = index(edges); const paths = [];
for (const b of bikes) { const k = match({ c: b.c }, edges, ei, 9); if (k < 0 || !edges[k].cat || !ONSTREET.has(b.cat)) paths.push(b); }
console.log('street edges on a bike route', onStreet, 'bike segments added as their own paths', paths.length, paths.reduce((o, b) => (o[b.cat] = (o[b.cat] || 0) + 1, o), {}));

// the city leaves many paths unnamed, so take the name of the OpenStreetMap path running along it
const named = [];
for (const f of fs.readdirSync(`${RAW}/tl`).filter(f => f.startsWith('14-'))) { const [z, x, y] = f.replace('.pbf', '').split('-').map(Number), L = new VectorTile(new Pbf(fs.readFileSync(`${RAW}/tl/${f}`))).layers.transportation_name; if (!L) continue;
  for (let i = 0; i < L.length; i++) { const q = L.feature(i), p = q.properties; if (p.class !== 'path' || !p.name) continue; const g = q.toGeoJSON(x, y, z).geometry; for (const c of g.type === 'LineString' ? [g.coordinates] : g.coordinates) if (c.length > 1) named.push({ c, name: p.name, cat: p.name }); } }
const ni = index(named); let given = 0; for (const b of paths) if (!b.name) { const k = match(b, named, ni, 16); if (k >= 0) { b.name = short(named[k].name); given++; } } console.log('paths named from OpenStreetMap', given);
// add paths, then join their ends to each other and to streets
const isPath = e => e.path; const cuts = new Map();
const pn = new Map(); const pathNodes = [];
const pathNode = c => { for (const i of pathNodes) if (Math.abs(nodes[i][0] - c[0]) < 6e-5 && Math.abs(nodes[i][1] - c[1]) < 5e-5 && dist(...nodes[i], ...c) < 4) return i; const i = nodes.length; nodes.push(c); pathNodes.push(i); return i; };
for (const b of paths) { const a = pathNode(b.c[0]), z = pathNode(b.c[b.c.length - 1]); if (a === z && b.L < 20) continue; edges.push({ a, b: z, c: b.c, name: b.name, cls: 'path', one: 1, adr: [0, 0, 0, 0], city: '', cat: b.cat, path: true }); }
const all = index(edges), deg = new Uint16Array(nodes.length); for (const e of edges) { deg[e.a]++; deg[e.b]++; }
let joined = 0, links = [];
for (const n of pathNodes) {
  const p = nodes[n]; let bn = null, be = null;
  for (const i of near(all, p)) { const e = edges[i]; if (e.a === n || e.b === n || e.cls === 'trunk' && !e.cat) continue;
    for (const v of [e.a, e.b]) { const d = dist(...nodes[v], ...p); if (d < 14 && (!bn || d < bn.d)) bn = { d, v }; }
    const h = nearest(e.c, ...p); if (h.d < (e.path ? 5 : 14) && (!be || h.d < be.d)) be = { d: h.d, i, h }; }
  if (bn && (!be || bn.d < be.d + 6)) links.push([n, bn.v]);
  else if (be) { if (!cuts.has(be.i)) cuts.set(be.i, []); cuts.get(be.i).push({ n, h: be.h }); } else continue;
  joined++;
}
console.log('path ends', pathNodes.length, 'joined to the network', joined);
const final = [];
edges.forEach((e, i) => {
  const cs = cuts.get(i); if (!cs) return final.push(e);
  cs.sort((x, y) => x.h.along - y.h.along); let T = 0; for (let k = 1; k < e.c.length; k++) T += dist(...e.c[k - 1], ...e.c[k]);
  let a = e.a, from = 0, prev = [e.c[0]], k0 = 1; const lerp = (u, v, f) => u && v ? Math.round((u + (v - u) * f) / 2) * 2 + u % 2 : 0;
  const part = (b, c, f0, f1) => final.push({ ...e, a, b, c, adr: [lerp(e.adr[0], e.adr[1], f0), lerp(e.adr[0], e.adr[1], f1), lerp(e.adr[2], e.adr[3], f0), lerp(e.adr[2], e.adr[3], f1)] });
  for (const { n, h } of cs) { const c = prev.concat(e.c.slice(k0, h.i + 1), [h.p]); const j = nodes.length; nodes.push(h.p); links.push([n, j]); part(j, c, from, h.along / T); a = j; prev = [h.p]; k0 = h.i + 1; from = h.along / T; }
  part(e.b, prev.concat(e.c.slice(k0)), from, 1);
});
for (const [a, b] of links) final.push({ a, b, c: [nodes[a], nodes[b]], name: '', cls: 'path', one: 1, adr: [0, 0, 0, 0], city: '', cat: '' });
// Medians split some streets in two, but bikes cross where the greenway carries on. Bridge those gaps.
const touch = new Map(), sideBy = new Set(); for (const e of final) { sideBy.add(e.a + ',' + e.b); sideBy.add(e.b + ',' + e.a); if (e.cat && e.name) for (const n of [e.a, e.b]) { if (!touch.has(n)) touch.set(n, new Map()); touch.get(n).set(e.name, e.cat); } }
const cellOf = new Map(); for (const n of touch.keys()) { const k = key(...nodes[n]); if (!cellOf.has(k)) cellOf.set(k, []); cellOf.get(k).push(n); } let gaps = 0;
for (const [n, names] of touch) for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) for (const o of cellOf.get(key(nodes[n][0] + dx * CELL, nodes[n][1] + dy * CELL)) || []) { if (o <= n || sideBy.has(n + ',' + o) || dist(...nodes[n], ...nodes[o]) > 16) continue; for (const [nm, cat] of touch.get(o)) if (names.has(nm) && (cat === 'ng' || names.get(nm) === 'ng')) { final.push({ a: n, b: o, c: [nodes[n], nodes[o]], name: nm, cls: 'path', one: 1, adr: [0, 0, 0, 0], city: '', cat: 'ng' }); gaps++; break; } }
console.log('median gaps bridged on greenways', gaps);
// keep the largest connected piece
const par = nodes.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
for (const e of final) par[find(e.a)] = find(e.b); const size = {}; for (const e of final) { const r = find(e.a); size[r] = (size[r] || 0) + 1; }
const main = +Object.entries(size).sort((a, b) => b[1] - a[1])[0][0], keep = final.filter(e => find(e.a) === main);
console.log('edges', final.length, 'kept in the main network', keep.length, 'bike-route edges left out', final.filter(e => e.cat && find(e.a) !== main).length);

const enc1 = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | v & 31) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
const encode = pts => { let a = 0, o = 0, s = ''; for (const [x, y] of pts) { const Y = Math.round(y * 1e5), X = Math.round(x * 1e5); s += enc1(Y - a) + enc1(X - o); a = Y; o = X; } return s; };
const order = new Map(), key2 = n => Math.round(nodes[n][1] * 400) * 1e6 + Math.round((nodes[n][0] + 200) * 1e4);
[...new Set(keep.flatMap(e => [e.a, e.b]))].sort((a, b) => key2(a) - key2(b)).forEach((n, i) => order.set(n, i));
keep.sort((x, y) => order.get(x.a) - order.get(y.a));
const uniq = () => { const m = new Map([['', 0]]); return { i: v => { if (!m.has(v)) m.set(v, m.size); return m.get(v); }, l: () => [...m.keys()] }; };
const N = uniq(), C = uniq(), K = uniq(), T = uniq(), g = { a: [], b: [], name: [], cls: [], cat: [], flag: [], geom: [] }, ad = { adr: [], city: [] }; let pa = 0;
for (const e of keep) {
  const a = order.get(e.a), b = order.get(e.b); g.a.push(a - pa); pa = a; g.b.push(b - a); g.name.push(N.i(e.name)); g.cls.push(C.i(e.cls)); g.cat.push(K.i(e.cat));
  const contra = e.cat === 'ng'; g.flag.push(contra ? 0 : e.one === 2 ? 2 : e.one === 3 ? 1 : 0);
  g.geom.push(e.c.length > 2 ? encode(e.c.slice(1, -1)) : 0);
  ad.adr.push(e.adr.some(v => v) ? e.adr : 0); ad.city.push(T.i(e.city));
}
save('streets.json', { names: N.l(), classes: C.l(), cats: K.l(), nodes: encode([...order.keys()].map(n => nodes[n])), ...g });
save('addresses.json', { cities: T.l(), ...ad });

// ---------- bike routes for display, neighbouring pieces of one route joined
const ends = new Map(), k5 = p => p[0].toFixed(5) + ',' + p[1].toFixed(5);
bikes.forEach((b, i) => { for (const p of [b.c[0], b.c[b.c.length - 1]]) { const k = k5(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
const used = new Set(), feats = []; const same = (x, y) => x.cat === y.cat && x.name === y.name && x.note === y.note;
bikes.forEach((b, i) => { if (used.has(i)) return; used.add(i); let c = b.c.slice(), again = true;
  while (again) { again = false; for (const end of [0, 1]) { const p = end ? c[c.length - 1] : c[0], j = (ends.get(k5(p)) || []).find(j => !used.has(j) && same(bikes[j], b)); if (j === undefined) continue; used.add(j); again = true; let d = bikes[j].c; const s = k5(d[0]) === k5(p); if (end) c = c.concat((s ? d : d.slice().reverse()).slice(1)); else c = (s ? d.slice().reverse() : d).slice(0, -1).concat(c); } }
  feats.push({ type: 'Feature', properties: { cat: b.cat, ...(b.name && { name: b.name }), ...(b.note && { note: b.note }) }, geometry: { type: 'LineString', coordinates: c } }); });
const pts = J('city206.json').features.filter(f => ['CLIMB', 'DI', 'BIKESHOP', 'NOTE'].includes(f.properties.Type)).map(f => { const p = f.properties, link = /^https?:\/\/(?!(www\.)?bing|binged)/.test(p.LinkPath || '') ? p.LinkPath : undefined; return { type: 'Feature', properties: { type: p.Type.toLowerCase(), name: (p.Description || '').replace(/\s+/g, ' ').trim(), rot: p.Rotation || 0, ...(link && { link }) }, geometry: { type: 'Point', coordinates: r5(f.geometry.coordinates) } }; });
save('routes.json', { miles, lines: { type: 'FeatureCollection', features: feats }, points: { type: 'FeatureCollection', features: pts } });

// ---------- base map tiles: only the layers and names the app draws
const LAY = ['water', 'waterway', 'landcover', 'park', 'landuse', 'aeroway', 'transportation', 'transportation_name', 'water_name', 'place', 'poi'];
const FIX = JSON.parse(fs.readFileSync(new URL('./corrections.json', import.meta.url))).filter(f => !f.add), fixed = (n, lon, lat) => FIX.find(f => new RegExp(f.was).test(n.toLowerCase()) && dist(lon, lat, ...f.near) < 80);
const POI = { cafe: 1, bakery: 1, ice_cream: 1, restaurant: 1, fast_food: 1, bar: 1, beer: 1, grocery: 1, shop: 1, toilets: 1, drinking_water: 1, bicycle: 1, bicycle_rental: 1, library: 1, museum: 1, theatre: 1, cinema: 1, hospital: 1, pharmacy: 1, park: 1, garden: 1, dog_park: 1, playground: 1, school: 1, college: 1, stadium: 1, lodging: 1, post: 1, town_hall: 1, attraction: 1, sports_centre: 1, railway: 1, bank: 1, zoo: 1, golf: 1, art_gallery: 1, clothing_store: 1, music: 1, doctors: 1, dentist: 1, veterinary: 1, place_of_worship: 1, fuel: 1, laundry: 1, hairdresser: 1, campsite: 1, swimming_pool: 1 };
const DRAW = new Set(['cafe', 'bakery', 'ice_cream', 'grocery', 'toilets', 'drinking_water', 'bicycle', 'library', 'museum', 'park', 'hospital', 'school', 'college', 'stadium', 'attraction', 'zoo', 'theatre', 'beer', 'railway']);
const tiles = {}, places = new Map(); let rawBytes = 0;
for (const f of fs.readdirSync(`${RAW}/tl`)) {
  const [z, x, y] = f.replace('.pbf', '').split('-').map(Number), t = new VectorTile(new Pbf(fs.readFileSync(`${RAW}/tl/${f}`))), layers = {};
  for (const n of LAY) { const L = t.layers[n]; if (!L) continue; const fe = [];
    for (let i = 0; i < L.length; i++) { const q = L.feature(i), p = q.properties; let o = null; const name = p['name:en'] || p['name:latin'] || p.name;
      if (n === 'transportation') { if (['aerialway', 'ferry'].includes(p.class) || /platform|corridor/.test(p.subclass || '')) continue; if (p.class === 'service' && z < 14) continue; o = { class: p.class, ...(p.subclass && { subclass: p.subclass }), ...(p.brunnel && { brunnel: p.brunnel }), ...(p.ramp && { ramp: 1 }) }; }
      else if (n === 'transportation_name') { if (!name && !p.ref) continue; o = { class: p.class, name: short(name || p.ref), ...(p.ref && { ref: p.ref }) }; }
      else if (n === 'place') { if (!name || (p.class === 'suburb' || p.class === 'neighbourhood' || p.class === 'quarter') && z < 11) continue; o = { class: p.class, name, rank: p.rank || 9 }; if (z === 14) add(name, p.class === 'city' || p.class === 'town' ? 'City' : 'Neighborhood', q, x, y); }
      else if (n === 'poi') { if (z < 14 || !name && !['toilets', 'drinking_water'].includes(p.class) || !POI[p.class]) continue; const at = where(q, x, y), fx = name && fixed(name, ...at); if (name) add(fx ? fx.name : name, fx ? fx.kind : p.subclass || p.class, q, x, y); if (!DRAW.has(p.class)) continue; o = { class: p.class, name: (fx && fx.name) || name || (p.class === 'toilets' ? 'Restroom' : 'Water'), rank: p.rank || 99 }; }
      else if (n === 'water_name' || n === 'waterway') o = { class: p.class, ...(name && { name }) };
      else if (n === 'park') { if (q.type === 1 || /historic|protected_site/i.test(p.class) || /historic/i.test(p.name || '')) continue; o = { class: p.class }; }
      else if (n === 'landuse') { if (!['cemetery', 'hospital', 'school', 'university', 'college', 'industrial', 'railway', 'stadium', 'pitch'].includes(p.class)) continue; o = { class: p.class }; }
      else o = { class: p.class, ...(p.subclass && { subclass: p.subclass }) };
      const w = { type: q.type, id: undefined, properties: o, loadGeometry: () => q.loadGeometry(), extent: L.extent }; fe.push(w); }
    if (fe.length) layers[n] = { version: 2, name: n, extent: L.extent, length: fe.length, feature: i => fe[i] }; }
  function where(q, x, y) { const g = q.loadGeometry()[0][0], n = 2 ** 14; return [(x + g.x / 4096) / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + g.y / 4096) / n))) * 180 / Math.PI]; }
  function add(name, kind, q, x, y) { const g = q.loadGeometry()[0][0]; if (g.x < 0 || g.y < 0 || g.x >= 4096 || g.y >= 4096) return; const [lon, lat] = where(q, x, y); const k = name.toLowerCase() + '|' + Math.round(lon * 300) + '|' + Math.round(lat * 400); if (!places.has(k)) places.set(k, [name, kind.replace(/_/g, ' '), +lon.toFixed(5), +lat.toFixed(5)]); }
  const b = Buffer.from(vtpbf.fromVectorTileJs({ layers })); rawBytes += b.length; tiles[`${z}/${x}/${y}`] = zlib.deflateSync(b, { level: 9 }).toString('base64');
}
console.log('tiles', Object.keys(tiles).length, 'uncompressed MB', (rawBytes / 1e6).toFixed(1));
save('basemap.json', tiles); save('places.json', '[\n' + [...places.values()].map(v => JSON.stringify(v)).join(',\n') + '\n]'); console.log('places', places.size);
