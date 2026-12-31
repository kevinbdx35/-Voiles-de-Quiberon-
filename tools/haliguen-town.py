"""Bâtiments et arbres du bourg de Port-Haliguen, dans le repère de tools/kerbourgnec.py.

Usage : python3 -I tools/haliguen-town.py bati.json > src/places/haliguen-town.data.js
  bati.json : extrait Overpass (« out geom ») de l'emprise 47.4820,-3.1120,47.4935,-3.0950 :
    way building = * ; node natural = tree
Repère : mètres, x vers l'est, z vers le sud, origine sur l'école de voile de Kerbourgnec.
Chaque bâtiment est ramené à son plus petit rectangle orienté, comme ceux de Kerbourgnec.
"""
import json, math, sys

LAT, LON = 47.5137, -3.12704
KX = 111320 * math.cos(math.radians(LAT))
xy = lambda p: ((p['lon'] - LON) * KX, -(p['lat'] - LAT) * 111195)
osm = json.load(open(sys.argv[1]))['elements']

# 0 maison, 1 immeuble, 2 hangar ou abri à toit plat
KIND = {'apartments': 1, 'retail': 2, 'roof': 2, 'service': 2, 'shed': 2, 'garages': 2, 'kiosk': 2}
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
    houses.append([round(x), round(z), round(L), round(W), round(a % math.pi, 2), KIND.get(t['building'], 0)])
houses.sort()
trees = sorted([round(v) for v in xy(n)] for n in osm if n['type'] == 'node' and n.get('tags', {}).get('natural') == 'tree')

print('// Bourg de Port-Haliguen : emprises des bâtiments et arbres isolés, © contributeurs OpenStreetMap (ODbL).')
print('// Généré par tools/haliguen-town.py ; ne pas modifier à la main. Les hauteurs ne sont pas dans la source.')
print('// x, z, longueur, largeur, orientation (rad), genre (0 maison, 1 immeuble, 2 hangar ou abri)...')
print('export const TOWN_HOUSES = [' + ','.join(str(v) for h in houses for v in h) + '];')
print('// x, z...')
print('export const TOWN_TREES = [' + ','.join(str(v) for t in trees for v in t) + '];')
sys.stderr.write(f'{len(houses)} bâtiments ({sum(h[5] == 1 for h in houses)} immeubles, {sum(h[5] == 2 for h in houses)} hangars), {len(trees)} arbres\n')
