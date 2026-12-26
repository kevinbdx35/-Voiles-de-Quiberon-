"""Convertit deux extraits OpenStreetMap (Overpass, format JSON « out geom ») en données de jeu.

Usage : python3 tools/kerbourgnec.py coast.json local.json seamarks.json litto3d/ > src/places/kerbourgnec.data.js
  litto3d/ : dalles MNT5M et MNT1M (.asc) 0238 à 0241, 6729 à 6733 du produit Shom-IGN « Litto3D Bretagne 2018-2021 »
Repère : mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.
Rivage, bâti et balisage © contributeurs OpenStreetMap / OpenSeaMap (ODbL). Relief et fonds : Shom - IGN, 2024, https://doi.org/10.17183/L3D_BZH_2018_2021 (Licence Ouverte 2.0).
"""
import glob, json, math, random, re, sys

LAT, LON = 47.5137, -3.12704
KX = 111320 * math.cos(math.radians(LAT))
BOX = (-700, 1000, -1700, 1800)  # terrain détaillé
EYE = (220, -20)  # centre des parcours, d'où l'horizon est relevé

xy = lambda p: ((p['lon'] - LON) * KX, -(p['lat'] - LAT) * 111195)
coast = [[xy(p) for p in w['geometry']] for w in json.load(open(sys.argv[1]))['elements']]
local = json.load(open(sys.argv[2]))['elements']


def inside(p, poly):
    r = False
    for i in range(len(poly)):
        a, b = poly[i - 1], poly[i]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
            r = not r
    return r


def seg(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    n = dx * dx + dz * dz
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / n)) if n else 0
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def to_line(p, line):
    return min(seg(p, line[i - 1], line[i]) for i in range(1, len(line)))


def simplify(line, tol):
    if len(line) < 3:
        return line
    k, d = max(((i, seg(line[i], line[0], line[-1])) for i in range(1, len(line) - 1)), key=lambda v: v[1])
    return simplify(line[:k + 1], tol)[:-1] + simplify(line[k:], tol) if d > tol else [line[0], line[-1]]


# Trait de côte : chaîne qui passe devant l'école.
chain = list(min(coast, key=lambda l: to_line((16, 0), l)))
rest = [l for l in coast if l[0] != chain[0] or l[-1] != chain[-1]]
grown = True
while grown:
    grown = False
    for l in rest:
        if l[0] == chain[-1]:
            chain += l[1:]
        elif l[-1] == chain[0]:
            chain = l[:-1] + chain
        else:
            continue
        rest.remove(l)
        grown = True
        break
near = min(range(len(chain)), key=lambda i: math.hypot(chain[i][0] - 16, chain[i][1]))
lim = lambda p: -2000 < p[1] < 2200 and p[0] > -1500
i0 = i1 = near
while i0 > 0 and lim(chain[i0 - 1]): i0 -= 1
while i1 < len(chain) - 1 and lim(chain[i1 + 1]): i1 += 1
line = simplify(chain[i0:i1 + 1], 2.2)
if line[0][1] < line[-1][1]: line.reverse()  # du sud vers le nord

ways = lambda k, v: [[xy(p) for p in w['geometry']] for w in local if w['tags'].get(k) in v]
beaches = ways('natural', ('beach', 'sand'))
sandy = [int(any(inside(p, b) or to_line(p, b) < 14 for b in beaches)) for p in line]
land = line + [(-3000, line[-1][1]), (-3000, line[0][1])]

houses = []
for w in local:
    t = w['tags']
    if 'building' not in t: continue
    P = [xy(p) for p in w['geometry']][:-1]
    if len(P) < 3: continue
    c = (sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P))
    if -13 < c[0] < 3 and -14 < c[1] < 13: continue  # l'école est modélisée à part
    best = None
    for i in range(len(P)):  # plus petit rectangle orienté
        a = math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0])
        u = [p[0] * math.cos(a) + p[1] * math.sin(a) for p in P]
        v = [-p[0] * math.sin(a) + p[1] * math.cos(a) for p in P]
        A = (max(u) - min(u)) * (max(v) - min(v))
        if best is None or A < best[0]:
            m, n = (max(u) + min(u)) / 2, (max(v) + min(v)) / 2
            best = (A, m * math.cos(a) - n * math.sin(a), m * math.sin(a) + n * math.cos(a), max(u) - min(u), max(v) - min(v), a)
    A, x, z, L, W, a = best
    if W > L: L, W, a = W, L, a + math.pi / 2
    d = to_line((x, z), line)
    if A < 28 or W < 3.5 or not (BOX[0] < x < BOX[1] and BOX[2] < z < BOX[3]) or not inside((x, z), land): continue
    houses.append((d, [round(x), round(z), round(L), round(W), round(a % math.pi, 2), int(t.get('building') == 'church')]))
