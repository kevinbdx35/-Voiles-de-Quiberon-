"""Bâtiments et arbres du bourg de Port-Haliguen, dans le repère de tools/kerbourgnec.py.

Usage : python3 -I tools/haliguen-town.py bati.json > src/places/haliguen-town.data.js
  bati.json : extrait Overpass (« out geom ») de l'emprise 47.4820,-3.1120,47.4935,-3.0950 :
    way building = * ; node natural = tree ; way highway = * ; way amenity = parking
Repère : mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.
Chaque bâtiment est ramené à son plus petit rectangle orienté, comme ceux de Kerbourgnec.
"""
import json, math, sys

LAT, LON = 47.5137, -3.12704
KX = 111320 * math.cos(math.radians(LAT))
xy = lambda p: ((p['lon'] - LON) * KX, -(p['lat'] - LAT) * 111195)
osm = json.load(open(sys.argv[1]))['elements']

# 0 maison, 1 immeuble, 2 hangar ou abri à toit plat, 3 pavillon du port : gardé dans la liste pour ne pas décaler les tirages des autres
KIND = {'apartments': 1, 'retail': 2, 'roof': 2, 'service': 2, 'shed': 2, 'garages': 2, 'kiosk': 2}
# Pavillons du port, au bord du bassin du Mané, gardés avec leur contour exact : identifiant OpenStreetMap -> genre
# (0 commerces et restaurant, 1 capitainerie). La source ne les nomme pas : ils sont reconnus sur le plan du port.
PAVILIONS = {1284838507: 0, 1013168447: 1}
houses = []
for w in osm:
    t = w.get('tags', {})
    if w['type'] != 'way' or 'building' not in t or t.get('name') == 'Ancien phare': continue  # le vieux phare est modelé à part
    P = [xy(p) for p in w['geometry']][:-1]
    if len(P) < 3: continue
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
    if A < 28 or W < 3.5: continue
    houses.append([round(x), round(z), round(L), round(W), round(a % math.pi, 2), 3 if w['id'] in PAVILIONS else KIND.get(t['building'], 0)])
houses.sort()
trees = sorted([round(v) for v in xy(n)] for n in osm if n['type'] == 'node' and n.get('tags', {}).get('natural') == 'tree')

# Chaussées : la source donne l'axe et le genre de la voie, pas sa largeur. Les largeurs sont interprétées.
WIDTH = {'tertiary': 6, 'unclassified': 5.5, 'residential': 5, 'living_street': 4.5, 'service': 3.5}
SERVICE = {'parking_aisle': 4.5, 'driveway': 3, 'alley': 3}
flat = lambda P: ','.join(f'{v:.1f}'.rstrip('0').rstrip('.') for p in P for v in p)
roads, lots = [], []
for w in osm:
    t = w.get('tags', {})
    if w['type'] != 'way': continue
    P = [xy(p) for p in w['geometry']]
    if t.get('amenity') == 'parking' or (t.get('highway') == 'service' and t.get('area') == 'yes'):
        if P[0] == P[-1] and len(P) > 3: lots.append(P[:-1])
    elif t.get('highway') in WIDTH and t.get('area') != 'yes' and 'leisure' not in t:  # la cale du Porigo est modelée à part
        roads.append((SERVICE.get(t.get('service'), WIDTH[t['highway']]), P))
roads.sort(key=lambda r: (-r[0], r[1]))
lots.sort()

print('// Bourg de Port-Haliguen : emprises des bâtiments et arbres isolés, © contributeurs OpenStreetMap (ODbL).')
print('// Généré par tools/haliguen-town.py ; ne pas modifier à la main. Les hauteurs ne sont pas dans la source.')
print('// x, z, longueur, largeur, orientation (rad), genre (0 maison, 1 immeuble, 2 hangar ou abri, 3 pavillon du port dessiné à part)...')
print('export const TOWN_HOUSES = [' + ','.join(str(v) for h in houses for v in h) + '];')
print('// x, z...')
print('export const TOWN_TREES = [' + ','.join(str(v) for t in trees for v in t) + '];')
print('// Pavillons du port : genre (0 commerces et restaurant, 1 capitainerie), puis contour, x, z...')
print('export const TOWN_PAVILIONS = [' + ','.join(f"[{PAVILIONS[w['id']]},{flat([xy(p) for p in w['geometry']][:-1])}]" for w in osm if w['type'] == 'way' and w['id'] in PAVILIONS) + '];')
print('// Chaussées : largeur (m, interprétée d\'après le genre de la voie), puis x, z... le long de l\'axe.')
print('export const TOWN_ROADS = [' + ','.join(f'[{w},{flat(P)}]' for w, P in roads) + '];')
print('// Parkings et aires de service : contour, x, z...')
print('export const TOWN_LOTS = [' + ','.join(f'[{flat(P)}]' for P in lots) + '];')
sys.stderr.write(f'{len(roads)} chaussées ({round(sum(math.dist(P[i], P[i + 1]) for _, P in roads for i in range(len(P) - 1)))} m), {len(lots)} parkings\n')
sys.stderr.write(f'{len(houses)} bâtiments ({sum(h[5] == 1 for h in houses)} immeubles, {sum(h[5] == 2 for h in houses)} hangars), {len(trees)} arbres\n')
