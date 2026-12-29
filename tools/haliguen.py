"""Données de Port-Haliguen et de son approche, dans le repère de tools/kerbourgnec.py (qui n'est pas régénéré).

Usage : python3 -I tools/haliguen.py haliguen.json litto3d/ > src/places/haliguen.data.js
  haliguen.json : extrait Overpass (« out geom ») de l'emprise 47.470,-3.125,47.506,-3.060 :
    man_made = breakwater, pier ; natural = coastline ; seamark:type = *
  litto3d/ : dalles MNT5M et MNT1M (.asc) 0240 à 0242 et MNT5M 0243, 6727 à 6729, tirées du paquet 0240_6730 du Shom
    https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/LITTO3D_BZH_2018_2021_PACK_DL
Repère : mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.
"""
import array, glob, json, math, re, sys

LAT, LON = 47.5137, -3.12704
KX = 111320 * math.cos(math.radians(LAT))
MEAN_SEA = 3.13 - 2.699  # niveau moyen au-dessus du zéro IGN69 à Port-Haliguen (Shom, RAM 2025)
PORT = (1560, 2540, 5, 141, 149)  # x0, z0, pas, nx, nz
APPROACH = (1000, 1400, 20, 101, 101)

xy = lambda p: ((p['lon'] - LON) * KX, -(p['lat'] - LAT) * 111195)
osm = json.load(open(sys.argv[1]))['elements']

tiles = {}
for path in glob.glob(sys.argv[2] + '/*.asc'):
    m = re.search(r'_(\d{4})_(\d{4})_MNT(\d)M', path)
    if m: tiles[int(m[3]), int(m[1]), int(m[2])] = array.array('f', map(float, open(path).read().split('\n', 6)[6].split()))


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
    v = t[(-j % k) * k + i % k] if t else -99999
    return v - MEAN_SEA if v > -9000 else None


def around(x, z, step, radius):
    """Mailles relevées autour d'un point du jeu."""
    X, Y = lambert(x, z)
    i, j, n = round(X / step), round(Y / step), round(radius / step)
    return [v for a in range(-n, n + 1) for b in range(-n, n + 1) if (v := cell(step, i + a, j + b)) is not None]


def relief(grid, step, radius):
    """À terre, la médiane ; sous l'eau, le point le plus haut de la maille : une roche ne disparaît jamais entre deux points."""
    x0, z0, pas, nx, nz = grid
    h = []
    for j in range(nz):
        for i in range(nx):
            v = sorted(around(x0 + i * pas, z0 + j * pas, step, radius))
            h.append(None if not v else v[len(v) // 2] if v[len(v) // 2] > -0.6 else v[-1])
    holes = [k for k, v in enumerate(h) if v is None]
    while None in h:  # trous du relevé : comblés de proche en proche par la moyenne des voisins
        new = {}
        for k in [k for k, v in enumerate(h) if v is None]:
            i, j = k % nx, k // nx
            near = [h[q * nx + p] for q in (j - 1, j, j + 1) for p in (i - 1, i, i + 1) if 0 <= p < nx and 0 <= q < nz and h[q * nx + p] is not None]
            if near: new[k] = sum(near) / len(near)
        for k, v in new.items(): h[k] = v
    return [round(v * 100) for v in h], holes


def seg(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    n = dx * dx + dz * dz
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / n)) if n else 0
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def simplify(line, tol):
    if len(line) < 3: return line
    k, d = max(((i, seg(line[i], line[0], line[-1])) for i in range(1, len(line) - 1)), key=lambda v: v[1])
    return simplify(line[:k + 1], tol)[:-1] + simplify(line[k:], tol) if d > tol else [line[0], line[-1]]


coast, pontoons, piers, marks, dangers, lights = [], [], [], [], [], {}
for e in osm:
    t = e.get('tags', {})
    if 'geometry' in e:
        line = [xy(p) for p in e['geometry']]
        if t.get('natural') == 'coastline':
            run = [p for p in line if 1000 < p[0] < 3000 and 1400 < p[1] < 3400]
            coast = [[round(a), round(b)] for a, b in simplify(run, 2)]
        elif t.get('man_made') in ('pier', 'breakwater') and 1500 < line[0][0] < 2300 and 2500 < line[0][1] < 3300:
            (pontoons if t.get('floating') == 'yes' else piers).append([round(v) for p in simplify(line, 1) for v in p])
    elif t.get('seamark:type'):
        x, z = xy(e)
        kind = t['seamark:type']
        if not (1000 < x < 3000 and 1400 < z < 3400): continue
        if kind.split('_')[0] in ('beacon', 'buoy'):
            marks.append([round(x), round(z), kind, t.get(f'seamark:{kind}:category', ''), t.get('seamark:name', '')])
        elif kind in ('rock', 'wreck'):
            near = around(x, z, 1, 12)
            dangers.append([round(x), round(z), kind, round(max(near) * 100) if near else None])
        elif kind == 'light_minor':
            lights[round(x)] = (round(x), round(z))

# Épis déflecteurs : 42 m au bout de la digue ouest, vers le feu de la digue extérieure, et 16 m au bout de celle-ci
# (procès-verbal de la Grande Commission Nautique, 4 décembre 2015). Les feux y ont été portés : chacun donne l'extrémité.
west, east = lights[2048], lights[2099]
deflectors = [[2011, 2751, *west], [2106, 2704, *east]]

port_h, port_holes = relief(PORT, 1, 2)
app_h, app_holes = relief(APPROACH, 5, 10)

print('// Généré par tools/haliguen.py. © contributeurs OpenStreetMap / OpenSeaMap (ODbL), relief et fonds Shom - IGN 2024 (Litto3D).')
print('// Altitudes en cm par rapport au niveau moyen de la mer. Ne pas utiliser pour naviguer.')
print("// Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.")
for note, name, v in (
    ('', 'COAST', coast), ('Ouvrages fixes : digues, jetées et quais.', 'PIERS', piers), ('Pontons flottants.', 'PONTOONS', pontoons),
    ('Épis déflecteurs : tracé déduit des feux et du projet de 2015, absent du relevé.', 'DEFLECTORS', deflectors),
    ('', 'MARKS', marks), ('[x, z, nature, sommet relevé à moins de 12 m]', 'DANGERS', dangers),
    ('[x0, z0, pas, nx, nz]', 'PORT_GRID', PORT), ('', 'PORT', port_h), ('', 'APPROACH_GRID', APPROACH), ('', 'APPROACH', app_h),
    ('Points absents du relevé, comblés par leurs voisins : à ne pas présenter comme des sondes.', 'PORT_HOLES', port_holes), ('', 'APPROACH_HOLES', app_holes)):
    if note: print('// ' + note)
    print(f'export const {name} = {json.dumps(v, ensure_ascii=False, separators=(",", ":"))};')
sys.stderr.write(f'{len(coast)} points de côte, {len(piers)} ouvrages, {len(pontoons)} pontons, trous {len(port_holes)}/{len(port_h)} et {len(app_holes)}/{len(app_h)}\n{marks}\n{dangers}\n{deflectors}\n')