houses.sort(key=lambda h: h[0] - 9999 * h[1][5])
houses = [h[1] for h in houses[:760]]

rng = random.Random(56)
clear = lambda p, m: all(math.hypot(p[0] - h[0], p[1] - h[1]) > h[2] / 2 + m for h in houses)
trees = []
for poly in ways('natural', ('wood',)) + ways('landuse', ('forest',)):
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    for _ in range(int((max(xs) - min(xs)) * (max(zs) - min(zs)) / 90)):
        p = (rng.uniform(min(xs), max(xs)), rng.uniform(min(zs), max(zs)))
        if inside(p, poly) and to_line(p, line) < 520: trees.append(p)
rng.shuffle(trees)
trees = trees[:420]
while len(trees) < 760:  # pins et cyprès des jardins
    p = (rng.uniform(-500, 900), rng.uniform(-1500, 1600))
    if inside(p, land) and 26 < to_line(p, line) < 330 and clear(p, 3) and math.hypot(*p) > 32: trees.append(p)

# Terrain : relevé laser Shom-IGN, à terre comme sous l'eau, ramené du zéro IGN69 au niveau moyen de la mer.
# Port-Haliguen (Shom, Références altimétriques maritimes 2025) : niveau moyen 3,13 m et zéro IGN69 2,699 m au-dessus du zéro des cartes.
MEAN_SEA = 3.13 - 2.699
tiles = {}
for path in glob.glob(sys.argv[4] + '/*.asc'):
    m = re.search(r'_(\d{4})_(\d{4})_MNT(\d)M', path)
    if m: tiles[int(m[3]), int(m[1]), int(m[2])] = [l.split() for l in open(path).read().split('\n')[6:] if l.strip()]


def lambert(x, z):
    n, e = 0.7256077650532670, 0.0818191910428158
    f, lon = math.radians(LAT - z / 111195), LON + x / KX
    iso = math.log(math.tan(math.pi / 4 + f / 2) * ((1 - e * math.sin(f)) / (1 + e * math.sin(f))) ** (e / 2))
    r, g = 11754255.4260960 * math.exp(-n * iso), n * math.radians(lon - 3)
    return 700000 + r * math.sin(g), 12655612.0498760 - r * math.cos(g)


