#!/usr/bin/env python3
"""MakeHuman verisini (CC0) uygulama için kompakt ikili dosyalara çevirir.

Kullanım:
  git clone --depth 1 https://github.com/makehumancommunity/makehuman.git mh
  python3 tools/convert_makehuman.py mh/makehuman/data app/src/main/assets/www/data

Çıktı:
  body_mesh.bin   : gövde ağı (konum, UV, üçgenler) + başlık JSON
  targets.bin     : int16 nicemlenmiş köşe farkları
  targets.json    : hedef adı -> {offset, scale}
"""
import sys, os, json, struct, array
from collections import OrderedDict

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)

# ---- base.obj ----
V, VT, faces = [], [], []   # faces: (group, [(v,vt)...])
group = None
for line in open(os.path.join(src, '3dobjs/base.obj')):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append(tuple(map(float, p[1:4])))
    elif p[0] == 'vt': VT.append(tuple(map(float, p[1:3])))
    elif p[0] == 'g': group = p[1]
    elif p[0] == 'f':
        faces.append((group, [tuple(int(x) - 1 for x in t.split('/')[:2]) for t in p[1:]]))

body_faces = [f for g, f in faces if g == 'body']
body_set = sorted({v for f in body_faces for v, _ in f})
joint_set = sorted({v for g, f in faces if g and g.startswith('joint-') for v, _ in f} - set(body_set))
kept = body_set + joint_set            # saklanan köşeler (gövde + eklem yardımcıları)
kmap = {v: i for i, v in enumerate(kept)}
nBody = len(body_set)
assert body_set == list(range(nBody)), 'gövde köşeleri 0..N-1 değil'

# genişletilmiş köşeler: (konum, uv) çiftleri; üçgenleme
exp, expmap, tris = [], {}, []
def ev(v, vt):
    k = (v, vt)
    if k not in expmap:
        expmap[k] = len(exp); exp.append(k)
    return expmap[k]
for f in body_faces:
    ids = [ev(v, vt) for v, vt in f]
    for i in range(1, len(ids) - 1):
        tris += [ids[0], ids[i], ids[i + 1]]
assert len(exp) < 65536

def pad4(b): return b + b'\0' * ((-len(b)) % 4)
sections = OrderedDict()
sections['basePos'] = pad4(array.array('f', [c for v in kept for c in V[v]]).tobytes())
sections['expPos'] = pad4(array.array('H', [kmap[v] for v, _ in exp]).tobytes())
sections['expUV'] = pad4(array.array('f', [c for _, vt in exp for c in VT[vt]]).tobytes())
sections['tris'] = pad4(array.array('H', tris).tobytes())
hdr = {'nKept': len(kept), 'nBody': nBody, 'nExp': len(exp), 'nTri': len(tris) // 3, 'offsets': {}}
off = 0
for k, b in sections.items():
    hdr['offsets'][k] = off; off += len(b)
hb = pad4(json.dumps(hdr).encode())
with open(os.path.join(out, 'body_mesh.bin'), 'wb') as fo:
    fo.write(struct.pack('<I', len(hb))); fo.write(hb)
    for b in sections.values(): fo.write(b)

# ---- hedefler ----
tdir = os.path.join(src, 'targets/macrodetails')
names = []
for race in ('african', 'asian', 'caucasian'):
    for g in ('female', 'male'):
        for a in ('baby', 'child', 'young', 'old'):
            names.append(f'{race}-{g}-{a}')
for g in ('female', 'male'):
    for a in ('baby', 'child', 'young', 'old'):
        for m in ('minmuscle', 'averagemuscle', 'maxmuscle'):
            for w in ('minweight', 'averageweight', 'maxweight'):
                names.append(f'universal-{g}-{a}-{m}-{w}')

index, blob, pos = OrderedDict(), bytearray(), 0
for n in names:
    path = os.path.join(tdir, n + '.target')
    d = {}
    for line in open(path):
        if line.startswith('#') or not line.strip(): continue
        p = line.split()
        i = int(p[0])
        if i in kmap: d[kmap[i]] = (float(p[1]), float(p[2]), float(p[3]))
    mx = max([abs(c) for t in d.values() for c in t] + [1e-9])
    scale = mx / 32767.0
    arr = array.array('h', [0]) * (len(kept) * 3)
    for i, t in d.items():
        for c in range(3): arr[i * 3 + c] = round(t[c] / scale)
    b = arr.tobytes()
    index[n] = {'offset': pos, 'scale': scale}
    blob += b; pos += len(b)
open(os.path.join(out, 'targets.bin'), 'wb').write(blob)
json.dump(index, open(os.path.join(out, 'targets.json'), 'w'))
print('köşe', len(kept), 'gövde', nBody, 'üçgen', len(tris) // 3, 'hedef', len(names), 'targets.bin', len(blob) // 1024, 'KB')
