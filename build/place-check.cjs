// Compares each business's pin with its street address, using the city's address ranges. Far off pins move to the address.
const fs = require('fs'), J = f => JSON.parse(fs.readFileSync(`${__dirname}/../data/${f}`)), { BikeRouter: R } = require('../router.js'), { PlaceSearch: S } = require('../search.js');
const G = new R.Graph(J('streets.json')), A = J('addresses.json'), B = J('businesses.json'), by = new Map();
for (let e = 0; e < G.m; e++) if (G.name[e] && A.adr[e]) { const k = S.norm(G.names[G.name[e]]); if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
function geo(a, lon, lat) { const m = /^(\d+)\s+(.+)$/.exec(S.norm(a)); if (!m) return null; const w = m[2].split(' '); let es; for (let n = Math.min(6, w.length); n >= 2 && !es; n--) es = by.get(w.slice(0, n).join(' ')); if (!es) return null; let best = null;
  for (const e of es) for (const i of [0, 2]) { const [p, q] = A.adr[e].slice(i, i + 2), lo = Math.min(p, q), hi = Math.max(p, q); if (!hi || +m[1] < lo || +m[1] > hi) continue; const g = G.geo[e], f = hi === lo ? .5 : (m[1] - p) / (q - p), u = g[0], v = g[g.length - 1], at = [u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f], d = R.dist(lon, lat, ...at); if (!best || d < best.d) best = { d, at }; } return best; }
let found = 0, moved = 0; const gaps = [], ex = [];
for (let i = 0; i < B.name.length; i++) { if (!B.addr[i]) continue; const lon = B.lon[i] / 1e5 - 123, lat = B.lat[i] / 1e5 + 45, g = geo(B.addr[i], lon, lat); if (!g) continue; found++; gaps.push(g.d); if (g.d > 300) { moved++; if (moved % 90 === 1) ex.push([B.name[i], B.addr[i], Math.round(g.d) + 'm']); B.lon[i] = Math.round((g.at[0] + 123) * 1e5); B.lat[i] = Math.round((g.at[1] - 45) * 1e5); } }
gaps.sort((a, b) => a - b); console.log('listings', B.name.length, 'address found', found, 'median gap m', Math.round(gaps[gaps.length >> 1]), '95%', Math.round(gaps[gaps.length * .95 | 0]), 'moved', moved, ex);
fs.writeFileSync(`${__dirname}/../data/businesses.json`, JSON.stringify(B));
