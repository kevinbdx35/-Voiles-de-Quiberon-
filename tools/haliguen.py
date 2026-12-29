"""Données de Port-Haliguen et de son approche, dans le repère de tools/kerbourgnec.py (qui n'est pas régénéré).

Usage : python3 -I tools/haliguen.py haliguen.json plages.json litto3d/ > src/places/haliguen.data.js
  haliguen.json : extrait Overpass (« out geom ») de l'emprise 47.470,-3.125,47.506,-3.060 :
    man_made = breakwater, pier ; natural = coastline ; seamark:type = *
  plages.json : extrait Overpass (« out geom ») de l'emprise 47.470,-3.165,47.502,-3.070 : way natural = beach, sand
  litto3d/ : dalles MNT1M (.asc) 0239 à 0242, 6727 à 6730, et MNT5M 0240 à 0243, 6727 à 6729, tirées des paquets 0235_6730 et 0240_6730 du Shom
    https://services.data.shom.fr/INSPIRE/telechargement/prepackageGroup/LITTO3D_BZH_2018_2021_PACK_DL
Repère : mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.
"""
import array, glob, json, math, re, sys

LAT, LON = 47.5137, -3.12704
KX = 111320 * math.cos(math.radians(LAT))
MEAN_SEA = 3.13 - 2.699  # niveau moyen au-dessus du zéro IGN69 à Port-Haliguen (Shom, RAM 2025)
PORT = (1560, 2540, 5, 141, 149)  # x0, z0, pas, nx, nz
APPROACH = (600, 600, 20, 146, 156)
JOIN = (1129.4, 2198.9)  # premier point du trait de côte de kerbourgnec.data.js : le nouveau s'y raccorde
SOUTH = 3700

xy = lambda p: ((p['lon'] - LON) * KX, -(p['lat'] - LAT) * 111195)
osm = json.load(open(sys.argv[1]))['elements']

tiles = {}
for path in glob.glob(sys.argv[3] + '/*.asc'):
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
    if step == 5 and not t:  # dalle à 5 m non téléchargée : moyenne des mailles de 1 m
        v = [c for a in range(-2, 3) for b in range(-2, 3) if (c := cell(1, i * 5 + a, j * 5 + b)) is not None]
        return sum(v) / len(v) if len(v) > 12 else None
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


# Pieux des pontons, vus par le lidar terrestre (source 58 de Litto3D) : liste fermée, maille la plus haute de chacun, et ponton de pontoons.data.js.
# Chacun a été vérifié sur la photo aérienne de juillet 2024 ; relevés de 2020 pour le ponton de la Baie, absent en 2016.
PILES = [
    (2056.0, 3008.3, 'porigo-a'), (2070.9, 2955.0, 'porigo-a'), (2078.0, 2930.3, 'porigo-a'), (2048.2, 3037.1, 'porigo-a'), (2064.7, 2978.5, 'porigo-a'), (2042.0, 3060.6, 'porigo-a'),
    (2066.3, 2921.2, 'porigo-a-bar'), (2090.9, 2928.3, 'porigo-a-bar'),
    (2100.3, 2997.9, 'porigo-b'), (2073.7, 3081.3, 'porigo-b'), (2107.5, 2975.2, 'porigo-b'), (2080.9, 3057.6, 'porigo-b'), (2090.5, 3026.7, 'porigo-b'),
    (2095.8, 2966.1, 'porigo-b-bar'), (2120.5, 2974.2, 'porigo-b-bar'),
    (2104.2, 3113.0, 'porigo-c'), (2113.2, 3087.2, 'porigo-c'), (2139.3, 3009.9, 'porigo-c'), (2132.0, 3032.6, 'porigo-c'), (2122.2, 3061.4, 'porigo-c'),
    (2072.8, 2849.4, 'porigo-bay'), (2107.2, 2892.9, 'porigo-bay'), (2125.0, 2915.6, 'porigo-bay'), (2090.5, 2871.1, 'porigo-bay'),
    (2013.1, 3023.7, 'porigo-mole-east'),
]


