// Bike routing on the street graph. No DOM here, so it also runs in Node for tests.
(function (root) {
  const R = 6371008.8, RAD = Math.PI / 180;
  function dist(aLon, aLat, bLon, bLat) {
    const x = (bLon - aLon) * RAD * Math.cos((aLat + bLat) / 2 * RAD), y = (bLat - aLat) * RAD;
    return Math.sqrt(x * x + y * y) * R;
  }
  function bearing(a, b) {
    const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), y = b[1] - a[1];
    return (Math.atan2(x, y) / RAD + 360) % 360;
  }
  const turnAngle = (from, to) => ((to - from + 540) % 360) - 180;

  // Encoded polyline (precision 5), returned as flat [lon,lat,...]
  function decode(s) {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < s.length) {
      for (let k = 0; k < 2; k++) {
        let r = 0, sh = 0, b;
        do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
        const d = r & 1 ? ~(r >> 1) : r >> 1;
        if (k) lon += d; else lat += d;
      }
      out.push(lon / 1e5, lat / 1e5);
    }
    return out;
  }

  // How much longer a street feels than a city bike route, by street class.
  const CLASS = {
    path: 1.15, foot: 4, steps: 14, service: 2.2, living: 1.2, residential: 1.45,
    unclassified: 1.9, tertiary: 2.3, secondary: 3.6, primary: 5.5, trunk: 9
  };
  const CAT = { mup: 1, ng: 1, pbl: 1.1, sr: 1.2, mupu: 1.5, bl: 1.4, sw: 2, wol: 2.2, srdc: 2.4, dc: 4 };
  // Scenic riding: paths and green, quiet streets feel shorter than they are, busy streets much longer
  const SCENIC = { mup: .5, mupu: .62, ng: 1, sr: 1.15, pbl: 1.6, bl: 2.2, wol: 3, srdc: 3, dc: 6, sw: 2 };
  // pull = how strongly the factors above apply
  const MODES = { quiet: 1.35, balanced: 0.8, direct: 0.2 };
  // Speed on a slope from rider power, weight, rolling and air drag. stops = share of time lost to lights and corners.
  const BIKES = { bike: { watts: 100, push: 900, kg: 95, top: 7.6, stops: 1.25 }, ebike: { watts: 330, push: 300, kg: 112, top: 6.9, stops: 1.25 } };
  const PUSH = 1.25; // walking the bike up the steepest hills, metres per second
  function speed(b, grade) {
    const watts = b.watts + b.push * Math.max(0, Math.min(.1, grade)); // people push harder on climbs
    let lo = 0, hi = 15; for (let i = 0; i < 30; i++) { const v = (lo + hi) / 2; if (v * (b.kg * 9.81 * (grade + .008) + .33 * v * v) < watts) lo = v; else hi = v; }
    return Math.max(PUSH, Math.min(b.top, lo)) / b.stops;
  }
  for (const b of Object.values(BIKES)) { b.at = Float32Array.from({ length: 101 }, (_, i) => speed(b, (i - 50) / 100)); b.flat = speed(b, 0); }
  const pace = (b, g) => { const x = Math.max(0, Math.min(99.99, g * 100 + 50)), i = x | 0; return b.at[i] + (b.at[i + 1] - b.at[i]) * (x - i); };

  class Graph {
    constructor(d) {
      this.names = d.names; this.classes = d.classes; this.cats = d.cats;
      const n = decode(d.nodes);
      this.nx = new Float64Array(n.length / 2); this.ny = new Float64Array(n.length / 2);
      for (let i = 0; i < this.nx.length; i++) { this.nx[i] = n[2 * i]; this.ny[i] = n[2 * i + 1]; }
      const m = d.a.length;
      this.m = m; this.a = new Uint32Array(m); this.b = new Uint32Array(m);
      let p = 0; for (let i = 0; i < m; i++) { p += d.a[i]; this.a[i] = p; this.b[i] = p + d.b[i]; }
      this.name = d.name; this.cls = d.cls; this.cat = d.cat; this.flag = d.flag; this.g = d.geom;
      this.len = new Float32Array(m); this.geo = new Array(m);
      for (let e = 0; e < m; e++) {
        const c = [[this.nx[this.a[e]], this.ny[this.a[e]]]];
        if (this.g[e]) { const q = decode(this.g[e]); for (let i = 0; i < q.length; i += 2) c.push([q[i], q[i + 1]]); }
        c.push([this.nx[this.b[e]], this.ny[this.b[e]]]);
        this.geo[e] = c;
        let L = 0; for (let i = 1; i < c.length; i++) L += dist(c[i - 1][0], c[i - 1][1], c[i][0], c[i][1]);
        this.len[e] = L;
      }
      this.z = new Float32Array(this.nx.length); let q = 0; for (let i = 0; i < this.z.length; i++) this.z[i] = (q += d.elev[i]) / 2;
      this.bump = d.bump; this.green = Uint8Array.from(d.green, c => +c); this.secs = {};
      // arcs: 2e = a to b, 2e+1 = b to a. out[] lists arcs leaving each node.
      const N = this.nx.length; this.start = new Uint32Array(N + 1);
      for (let e = 0; e < m; e++) { this.start[this.a[e] + 1]++; this.start[this.b[e] + 1]++; }
      for (let i = 0; i < N; i++) this.start[i + 1] += this.start[i];
      const at = this.start.slice(); this.out = new Uint32Array(2 * m);
      for (let e = 0; e < m; e++) { this.out[at[this.a[e]]++] = 2 * e; this.out[at[this.b[e]]++] = 2 * e + 1; }
      this.cost = new Float64Array(2 * m); this.prev = new Int32Array(2 * m); this.done = new Uint8Array(2 * m);
      this.connected(); this.grid();
    }
    connected() { // corners you can both reach and leave, so a trip never starts in a one way dead end
      const N = this.nx.length, walk = (from, rev) => { const seen = new Uint8Array(N), q = [from]; let c = 1; seen[from] = 1; while (q.length) { const n = q.pop(); for (let i = this.start[n]; i < this.start[n + 1]; i++) { const x = this.out[i], e = x >> 1; if (this.flag[e] & ((x & 1) ^ rev ? 2 : 1)) continue; const m = x & 1 ? this.a[e] : this.b[e]; if (!seen[m]) { seen[m] = 1; c++; q.push(m); } } } return [seen, c]; };
      for (let s = N >> 1; s < N; s++) { const [f, c] = walk(s, 0); if (c < N / 2) continue; const [b, d] = walk(s, 1); if (d < N / 2) continue; this.good = f.map((v, i) => v & b[i]); return; }
      this.good = new Uint8Array(N).fill(1);
    }
    grid() {
      this.cell = 0.002; this.cells = new Map();
      for (let e = 0; e < this.m; e++) {
        let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
        for (const c of this.geo[e]) { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); }
        for (let x = Math.floor(x0 / this.cell); x <= Math.floor(x1 / this.cell); x++)
          for (let y = Math.floor(y0 / this.cell); y <= Math.floor(y1 / this.cell); y++) {
            const k = x * 1e6 + y; let l = this.cells.get(k); if (!l) this.cells.set(k, l = []); l.push(e);
          }
      }
    }
    // Nearest street to a point. ok(e) can rule streets out.
    snap(lon, lat, ok) {
      const cx = Math.floor(lon / this.cell), cy = Math.floor(lat / this.cell); let best = null;
      for (let r = 1; r <= 6 && !(best && best.d < (r - 1) * 150); r++)
        for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) {
          for (const e of this.cells.get(x * 1e6 + y) || []) {
            if (ok && !ok(e)) continue;
            const h = nearest(this.geo[e], lon, lat);
            if (!best || h.d < best.d) best = { e, d: h.d, p: h.p, t: h.along / (this.len[e] || 1) };
          }
        }
      return best;
    }
    sharp(x, y) { // doubling back at a corner
      const g = this.geo[x >> 1], h = this.geo[y >> 1], p = x & 1 ? g[0] : g[g.length - 1], a = x & 1 ? g[1] : g[g.length - 2], b = y & 1 ? h[h.length - 2] : h[1], k = Math.cos(p[1] * RAD) ** 2;
      const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], d = ux * vx * k + uy * vy;
      return d < 0 && d * d > .6 * (ux * ux * k + uy * uy) * (vx * vx * k + vy * vy);
    }
    usable(e) { const c = this.classes[this.cls[e]]; return c !== 'steps' && this.good[this.a[e]] && this.good[this.b[e]]; }
    factor(e, pull) {
      const cat = this.cat[e] ? CAT[this.cats[this.cat[e]]] : CLASS[this.classes[this.cls[e]]] || 2;
      return 1 + (cat - 1) * pull;
    }
    climb(arc) { const e = arc >> 1, s = this.z[this.b[e]] - this.z[this.a[e]], d = arc & 1 ? -s : s, x = this.bump[e]; return [Math.max(0, d) + x, Math.max(0, -d) + x]; }
    // Riding time for every arc, both directions
    times(kind) {
      if (this.secs[kind]) return this.secs[kind]; const b = BIKES[kind], t = new Float32Array(2 * this.m);
      for (let x = 0; x < 2 * this.m; x++) { const L = this.len[x >> 1], [up, dn] = this.climb(x); if (!L) continue; const all = up + dn, lu = all ? L * up / all : 0, ld = L - lu, g = up / Math.max(lu, 25), s = dn / Math.max(ld, 25); t[x] = (lu ? lu / pace(b, Math.min(.3, g)) : 0) + (ld ? ld / pace(b, -Math.min(.3, s)) : 0); }
      return this.secs[kind] = t;
    }
    scenic(e) { // 9 = green on both sides all the way
      const c = this.cats[this.cat[e]], g = this.green[e] / 9; let f = c ? SCENIC[c] : (CLASS[this.classes[this.cls[e]]] || 2) * 1.25; return f * (1 - .45 * g);
    }
    // Scenic trips may take longer, but not without limit: ease off until the ride is a sensible length
    route(from, to, mode = 'balanced', kind = 'bike') {
      if (mode !== 'scenic') return this.find(from, to, mode, kind);
      const base = this.find(from, to, 'balanced', kind); if (!base) return null; const room = Math.max(base.seconds * 1.8, base.seconds + 12 * 60);
      for (const love of [2.2, 1.6, 1.15, .8]) { const r = this.find(from, to, 'scenic', kind, love); if (r && r.seconds <= room) return r; }
      return base;
    }
    find(from, to, mode, kind, love = 1) {
      const pull = MODES[mode], secs = this.times(kind), flat = BIKES[kind].flat, least = mode === 'scenic' ? Math.pow(.27, love) * .6 : .6, ok = e => this.usable(e);
      const s = this.snap(from[0], from[1], ok), t = this.snap(to[0], to[1], ok);
      if (!s || !t) return null;
      const fwd = e => !(this.flag[e] & 1), back = e => !(this.flag[e] & 2); // 1: no a>b, 2: no b>a
      const allowed = arc => arc & 1 ? back(arc >> 1) : fwd(arc >> 1);
      const full = mode === 'scenic' ? arc => secs[arc] * flat * Math.pow(this.scenic(arc >> 1), love) : arc => secs[arc] * flat * this.factor(arc >> 1, pull); // felt metres: time, weighted by comfort
      const goal = new Map(); // arc to share of it used at the end
      if (fwd(t.e)) goal.set(2 * t.e, t.t); if (back(t.e)) goal.set(2 * t.e + 1, 1 - t.t);
      const head = arc => arc & 1 ? this.a[arc >> 1] : this.b[arc >> 1];
      const h = n => dist(this.nx[n], this.ny[n], t.p[0], t.p[1]) * least;
      this.cost.fill(Infinity); this.prev.fill(-1); this.done.fill(0);
      const q = new Heap(); let best = Infinity, last = -1, direct = null;
      for (const [arc, share, t2] of [[2 * s.e, 1 - s.t, t.t - s.t], [2 * s.e + 1, s.t, s.t - t.t]]) {
        if (!allowed(arc)) continue;
        if (s.e === t.e && t2 >= 0) { const c = t2 * full(arc); if (c < best) { best = c; direct = arc; } }
        this.cost[arc] = share * full(arc); q.push(arc, this.cost[arc] + h(head(arc)));
      }
      const starts = new Set([2 * s.e, 2 * s.e + 1]);
      while (q.size) {
        const [arc, f] = q.pop(); if (f >= best) break;
        if (this.done[arc]) continue; this.done[arc] = 1;
        const n = head(arc), e = arc >> 1;
        for (let i = this.start[n]; i < this.start[n + 1]; i++) {
          const nx = this.out[i], ne = nx >> 1;
          if ((nx ^ 1) === arc && this.start[n + 1] - this.start[n] > 1) continue;
          if (!allowed(nx)) continue;
          const base = this.cost[arc] + (this.name[ne] !== this.name[e] ? 25 : 0) + (this.sharp(arc, nx) ? 80 : 0);
          if (goal.has(nx)) { const c = base + goal.get(nx) * full(nx); if (c < best) { best = c; last = nx; direct = null; this.goalPrev = arc; } }
          const c = base + full(nx);
          if (c < this.cost[nx] && !this.done[nx]) { this.cost[nx] = c; this.prev[nx] = arc; q.push(nx, c + h(head(nx))); }
        }
      }
      if (best === Infinity) return null;
      const arcs = [];
      if (direct !== null) arcs.push(direct);
      else { arcs.push(last); for (let a = this.goalPrev; a >= 0; a = this.prev[a]) { arcs.push(a); if (this.prev[a] < 0 && starts.has(a)) break; } arcs.reverse(); }
      return this.describe(arcs, s, t, secs);
    }
    describe(arcs, s, t, secs) {
      const coords = [], segs = [], by = {}, trails = {}; let total = 0, time = 0, up = 0, down = 0, paths = 0, green = 0, steep = 0; const clock = [[0, 0]], hills = [];
      const add = p => { const l = coords[coords.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) coords.push(p); };
      arcs.forEach((arc, i) => {
        const e = arc >> 1, rev = arc & 1; let g = rev ? this.geo[e].slice().reverse() : this.geo[e];
        let t0 = 0, t1 = 1;
        if (i === 0) t0 = rev ? 1 - s.t : s.t;
        if (i === arcs.length - 1) t1 = rev ? 1 - t.t : t.t;
        if (t0 > 0 || t1 < 1) g = cut(g, t0 * this.len[e], t1 * this.len[e]);
        const L = this.len[e] * Math.max(0, t1 - t0), i0 = Math.max(0, coords.length - 1);
        g.forEach(add);
        const cat = this.cats[this.cat[e]] || ''; by[cat] = (by[cat] || 0) + L;
        const part = Math.max(0, t1 - t0), [u, dn] = this.climb(arc), za = this.z[rev ? this.b[e] : this.a[e]], zb = this.z[rev ? this.a[e] : this.b[e]]; if (!i) hills.push([0, za + (zb - za) * t0]);
        total += L; time += secs[arc] * part; up += u * part; down += dn * part; clock.push([total, time]); hills.push([total, za + (zb - za) * t1]); if (this.len[e] > 40) steep = Math.max(steep, u / this.len[e]);
        if (cat === 'mup' || cat === 'mupu') { paths += L; const n = this.names[this.name[e]]; if (n) trails[n] = (trails[n] || 0) + L; } green += L * this.green[e] / 9;
        segs.push({ name: this.names[this.name[e]] || '', cls: this.classes[this.cls[e]], cat, L, i0, i1: coords.length - 1, g });
      });
      // Directions: one step per stretch of the same street
      const steps = [];
      for (const x of segs) {
        const st = steps[steps.length - 1];
        if (x.g.length < 2 || x.L < 3 && st) { if (st) { st.L += x.L; st.cats[x.cat] = (st.cats[x.cat] || 0) + x.L; } continue; }
        const inB = bearing(x.g[0], ahead(x.g)), outB = bearing(ahead(x.g.slice().reverse()), x.g[x.g.length - 1]);
        const turn = st ? turnAngle(st.outB, inB) : 0;
        if (st && st.key === (x.name || x.cls) && Math.abs(turn) < 60) { st.L += x.L; st.outB = outB; st.cats[x.cat] = (st.cats[x.cat] || 0) + x.L; continue; }
        steps.push({ key: x.name || x.cls, name: x.name, cls: x.cls, L: x.L, inB, outB, turn, at: x.i0, cats: { [x.cat]: x.L } });
      }
      // Fold very short unnamed links (crossings, corners) into the next step
      for (let i = 1; i < steps.length - 1; i++) if (!steps[i].name && steps[i].L < 35) {
        steps[i + 1].turn = turnAngle(steps[i - 1].outB, steps[i + 1].inB); steps[i + 1].L += steps[i].L; steps[i + 1].at = steps[i].at;
        steps.splice(i--, 1);
        if (i >= 0 && steps[i + 1] && steps[i].key === steps[i + 1].key && Math.abs(steps[i + 1].turn) < 60) { steps[i].L += steps[i + 1].L; steps[i].outB = steps[i + 1].outB; steps.splice(i + 1, 1); }
      }
      const cum = [0]; for (let i = 1; i < coords.length; i++) cum[i] = cum[i - 1] + dist(...coords[i - 1], ...coords[i]);
      return { coords, cum, steps, by, meters: total, seconds: time, clock, hills, up, down, steep, paths, green, trails, from: s.p, to: t.p };
    }
    // Streets joined end to end by name, for drawing and labels
    lines() {
      const used = new Uint8Array(this.m), feats = [];
      const next = (n, e) => { for (let i = this.start[n]; i < this.start[n + 1]; i++) { const x = this.out[i], f = x >> 1; if (!used[f] && this.name[f] === this.name[e] && this.cls[f] === this.cls[e]) return x; } return -1; };
      for (let e = 0; e < this.m; e++) {
        if (used[e]) continue; used[e] = 1;
        let c = this.geo[e].slice(), x, n = this.b[e];
        while ((x = next(n, e)) >= 0 && c.length < 400) { const f = x >> 1; used[f] = 1; const g = this.geo[f]; c = c.concat((x & 1 ? g.slice().reverse() : g).slice(1)); n = x & 1 ? this.a[f] : this.b[f]; }
        n = this.a[e];
        while ((x = next(n, e)) >= 0 && c.length < 400) { const f = x >> 1; used[f] = 1; const g = this.geo[f]; c = (x & 1 ? g : g.slice().reverse()).slice(0, -1).concat(c); n = x & 1 ? this.a[f] : this.b[f]; }
        feats.push({ type: 'Feature', properties: { n: this.names[this.name[e]], c: this.classes[this.cls[e]] }, geometry: { type: 'LineString', coordinates: c } });
      }
      return { type: 'FeatureCollection', features: feats };
    }
  }
  function nearest(line, lon, lat) {
    const k = Math.cos(lat * RAD); let best = { d: Infinity }, run = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = (bx - ax) * k, dy = by - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((lon - ax) * k * dx + (lat - ay) * dy) / l2)) : 0;
      const p = [ax + (bx - ax) * t, ay + (by - ay) * t], d = dist(lon, lat, p[0], p[1]), L = dist(ax, ay, bx, by);
      if (d < best.d) best = { d, p, i: i - 1, along: run + t * L };
      run += L;
    }
    return best;
  }
  function cut(line, from, to) {
    const out = []; let run = 0;
    const at = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], L = dist(...a, ...b) || 1e-9;
      if (run + L >= from && run <= to) {
        if (!out.length) out.push(at(a, b, Math.max(0, (from - run) / L)));
        out.push(at(a, b, Math.min(1, (to - run) / L)));
      }
      run += L;
    }
    return out.length ? out : [line[0]];
  }
  // The point about 12 m along a line, so tiny kinks at corners do not decide a turn
  function ahead(g) { let r = 0; for (let i = 1; i < g.length; i++) { r += dist(...g[i - 1], ...g[i]); if (r >= 12) return g[i]; } return g[g.length - 1]; }
  class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(v, k) {
      const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v);
      while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
      K[i] = k; V[i] = v;
    }
    pop() {
      const K = this.k, V = this.v, r = [V[0], K[0]], k = K.pop(), v = V.pop(), n = K.length;
      if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; }
      return r;
    }
  }
  root.BikeRouter = { Graph, BIKES, pace, dist, bearing, turnAngle, nearest, decode };
})(typeof window === 'undefined' ? module.exports : window);
