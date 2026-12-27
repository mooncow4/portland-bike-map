"""Turns the Overture Maps listing (pdx.parquet, from overture.py) into data/businesses.json.
Usage: python3 businesses.py pdx.parquet corrections.json out.json"""
import collections, json, math, re, sys
import pyarrow.parquet as pq
src, fix, out = sys.argv[1:]
fixes = json.load(open(fix))
norm = lambda s: re.sub(r'[^a-z0-9]+', '', s.lower())
far = lambda a, b: math.hypot((a[0] - b[0]) * 78000, (a[1] - b[1]) * 111200)
rows, drop = [], collections.Counter()
for r in pq.read_table(src).to_pylist():
    name = ((r['names'] or {}).get('primary') or '').strip(); ad = (r['addresses'] or [{}])[0] or {}
    tax = r['taxonomy'] or {}; kind = (tax.get('primary') or r['basic_category'] or '').replace('_', ' ')
    at = (round(r['bbox']['xmin'], 5), round(r['bbox']['ymin'], 5)); conf = r['confidence'] or 0
    if not name or len(name) > 90: drop['name'] += 1; continue
    if r['operating_status'] == 'permanently_closed': drop['closed'] += 1; continue
    if ad.get('region') in ('US-WA', 'WA') or at[1] > 45.612 and at[0] > -122.69 or at[1] > 45.62 and at[0] > -122.74: drop['washington'] += 1; continue
    if conf < (.4 if kind else .7): drop['unsure'] += 1; continue
    addr = re.sub(r'\s+', ' ', ad.get('freeform') or '').strip()
    city = ad.get('locality') or ''
    for f in fixes:
        if re.search(f['was'], name.lower()) and far(at, f['near']) < 60: name, kind, addr, conf = f['name'], f['kind'], f['address'], 1
    rows.append([name, kind, at, addr[:60], city if city != 'Portland' else '', conf])
for f in fixes:
    if f.get('add'): rows = [r for r in rows if norm(r[0])[:22] != norm(f['name'])[:22]] + [[f['name'], f['kind'], tuple(f['near']), f['address'], '', 1]]
rows.sort(key=lambda r: -r[5]); seen, keep = collections.defaultdict(list), []
for r in rows:
    k = norm(r[0]) or r[0]
    if any(far(o, r[2]) < 90 for o in seen[k]): drop['duplicate'] += 1; continue
    seen[k].append(r[2]); keep.append(r)
for f in fixes: assert any(r[0] == f['name'] for r in keep), f
keep.sort(key=lambda r: (r[2][1] // .01, r[2][0])); ks, cs = [''], ['']; ki, ci = {'': 0}, {'': 0}
def ix(v, l, d):
    if v not in d: d[v] = len(l); l.append(v)
    return d[v]
d = {'source': 'Overture Maps Foundation places, release 2026-12-16.0', 'name': [r[0] for r in keep], 'kind': [ix(r[1], ks, ki) for r in keep],
     'lon': [round((r[2][0] + 123) * 1e5) for r in keep], 'lat': [round((r[2][1] - 45) * 1e5) for r in keep], 'addr': [r[3] for r in keep], 'city': [ix(r[4], cs, ci) for r in keep], 'conf': [round(r[5] * 10) for r in keep]}
d['kinds'], d['cities'] = ks, cs
json.dump(d, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(keep), dict(drop)); print(collections.Counter(r[1] for r in keep).most_common(25)); print(sorted({r[1] for r in keep if 'bagel' in r[1] or 'bicy' in r[1] or 'bike' in r[1]}))