def spike(x, z):
    """Mailles de 1 m soulevées par un pieu : d'un seul tenant depuis sa tête, au-dessus de -0,6 m ou de 0,4 m plus hautes que le fond médian à la ronde."""
    def high(i, j):
        v = cell(1, i, j)
        if v is None or v > -0.6 or v <= -3.6: return v is not None and v > -0.6
        near = sorted(h for a in range(-10, 11, 2) for b in range(-10, 11, 2) if (h := cell(1, i + a, j + b)) is not None)
        return v > near[len(near) // 2] + 0.4

    X, Y = lambert(x, z)
    todo = [(round(X), round(Y))]
    found = set(todo)
    while todo:
        i, j = todo.pop()
        for c in [(i + a, j + b) for a in (-1, 0, 1) for b in (-1, 0, 1)]:
            if c not in found and high(*c):
                found.add(c)
                todo.append(c)
        if len(found) > 40: sys.exit(f'le pic ({x}, {z}) touche un ouvrage : à revoir')
    return found


# Mur submersible du Mané et sa porte, vus par le lidar terrestre (source 58) : une ligne de 1 à 2,5 m de large, sommet vers -0,07 m,
# entre l'éperon et le musoir du bassin à flot. Axe ajusté sur le relevé à 1 m pour le second tronçon ; le premier couvre la porte, mal résolue.
# Trop mince pour le relief à 5 m, qui en faisait une crête en dents de scie : il en est retiré, et dessiné d'après src/places/mane.data.js.
MANE = [(1901.5, 3004.5), (1914, 3014.9), (1952, 3028.6)]
MANE_REACH = (4.5, 2.5)  # demi-largeur de recherche de chaque tronçon (m)


def sill():
    """Mailles de 1 m soulevées par le mur ou sa porte : sous 1 m, donc hors des quais, et au-dessus de -0,6 m ou de 0,4 m plus hautes que le fond médian à la ronde."""
    found = set()
    for (a, b), reach in zip(zip(MANE, MANE[1:]), MANE_REACH):
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        u, w = (b[0] - a[0]) / length, (b[1] - a[1]) / length
        for s in range(int(length * 2) + 1):
            for o in range(int(-reach * 2), int(reach * 2) + 1):
                X, Y = lambert(a[0] + u * s / 2 - w * o / 2, a[1] + w * s / 2 + u * o / 2)
                i, j = round(X), round(Y)
                v = cell(1, i, j)
                if (i, j) in found or v is None or v >= 1 or v <= -3.6: continue
                near = sorted(h for p in range(-10, 11, 2) for q in range(-10, 11, 2) if (h := cell(1, i + p, j + q)) is not None)
                if v > -0.6 or v > near[len(near) // 2] + 0.4: found.add((i, j))
    return found


def repair(grid, h, piles):
    """Efface des mailles du relief (pieux, mur) : la règle de relief(), sans elles ni celles qui les touchent. Rend [point, altitude d'origine] ; la nouvelle est interpolée."""
    x0, z0, pas, nx, nz = grid
    beside = {(i + a, j + b) for i, j in piles for a in (-1, 0, 1) for b in (-1, 0, 1)}
    repaired = []
    for k in range(nx * nz):
        X, Y = lambert(x0 + k % nx * pas, z0 + k // nx * pas)
        near = [(round(X) + a, round(Y) + b) for a in range(-2, 3) for b in range(-2, 3)]
        if piles.isdisjoint(near): continue
        v, reach = [], 2
        while not v:  # tout le voisinage est effacé : on cherche plus loin, de 2 m en 2 m
            v = sorted(c for a in range(-reach, reach + 1) for b in range(-reach, reach + 1) if (q := (round(X) + a, round(Y) + b)) not in beside and (c := cell(1, *q)) is not None)
            reach += 2
        new = round((v[len(v) // 2] if v[len(v) // 2] > -0.6 else v[-1]) * 100)
        if new >= h[k]: continue  # la correction creuse, elle ne comble pas : au pied d'un quai, le point reste celui du relevé
        repaired.append([k, h[k]])
        h[k] = new
    return repaired


def seg(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    n = dx * dx + dz * dz
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / n)) if n else 0
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def simplify(line, tol):
    if len(line) < 3: return line
    k, d = max(((i, seg(line[i], line[0], line[-1])) for i in range(1, len(line) - 1)), key=lambda v: v[1])
    return simplify(line[:k + 1], tol)[:-1] + simplify(line[k:], tol) if d > tol else [line[0], line[-1]]


def inside(p, poly):
    r = False
    for a, b in zip(poly[-1:] + poly, poly):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: r = not r
    return r


beaches = [[xy(p) for p in w['geometry']] for w in json.load(open(sys.argv[2]))['elements'] if w['tags'].get('natural') in ('beach', 'sand')]
is_sand = lambda p: any(inside(p, b) or min(seg(p, q, r) for q, r in zip(b, b[1:])) < 14 for b in beaches)

coast, pontoons, piers, marks, dangers, lights = [], [], [], [], [], {}
for e in osm:
    t = e.get('tags', {})
    if 'geometry' in e:
        line = [xy(p) for p in e['geometry']]
        if t.get('natural') == 'coastline':
            # Du sud vers le nord, jusqu'au point où commence l'ancien trait de côte.
            end = min(range(len(line)), key=lambda i: math.dist(line[i], JOIN))
            start = max(i for i in range(end) if line[i][1] > SOUTH)
            run = [p for p in simplify(line[start:end + 1], 2)][:-1]
            sandy = [int(is_sand(p)) for p in run]
            coast = [[round(a), round(b)] for a, b in run]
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

# --- Digues : profils du relevé à 1 m, perpendiculaires à l'axe de chaque ouvrage. ---

def mid(v): return sorted(v)[len(v) // 2]


def height(x, z):
    X, Y = lambert(x, z)
    return cell(1, round(X), round(Y))


def recentre(a, b, reach, wall, edge=False):
    """Recale un tronçon tracé à la main sur la crête relevée, tous les 2 m, puis droite des moindres carrés. `wall` : suit le muret, `edge` : le bord du quai, la terre à gauche ; sinon le milieu de la crête."""
    n = math.dist(a, b)
    ux, uz = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    pts = []
    margin = 2 if edge else 8
    for t in range(margin, int(n) - margin + 1, 1 if edge else 2):
        row = {o: h for o in range(-reach, reach + 1) if (h := height(a[0] + ux * t - uz * o, a[1] + uz * t + ux * o)) is not None}
        if not row or max(row.values()) < 2.9: continue
        if edge:  # dernière maille haute avant la chute vers l'eau
            deck = [o for o in range(-reach, reach) if row.get(o, -9) > 2.4 and row.get(o + 1, 9) <= 2.4]
            if deck: pts.append((t, min(deck, key=abs)))
            continue
        left = right = max(row, key=row.get)
        while not wall and row.get(left - 1, -9) > 2.9: left -= 1
        while not wall and row.get(right + 1, -9) > 2.9: right += 1
        pts.append((t, (left + right) / 2))
    if edge and len(pts) < 6:  # trop court pour une droite : simple décalage
        mt, mo, k = 0, mid([o for _, o in pts]) if pts else 0, 0
        pts = []
    for _ in range(4 if pts else 0):  # les élargissements ponctuels sont écartés
        mt, mo = sum(t for t, _ in pts) / len(pts), sum(o for _, o in pts) / len(pts)
        k = sum((t - mt) * (o - mo) for t, o in pts) / sum((t - mt) ** 2 for t, _ in pts)
        gap = lambda p: abs(p[1] - mo - k * (p[0] - mt))
        pts = [p for p in pts if gap(p) <= max(0.6, 1.5 * mid([gap(q) for q in pts]))]
    at = lambda t: (a[0] + ux * t - uz * (mo + k * (t - mt)), a[1] + uz * t + ux * (mo + k * (t - mt)))
    return at(0), at(n)


def crossing(p, q, r, s):
    d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0])
    t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d
    return p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])


def corner(u, v):
    """Rencontre de deux tronçons ; presque alignés, le milieu de leurs bouts."""
    bend = math.sin(math.atan2(v[1][1] - v[0][1], v[1][0] - v[0][0]) - math.atan2(u[1][1] - u[0][1], u[1][0] - u[0][0]))
    return crossing(*u, *v) if abs(bend) > 0.25 else ((u[1][0] + v[0][0]) / 2, (u[1][1] + v[0][1]) / 2)


def profiles(name, path, reach, sides, head, tail=0, wall=False, edge=False, quay=False, skip=lambda x, z, h: False):
    """Coupes en travers. `sides` : demi-largeurs à gauche et à droite ; `head`, `tail` : longueurs relevées au-delà du bout et de la racine."""
    legs = [recentre(a, b, reach, wall, edge) for a, b in zip(path, path[1:])]
    axis = [legs[0][0]] + [corner(u, v) if edge else crossing(*u, *v) for u, v in zip(legs, legs[1:])] + [legs[-1][1]]
    across = [o for o in range(-sides[0], sides[1] + 1) if abs(o) <= 8 or o % 2 == 0]
    stations = []
    for k, (a, b) in enumerate(zip(axis, axis[1:])):
        n = math.dist(a, b)
        u = ((b[0] - a[0]) / n, (b[1] - a[1]) / n)
        def inner(c, d):
            """Longueur, de part et d'autre d'un coude, où les coupes se croiseraient du côté intérieur."""
            bend = math.remainder(math.atan2(d[1], d[0]) - math.atan2(c[1], c[0]), 2 * math.pi)
            return sides[bend > 0] * math.tan(abs(bend) / 2) + 2

        unit = lambda p, q: ((q[0] - p[0]) / math.dist(p, q), (q[1] - p[1]) / math.dist(p, q))
        lo = inner(unit(axis[k - 1], a), u) if k else 0
        hi = n - (inner(u, unit(b, axis[k + 2])) if k + 2 < len(axis) else 0)
        if k:  # au coude, la coupe suit la bissectrice
            v = unit(axis[k - 1], a)
            m = (-u[1] - v[1], u[0] + v[0])
            scale = 2 / (m[0] ** 2 + m[1] ** 2)
            stations.append((a, (m[0] * scale, m[1] * scale), u, 1))
        else:
            stations += [((a[0] + u[0] * t, a[1] + u[1] * t), (-u[1], u[0]), u, 0) for t in range(-head, 1 if edge else 13, 2)]
            lo = 2 if edge else 18
        count = max(1, round((hi - lo) / 8))
        if hi - lo > 1: stations += [((a[0] + u[0] * t, a[1] + u[1] * t), (-u[1], u[0]), u, 3) for t in (lo + (hi - lo) * i / count for i in range(count + 1))]
        if k + 2 == len(axis): stations += [((b[0] + u[0] * t, b[1] + u[1] * t), (-u[1], u[0]), u, 1) for t in range(2, tail + 1, 2)]
    sections, holes = [], []
    for (x, z), (nx, nz), (ux, uz), window in stations:
        row = []
        for o in across:
            v = []
            for w in range(-window, window + 1):
                p = (x + nx * o + ux * w, z + nz * o + uz * w)
                near = [height(p[0] + nx * d, p[1] + nz * d) for d in ((-0.5, 0, 0.5) if wall and o == 0 else (0,))]
                near = [h for h in near if h is not None and not skip(*p, h)]
                if near: v.append(max(near))
            row.append(mid(v) if v else None)
        known = [i for i, v in enumerate(row) if v is not None]
        holes += [len(sections) * len(across) + i for i, v in enumerate(row) if v is None]
        for i, v in enumerate(row):
            if v is None:  # sans mesure : entre les deux points mesurés voisins
                l, r = max((j for j in known if j < i), default=None), min((j for j in known if j > i), default=None)
                row[i] = row[r] if l is None else row[l] if r is None else row[l] + (row[r] - row[l]) * (across[i] - across[l]) / (across[r] - across[l])
        for i in range(2, len(row) - 2):  # creux d'une ou deux mailles au milieu d'une crête
            rim = min(max(row[i - 2:i]), max(row[i + 1:i + 3]))
            if rim > 3 and rim - row[i] > 1: row[i] = rim
        sections.append([round(x, 1), round(z, 1), round(nx, 3), round(nz, 3)] + [round(v * 100) for v in row])
    if wall:  # muret large d'une maille : la médiane de cinq coupes efface les créneaux dus à la grille
        c = across.index(0) + 4
        top = [s[c] for s in sections]
        for i, s in enumerate(sections):
            near = [v for v in top[max(0, i - 2):i + 3] if v > 330]
            if top[i] > 330: s[c] = mid(near)
    return {'name': name, 'across': across, 'sections': sections, **({'holes': holes} if edge or quay else {})}


# Épis : murs minces, visibles dans le relevé à 1 m sauf les 14 derniers mètres à l'ouest, déduits du feu. [mur relevé, début et fin]
WALLS = {'épi ouest': ((2018, 2747), (2034, 2739)), 'épi est': ((2106, 2704), (2098, 2693))}


def spur(a, b):
    """Crête et largeur apparentes d'un mur mince : médiane des plus hauts points et des largeurs au-dessus de 2,5 m."""
    n = math.dist(a, b)
    ux, uz = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    tops, wide = [], []
    for t in range(3, int(n) - 1):
        row = [height(a[0] + ux * t - uz * o / 4, a[1] + uz * t + ux * o / 4) or -9 for o in range(-12, 13)]
        if max(row) > 2.5:
            tops.append(max(row))
            wide.append(sum(v > 2.5 for v in row) / 4)
    return round(mid(tops) * 100), round(mid(wide), 1)


beside = lambda x, z, h: any(seg((x, z), a, b) < 3.2 for a, b in WALLS.values())
socle = lambda x, z, h: h > 4.4 and math.dist((x, z), (2012, 2752)) < 6  # massif d'un feu, qui n'est pas la crête
works = [
    profiles('digue ouest', [(2011, 2751), (1890, 2620), (1770, 2679), (1675, 2770), (1626, 2814)], 8, (20, 30), 26, wall=True, skip=lambda *p: beside(*p) or socle(*p)),
    profiles('digue est', [(2106, 2704), (2126, 2732), (2106, 2862)], 8, (20, 20), 20, skip=beside),
    profiles('ancien brise-lames', [(2068, 2825), (2166, 2955)], 8, (28, 18), 14, tail=44, wall=True),
    profiles('jetée centrale', [(2047, 2876), (2012, 3009), (2001, 3036)], 8, (12, 8), 6, tail=16),
]
# Quais : le trait de côte d'OpenStreetMap donne le tracé, le relevé à 1 m recale le bord et donne les hauteurs. La terre est à gauche.
# Cale et darse au sud, plages et enrochements naturels : laissés au relief, leurs bords n'y sont pas nets.
quays = [
    profiles('môle est', [(2205, 3004), (2138, 3162)], 8, (20, 20), 4, tail=4, wall=True, quay=True),
    profiles('môle du vieux port', [(1936, 3060), (1889, 3088)], 6, (12, 12), 6, tail=16, quay=True),
    profiles("musoir du bassin à flot", [(1949, 3035), (1984, 3052)], 6, (16, 8), 6, tail=4, quay=True),
    profiles('éperon du bassin à flot', [(1901, 3005), (1884, 2990)], 6, (12, 12), 6, tail=14, quay=True),
    profiles('bassin à flot', [(1889, 3084), (1867, 3065), (1821, 3067), (1819, 3002), (1886, 2998)], 4, (12, 8), 0, edge=True),
    profiles('terre-plein ouest', [(1882, 2983), (1863, 2975), (1814, 2923), (1784, 2903), (1747, 2880), (1752, 2854), (1741, 2841), (1677, 2773)], 4, (12, 8), 0, edge=True),
    profiles('vieux port', [(1964, 3047), (1972, 3054), (1980, 3066), (1985, 3076), (1990, 3098), (1988, 3115), (1989, 3140), (1982, 3161), (1974, 3180), (1965, 3193), (1947, 3212),
                            (1928, 3235), (1905, 3211), (1905, 3144), (1889, 3112), (1885, 3094)], 4, (12, 8), 0, edge=True),
    profiles('terre-plein sud', [(2134, 3150), (2047, 3095), (2051, 3088), (2030, 3074)], 4, (12, 8), 0, edge=True),
    profiles('retour de la cale', [(2030, 3074), (2032, 3093)], 4, (12, 8), 0, edge=True),
    profiles('mur de la plage', [(2084, 3172), (2105, 3167), (2137, 3165)], 4, (12, 3), 0, edge=True),
]
spurs = []
for name, (a, b) in WALLS.items():
    top, wide = spur(a, b)
    spurs.append({'name': name, 'line': [*a, *b], 'top': top, 'wide': wide, 'measured': True})
    if name == 'épi ouest': spurs.append({'name': name, 'line': [*b, *west], 'top': top, 'wide': wide, 'measured': False})

port_h, port_holes = relief(PORT, 1, 2)
port_repaired = repair(PORT, port_h, set().union(*(spike(x, z) for x, z, _ in PILES)))
port_walled = repair(PORT, port_h, sill())
piles = [[x, z, round(height(x, z) * 100), on] for x, z, on in PILES]
app_h, app_holes = relief(APPROACH, 5, 10)

print('// Généré par tools/haliguen.py. © contributeurs OpenStreetMap / OpenSeaMap (ODbL), relief et fonds Shom - IGN 2024 (Litto3D).')
print('// Altitudes en cm par rapport au niveau moyen de la mer. Ne pas utiliser pour naviguer.')
print("// Mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.")
for note, name, v in (
    ("Du sud vers le nord, jusqu'au début du trait de côte de kerbourgnec.data.js.", 'COAST', coast), ('', 'SANDY', sandy), ('Ouvrages fixes : digues, jetées et quais.', 'PIERS', piers), ('Pontons flottants.', 'PONTOONS', pontoons),
    ("Épis déflecteurs : tracé approximatif, déduit des feux et du projet de 2015. Ce que le relevé en montre est dans SPURS.", 'DEFLECTORS', deflectors),
    ('', 'MARKS', marks), ('[x, z, nature, sommet relevé à moins de 12 m]', 'DANGERS', dangers),
    ('[x0, z0, pas, nx, nz]', 'PORT_GRID', PORT), ('', 'PORT', port_h), ('', 'APPROACH_GRID', APPROACH), ('', 'APPROACH', app_h),
    ('Points absents du relevé, comblés par leurs voisins : à ne pas présenter comme des sondes.', 'PORT_HOLES', port_holes), ('', 'APPROACH_HOLES', app_holes),
    ("Points de PORT soulevés par un pieu : [rang, altitude d'origine du relevé]. La valeur de PORT y est interpolée d'après les mailles voisines, sans être une sonde.", 'PORT_REPAIRED', port_repaired),
    ("Points de PORT soulevés par le mur submersible du Mané ou sa porte : même format. Le mur est dessiné d'après mane.data.js ; la valeur de PORT y est interpolée, sans être une sonde.", 'PORT_WALLED', port_walled),
    ("Pieux des pontons du Porigo : [x, z, plus haute maille relevée, qui peut être sous la tête, identifiant dans pontoons.data.js]. Position à 1 m près. Absents du relief.", 'PILES', piles),
    ("Digues : coupes du relevé à 1 m. Une coupe : [x, z, direction en travers, puis altitudes en cm aux distances `across` de l'axe].", 'WORKS', works),
    ("Quais, même format. `holes` : points sans mesure (coupe x nombre de points + rang), interpolés entre leurs voisins.", 'QUAYS', quays),
    ("Épis, approximatifs. `top` (cm) et `wide` (m) : apparents dans le relevé à 1 m. measured: false = absent du relevé, prolongé jusqu'au feu.", 'SPURS', spurs)):
    if note: print('// ' + note)
    print(f'export const {name} = {json.dumps(v, ensure_ascii=False, separators=(",", ":"))};')
sys.stderr.write(f'{len(coast)} points de côte, {len(piers)} ouvrages, {len(pontoons)} pontons, trous {len(port_holes)}/{len(port_h)}, {len(port_repaired)} points réparés, {len(port_walled)} sous le mur du Mané et {len(app_holes)}/{len(app_h)}\n{marks}\n{dangers}\n{deflectors}\n{spurs}\n')
