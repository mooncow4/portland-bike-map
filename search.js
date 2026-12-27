// Place search: words, word starts, misspellings, categories and street names. No DOM here, so it also runs in Node for tests.
(function (root) {
  const WORDS = { southeast: 'se', southwest: 'sw', northeast: 'ne', northwest: 'nw', north: 'n', south: 's', east: 'e', west: 'w', street: 'st', avenue: 'ave', av: 'ave', boulevard: 'blvd', drive: 'dr', court: 'ct', place: 'pl', road: 'rd', lane: 'ln', parkway: 'pkwy', terrace: 'ter', highway: 'hwy', saint: 'st', mount: 'mt', and: '', the: '', bicycle: 'bike', bicycles: 'bike', cycles: 'bike', cycle: 'bike', cycling: 'bike', supermarket: 'grocery', groceries: 'grocery', drugstore: 'pharmacy', theatre: 'theater', donut: 'doughnut', donuts: 'doughnut', centre: 'center', barbeque: 'barbecue', bbq: 'barbecue', restroom: 'toilets', restrooms: 'toilets', bathroom: 'toilets', bathrooms: 'toilets' };
  const norm = s => (/^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : s.toLowerCase().normalize('NFD')).replace(/[\u0300-\u036f.'’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map(w => WORDS[w] ?? w).filter(Boolean).join(' ');
  const stem = w => w.length > 4 && /[^s]s$/.test(w) ? w.replace(/ies$/, 'y').replace(/s$/, '') : w;
  const words = s => norm(s).split(' ').filter(Boolean).map(stem);
  const ALSO = [[/coffee|cafe/, 'coffee cafe espresso'], [/grocery|supermarket/, 'grocery market food'], [/bike|bicycle/, 'bike shop repair'], [/bar$|pub|brewery|beer/, 'bar pub beer'], [/bakery|bagel/, 'bakery bread'], [/pharmacy/, 'pharmacy'], [/gas station|fueling/, 'gas fuel'], [/restaurant|eatery|food truck|food cart/, 'restaurant food'], [/food truck/, 'cart'], [/hotel|lodging|motel/, 'hotel'], [/hospital|urgent care/, 'hospital clinic'], [/book/, 'bookstore book'], [/clothing/, 'clothes'], [/ice cream/, 'dessert']];
  const QUIET = /real estate|insurance|mortgage|contractor|consult|attorney|law$|legal|agent|financ|doctors office|health care|professional service|software|b2b|home service|historic site|marketing|counsel|social or community|building or/;
  const STOP = new Set(['near', 'me', 'nearby', 'closest', 'nearest', 'in', 'portland', 'or', 'oregon', 'a', 'of']);
  const km = (a, b, c, d) => Math.hypot((a - c) * 78, (b - d) * 111.2);
  function edits(a, b, max) { // letters changed, added, dropped or swapped
    if (Math.abs(a.length - b.length) > max) return 9; let p2, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; let lo = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (p2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); if (v < lo) lo = v; } if (lo > max) return 9; p2 = p; p = c; }
    return p[b.length];
  }
  class Finder {
    constructor() { this.docs = []; this.ix = new Map(); this.vocab = null; this.kindWords = new Map(); }
    add(d) { // d: name kind addr city at conf
      const i = this.docs.length; this.docs.push(d); const nw = words(d.name); d.nw = nw; d.raw = norm(d.name).replace(/ /g, ''); d.k = nw.join('');
      const put = (w, f) => { let l = this.ix.get(w); if (!l) this.ix.set(w, l = []); const c = i * 4 + f; if (l[l.length - 1] >> 2 !== i) l.push(c); };
      for (const w of nw) put(w, 0); if (nw.length > 1 && nw.length < 5) put(d.k, 0);
      let kw = this.kindWords.get(d.kind); if (!kw) { kw = [...new Set(words(d.kind + ' ' + ALSO.filter(a => a[0].test(d.kind)).map(a => a[1]).join(' ')))]; this.kindWords.set(d.kind, kw); }
      for (const w of kw) put(w, 1); if (d.addr) for (const w of words(d.addr)) put(w, 2); this.vocab = null;
    }
    near(w) { // vocabulary words that start with w
      const v = this.vocab ||= [...this.ix.keys()].sort(); let lo = 0, hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] < w) lo = m + 1; else hi = m; }
      const out = []; while (lo < v.length && v[lo].startsWith(w) && out.length < 400) out.push(v[lo++]); return out;
    }
    fuzzy(w) { const max = w.length < 4 ? 0 : w.length < 7 ? 1 : 2; if (!max) return []; if (/\d/.test(w)) return []; const out = []; for (const x of this.vocab || this.near(w) && this.vocab) if (Math.abs(x.length - w.length) <= max && (x[0] === w[0] || x[1] === w[1])) { const e = edits(w, x, max); if (e <= max) out.push([x, .72 - e * .12]); } return out; }
    pass(tk, fuzz, need) {
      const score = new Map();
      tk.forEach((t, n) => {
        const best = new Map(), last = n === tk.length - 1, take = (w, q) => { for (const c of this.ix.get(w) || []) { const s = q * [1, .72, .4][c & 3], i = c >> 2; if (s > (best.get(i) || 0)) best.set(i, s); } };
        take(t, 1); if (t.length > 1 && (last || t.length > 2)) for (const w of this.near(t)) if (w !== t) take(w, .8 + .15 * t.length / w.length); if (fuzz) for (const [w, q] of this.fuzzy(t)) if (w !== t) take(w, q);
        for (const [i, s] of best) { const o = score.get(i); if (o) { o[0] += s; o[1]++; } else score.set(i, [s, 1]); }
      });
      const out = []; for (const [i, [s, n]] of score) if (n >= need) out.push([i, s / tk.length, n]); return out;
    }
    query(q, at, max = 12) {
      let tk = words(q); const cut = tk.filter(t => !STOP.has(t)); if (cut.length) tk = cut; if (!tk.length) return [];
      const joined = tk.join(''), raw = norm(q).replace(/ /g, ''); let hits = this.pass(tk, false, tk.length);
      if (tk.length > 1 && joined.length > 3) for (const c of this.ix.get(joined) || []) if (!(c & 3)) hits.push([c >> 2, 1, tk.length]);
      // "coffee", "bike shop", "tacos": a kind of place, so nearest and surest first
      const isKind = hits.length > 25 && [...this.kindWords].filter(([k, w]) => tk.every(t => w.includes(t))).map(([k]) => k), kinds = isKind && isKind.length ? new Set(isKind) : null;
      if (kinds) { const l = []; for (const [i] of hits) { const d = this.docs[i], own = d.raw === raw; if (!kinds.has(d.kind) && !own) continue; const far = km(d.at[0], d.at[1], at[0], at[1]); l.push([i, (d.conf || 5) * .35 - Math.min(8, far * .9) + (words(d.kind).some(w => tk.includes(w)) ? 1.2 : 0) + (d.addr ? .5 : 0)]); } if (l.length > 9) return this.pick(l.sort((a, b) => b[1] - a[1]), max); }
      const rank = l => { const seen = new Map(); for (const [i, s, n] of l) {
        const d = this.docs[i], far = km(d.at[0], d.at[1], at[0], at[1]), full = d.k === joined;
        const inName = tk.filter(t => d.nw.some(w => w.startsWith(t))).length; // a name match counts more the more of the name it covers
        const v = s * 10 + (d.raw === raw ? 3 : d.raw.startsWith(raw) ? 2.5 : full ? 1.5 : d.k.startsWith(joined) ? 1 : 0) + (d.nw.length ? inName / Math.max(d.nw.length, tk.length) * 2 : 0) + (d.conf || 5) * .15 - Math.min(4, Math.log2(1 + far) * .8) - (QUIET.test(d.kind) ? 1.5 : 0) + (/neighborhood|city/i.test(d.kind) ? 1 : 0) + (d.mine ? 3 : 0);
        if (v > (seen.get(i) ?? -99)) seen.set(i, v); } return [...seen].sort((a, b) => b[1] - a[1]); };
      let r = rank(hits);
      const strong = r.slice(0, 3).some(([i]) => tk.every(t => this.docs[i].nw.concat(this.kindWords.get(this.docs[i].kind)).some(w => w.startsWith(t))));
      if (r.length < 3 || !strong) r = rank(hits.concat(this.pass(tk, true, tk.length)));
      if (!r.length && tk.length > 1) r = rank(this.pass(tk, true, tk.length - 1));
      return this.pick(r, max);
    }
    pick(r, max) { // the same place from two sources shows once
      const out = []; let extra = 0;
      for (const [i] of r) { const d = this.docs[i]; const twin = out.find(o => km(o.at[0], o.at[1], d.at[0], d.at[1]) < .12 && (o.k.includes(d.k) || d.k.includes(o.k))); if (twin) { if (!twin.addr && d.addr) twin.addr = d.addr; continue; } if (out.length >= max) { if (++extra > 40) break; continue; } out.push(d); }
      return out;
    }
  }
  function unpack(b) { const o = []; for (let i = 0; i < b.name.length; i++) o.push({ name: b.name[i], kind: b.kinds[b.kind[i]], addr: b.addr[i], city: b.cities[b.city[i]], at: [b.lon[i] / 1e5 - 123, b.lat[i] / 1e5 + 45], conf: b.conf[i] }); return o; }
  root.PlaceSearch = { Finder, norm, words, unpack };
})(typeof window === 'undefined' ? module.exports : window);
