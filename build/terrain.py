"""Adds climbing and greenery to data/streets.json.
Elevation: AWS Terrain Tiles (USGS 3DEP in Portland). Parks, woods and water: OpenFreeMap tiles. Usage: python3 terrain.py <raw dir> <streets.json>"""
import glob, json, math, os, sys
import mapbox_vector_tile as mvt, numpy as np
from PIL import Image, ImageDraw, ImageFilter
raw, path = sys.argv[1:]; d = json.load(open(path))
ids = [tuple(map(int, os.path.basename(f)[:-4].split('-'))) for f in glob.glob(raw + '/el/*.png')]
x0, y0 = min(i[0] for i in ids), min(i[1] for i in ids); w, h = max(i[0] for i in ids) - x0 + 1, max(i[1] for i in ids) - y0 + 1
E = np.zeros((h * 256, w * 256), np.float32)
for x, y in ids:
    a = np.asarray(Image.open(f'{raw}/el/{x}-{y}.png').convert('RGB')).astype(np.float32); E[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
green, bridge = (Image.new('L', (w * 256, h * 256)) for _ in range(2)); dg, db = ImageDraw.Draw(green), ImageDraw.Draw(bridge)
for x, y in ids:
    t = mvt.decode(open(f'{raw}/tl/14-{x}-{y}.pbf', 'rb').read(), default_options={'y_coord_down': True}); ox, oy = (x - x0) * 256, (y - y0) * 256
    for n in ('water', 'landcover', 'park', 'transportation'):
        L = t.get(n); 
        if not L: continue
        k = 256 / L['extent']
        for f in L['features']:
            p, g = f['properties'], f['geometry']; polys = [g['coordinates']] if g['type'] in ('Polygon', 'LineString') else g['coordinates']
            if n == 'transportation':
                if p.get('brunnel') == 'bridge' and 'LineString' in g['type']:
                    for c in polys: db.line([(ox + a * k, oy + b * k) for a, b in c], fill=255, width=4)
                continue
            if 'Polygon' not in g['type'] or n == 'landcover' and not (p.get('class') == 'wood' or p.get('subclass') in ('park', 'forest', 'wood', 'nature_reserve', 'meadow', 'wetland')) or n == 'park' and ('historic' in str(p.get('class')) or p.get('class') == 'protected_site') or n == 'water' and p.get('class') == 'swimming_pool': continue
            for c in polys: 
                if len(c[0]) > 2: dg.polygon([(ox + a * k, oy + b * k) for a, b in c[0]], fill=255)
B = np.asarray(bridge.filter(ImageFilter.MaxFilter(3))) > 0; Gm = np.asarray(green.filter(ImageFilter.MaxFilter(7))) > 0  # about 20 m around
def px(lon, lat): s = math.sin(math.radians(lat)); return (((lon + 180) / 360 * 2**14) - x0) * 256, ((.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * 2**14 - y0) * 256
def at(lon, lat):
    x, y = px(lon, lat); x = min(max(x - .5, 0), E.shape[1] - 2); y = min(max(y - .5, 0), E.shape[0] - 2); i, j = int(x), int(y); a, b = x - i, y - j
    return float((E[j, i] * (1 - a) + E[j, i + 1] * a) * (1 - b) + (E[j + 1, i] * (1 - a) + E[j + 1, i + 1] * a) * b)
def mask(M, lon, lat): x, y = px(lon, lat); return bool(M[min(max(int(y), 0), M.shape[0] - 1), min(max(int(x), 0), M.shape[1] - 1)])
def decode(s):
    o, i, v = [], 0, [0, 0]
    while i < len(s):
        for k in (0, 1):
            r = sh = 0
            while True:
                b = ord(s[i]) - 63; i += 1; r |= (b & 31) << sh; sh += 5
                if b < 32: break
            v[k] += ~(r >> 1) if r & 1 else r >> 1
        o.append((v[1] / 1e5, v[0] / 1e5))
    return o
dist = lambda a, b: math.hypot((a[0] - b[0]) * 78000, (a[1] - b[1]) * 111200)
N = decode(d['nodes']); m = len(d['a']); a = np.cumsum(d['a']).tolist(); b = [a[i] + d['b'][i] for i in range(m)]
isb = [d['names'][n].endswith('Bridge') or 'Bridge Ramp' in d['names'][n] for n in d['name']]
el = np.array([at(*p) for p in N]); on = np.array([mask(B, *p) for p in N])
for e in range(m):
    if isb[e]:
        for n in (a[e], b[e]): on[n] = on[n] or el[n] < 6
# decks: a corner on a bridge takes its height from its neighbours along the street, not from the river below
nb = [[] for _ in N]; geo = []
for e in range(m):
    g = [N[a[e]]] + (decode(d['geom'][e]) if d['geom'][e] else []) + [N[b[e]]]; geo.append(g); L = max(1, sum(dist(g[i - 1], g[i]) for i in range(1, len(g)))); nb[a[e]].append((b[e], L)); nb[b[e]].append((a[e], L))
idx = np.nonzero(on)[0]
for _ in range(400):
    for n in idx: el[n] = sum(el[o] / l for o, l in nb[n]) / sum(1 / l for _, l in nb[n])
hill, gr = [], []
for e in range(m):
    g = geo[e]; L = sum(dist(g[i - 1], g[i]) for i in range(1, len(g))); k = max(1, round(L / 25)); pts = []; seg, run = 1, 0
    for s in range(k + 1):
        t = L * s / k
        while seg < len(g) - 1 and run + dist(g[seg - 1], g[seg]) < t: run += dist(g[seg - 1], g[seg]); seg += 1
        l = dist(g[seg - 1], g[seg]) or 1; f = min(1, max(0, (t - run) / l)); pts.append((g[seg - 1][0] + (g[seg][0] - g[seg - 1][0]) * f, g[seg - 1][1] + (g[seg][1] - g[seg - 1][1]) * f))
    gr.append(round(9 * sum(mask(Gm, *p) for p in pts) / len(pts)))
    z = [el[a[e]]] + [None if isb[e] or mask(B, *p) else at(*p) for p in pts[1:-1]] + [el[b[e]]]
    known = [i for i, v in enumerate(z) if v is not None]; z = np.interp(range(len(z)), known, [z[i] for i in known])
    if len(z) > 4: z = np.concatenate([[z[0]], np.convolve(z, [.25, .5, .25], 'valid'), [z[-1]]])
    up = dn = 0; ref = z[0]
    for v in z[1:]:  # ignore wobbles under 1 m inside a block
        if v - ref > 1: up += v - ref; ref = v
        elif ref - v > 1: dn += ref - v; ref = v
    r = z[-1] - ref; up += max(0, r); dn += max(0, -r); D = z[-1] - z[0]
    hill.append(0 if min(up, dn) < 1 else round(min(up, dn), 1))
q = np.round(el * 2).astype(int); d['elev'] = np.diff(q, prepend=0).tolist(); d['bump'] = hill; d['green'] = ''.join(map(str, gr))
json.dump(d, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
g = [abs(el[a[e]] - el[b[e]]) / max(20, nb and sum(dist(geo[e][i - 1], geo[e][i]) for i in range(1, len(geo[e])))) for e in range(m)]
print('corners', len(N), 'on bridges', len(idx), 'height range m', el.min().round(), el.max().round(), 'grade 50/95/99.5%', np.percentile(g, [50, 95, 99.5]).round(3), 'over 30%', sum(v > .3 for v in g), 'green edges', sum(v > 5 for v in gr), 'bumpy', sum(1 for v in hill if v))
for nm, p in {'Mt Tabor top': (-122.5945, 45.5118), 'Pittock': (-122.7163, 45.5252), 'Pioneer Sq': (-122.6793, 45.5189), 'Council Crest': (-122.7079, 45.4987)}.items(): print(nm, round(at(*p) * 3.2808), 'ft')