def cell(step, i, j):
    """Maille centrée sur (i, j) x step en Lambert-93, ou None hors du relevé."""
    k = 1000 // step
    t = tiles.get((step, i // k, -(-j // k)))
    v = float(t[-j % k][i % k]) if t else -99999
    return v - MEAN_SEA if v > -9000 else None


def height(x, z):
    X, Y = lambert(x, z)
    i, j = math.floor(X / 5), math.floor(Y / 5)
    f, g = X / 5 - i, Y / 5 - j
    v = [cell(5, i + a, j + b) for b in (0, 1) for a in (0, 1)]
    if None in v: sys.exit(f'Relevé absent en {x}, {z}')
    return (v[0] * (1 - f) + v[1] * f) * (1 - g) + (v[2] * (1 - f) + v[3] * f) * g


def relief(x0, z0, step, nx, nz, top=99):
    return [x0, z0, step, nx, nz], [round(min(height(x0 + i * step, z0 + j * step), top) * 100) for j in range(nz) for i in range(nx)]


land_grid, land_h = relief(-700, -1700, 20, 86, 176)
beach_grid, beach_h = relief(-40, -420, 5, 97, 137)
sea_grid, sea_h = relief(-800, -2200, 50, 67, 89, -0.6)


def crest(x, z):
    """Sommet d'une roche à moins de 12 m du point de la carte, et fond médian à 60 m."""
    X, Y = map(round, lambert(x, z))
    near = [(cell(1, X + a, Y + b), a, b) for a in range(-60, 61) for b in range(-60, 61)]
    top, a, b = max(p for p in near if math.hypot(p[1], p[2]) <= 12)
    return x + a, z - b, top, sorted(p[0] for p in near)[len(near) // 2]


# Balisage et dangers de la carte.
marks, reefs, amers = [], [], []
for e in json.load(open(sys.argv[3]))['elements']:
    g = e['tags']
    x, z = xy(e.get('center', e))
    kind = g.get('seamark:type', '')
    r = math.hypot(x - EYE[0], z - EYE[1])
    if kind.split('_')[0] in ('beacon', 'buoy') and r < 2300:
        marks.append([round(x), round(z), kind, g.get(f'seamark:{kind}:category', ''), g.get('seamark:name') or g.get('name') or ''])
    if kind == 'rock' and r < 1900 and x > 0: reefs.append(crest(x, z))
    if kind == 'landmark' and r < 1900: amers.append([round(x), round(z), int(float(g.get('seamark:landmark:height', 30))), int(g.get('seamark:landmark:function') == 'church')])

# Seules restent les roches qui dépassent du fond et approchent de la surface à basse mer.
sys.stderr.write(''.join(f'roche {a:.0f},{b:.0f} sommet {t:.2f} fond {f:.2f}\n' for a, b, t, f in reefs))
reefs = [(a, b, t * 100) for a, b, t, f in reefs if t - f > 0.5 and t > -3.15]
rocks = []
for poly in ways('natural', ('bare_rock',)):
    for p in poly[::2]: rocks.append(p)
rocks = [p for p in rocks if BOX[0] < p[0] < BOX[1] and BOX[2] < p[1] < BOX[3] and math.hypot(p[0], p[1]) > 60][:150]

ring = []
for k in range(720):  # horizon : première côte rencontrée hors du terrain détaillé
    a = math.radians(k / 2)
    dx, dz = math.sin(a), -math.cos(a)
    hits = []
    for l in coast:
        for i in range(1, len(l)):
            (ax, az), (bx, bz) = l[i - 1], l[i]
            ax -= EYE[0]; bx -= EYE[0]; az -= EYE[1]; bz -= EYE[1]
            ca, cb = dx * az - dz * ax, dx * bz - dz * bx
            if (ca > 0) == (cb > 0): continue
            t = ca / (ca - cb)
            r = (ax + (bx - ax) * t) * dx + (az + (bz - az) * t) * dz
            x, z = EYE[0] + dx * r, EYE[1] + dz * r
            if r > 0 and not (BOX[0] < x < BOX[1] and BOX[2] < z < BOX[3]): hits.append(r)
    ring.append(round(min(hits)) if hits else 0)

flat = lambda pts: [round(v) for p in pts for v in p]
print('// Généré par tools/kerbourgnec.py. © contributeurs OpenStreetMap / OpenSeaMap (ODbL), relief et fonds Shom - IGN 2024 (Litto3D).')
print('// Altitudes en cm par rapport au niveau moyen de la mer. Ne pas utiliser pour naviguer.')
print('// Mètres, x vers l\'est, z vers le sud, origine sur l\'école de voile de Kerbourgnec.')
for name, v in (('BOX', BOX), ('EYE', EYE), ('COAST', [round(v, 1) for p in line for v in p]), ('SANDY', sandy), ('HOUSES', [v for h in houses for v in h]),
                ('TREES', flat(trees)), ('ROCKS', flat(rocks)), ('REEFS', flat(reefs)), ('MARKS', marks), ('LANDMARKS', amers), ('LAND_GRID', land_grid), ('LAND', land_h),
                ('BEACH_GRID', beach_grid), ('BEACH', beach_h), ('SEA_GRID', sea_grid), ('SEA', sea_h), ('HORIZON', ring)):
    print(f'export const {name} = {json.dumps(v, ensure_ascii=False, separators=(",", ":"))};')
sys.stderr.write(f'{len(line)} points de côte ({sum(sandy)} sable), z {line[0][1]:.0f}..{line[-1][1]:.0f}, {len(houses)} maisons ({sum(h[5] for h in houses)} église), {len(trees)} arbres, {len(rocks)} rochers, horizon {sum(r>0 for r in ring)}/720\n{marks}\n{amers}\n{reefs}\n')
