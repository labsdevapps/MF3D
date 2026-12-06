#!/usr/bin/env python3
"""MakeHuman verisini (CC0) uygulama için kompakt ikili dosyalara çevirir.

Kullanım:
  git clone --depth 1 https://github.com/makehumancommunity/makehuman.git mh
  python3 tools/convert_makehuman.py mh/makehuman/data app/src/main/assets/www/data

Çıktı:
  body_mesh.bin   : gövde ağı (konum, UV, üçgenler) + başlık JSON
  targets.bin     : int16 nicemlenmiş köşe farkları
  targets.json    : hedef adı -> {offset, scale} (makro hedefler + face-<özellik>-neg/pos yüz hedefleri)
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
# ---- yüz özellikleri: yan (l-/r-) hedefler birleştirilir; her özellik için -neg / -pos ----
FACE = OrderedDict([
    ('eyesize',   ([('eyes', 'eye-scale-decr', 2)], [('eyes', 'eye-scale-incr', 2)])),
    ('eyedist',   ([('eyes', 'eye-trans-in', 2)], [('eyes', 'eye-trans-out', 2)])),
    ('eyeopen',   ([('eyes', 'eye-height2-decr', 2)], [('eyes', 'eye-height2-incr', 2)])),
    ('eyetilt',   ([('eyes', 'eye-corner1-down', 2), ('eyes', 'eye-corner2-up', 2)],
                   [('eyes', 'eye-corner1-up', 2), ('eyes', 'eye-corner2-down', 2)])),
    ('brow',      ([('eyebrows', 'eyebrows-trans-down', 0)], [('eyebrows', 'eyebrows-trans-up', 0)])),
    ('nosesize',  ([('nose', n + '-decr', 0) for n in ('nose-scale-vert', 'nose-scale-horiz', 'nose-scale-depth')],
                   [('nose', n + '-incr', 0) for n in ('nose-scale-vert', 'nose-scale-horiz', 'nose-scale-depth')])),
    ('nosewidth', ([('nose', n + '-decr', 0) for n in ('nose-width1', 'nose-width2', 'nose-width3')],
                   [('nose', n + '-incr', 0) for n in ('nose-width1', 'nose-width2', 'nose-width3')])),
    ('nosetip',   ([('nose', 'nose-point-down', 0)], [('nose', 'nose-point-up', 0)])),
    ('mouthw',    ([('mouth', 'mouth-scale-horiz-decr', 0)], [('mouth', 'mouth-scale-horiz-incr', 0)])),
    ('lips',      ([('mouth', n + '-volume-decr', 0) for n in ('mouth-upperlip', 'mouth-lowerlip')],
                   [('mouth', n + '-volume-incr', 0) for n in ('mouth-upperlip', 'mouth-lowerlip')])),
    ('chinw',     ([('chin', 'chin-width-decr', 0)], [('chin', 'chin-width-incr', 0)])),
    ('chinfwd',   ([('chin', 'chin-prominent-decr', 0)], [('chin', 'chin-prominent-incr', 0)])),
    ('cheek',     ([('cheek', 'cheek-volume-decr', 2)], [('cheek', 'cheek-volume-incr', 2)])),
    ('ear',       ([('ears', 'ear-scale-decr', 2)], [('ears', 'ear-scale-incr', 2)])),
    ('forehead',  ([('forehead', 'forehead-scale-vert-decr', 0)], [('forehead', 'forehead-scale-vert-incr', 0)])),
    ('headw',     ([('head', 'head-scale-horiz-decr', 0)], [('head', 'head-scale-horiz-incr', 0)])),
])
def read_target(path):
    d = {}
    for line in open(path):
        if line.startswith('#') or not line.strip(): continue
        p = line.split()
        if int(p[0]) in kmap: d[kmap[int(p[0])]] = (float(p[1]), float(p[2]), float(p[3]))
    return d
def face_target(parts):
    acc = {}
    for folder, name, sided in parts:
        files = [name] if not sided else ['l-' + name, 'r-' + name]
        for f in files:
            for i, t in read_target(os.path.join(src, 'targets', folder, f + '.target')).items():
                a = acc.setdefault(i, [0.0, 0.0, 0.0])
                for c in range(3): a[c] += t[c]
    return acc
for key, (neg, pos_) in FACE.items():
    for sfx, parts in (('neg', neg), ('pos', pos_)):
        d = face_target(parts)
        assert d, key + sfx
        mx = max(abs(c) for t in d.values() for c in t) or 1e-9
        scale = mx / 32767.0
        arr = array.array('h', [0]) * (len(kept) * 3)
        for i, t in d.items():
            for c in range(3): arr[i * 3 + c] = round(t[c] / scale)
        b = arr.tobytes()
        index['face-%s-%s' % (key, sfx)] = {'offset': pos, 'scale': scale}
        blob += b; pos += len(b)
open(os.path.join(out, 'targets.bin'), 'wb').write(blob)
json.dump(index, open(os.path.join(out, 'targets.json'), 'w'))
print('köşe', len(kept), 'gövde', nBody, 'üçgen', len(tris) // 3, 'hedef', len(names), 'targets.bin', len(blob) // 1024, 'KB')

# ---- iskelet + deri ağırlıkları (CC0: rigs/default.mhskel, default_weights.mhw) ----
sk = json.load(open(os.path.join(src, 'rigs/default.mhskel')))
wt = json.load(open(os.path.join(src, 'rigs/default_weights.mhw')))['weights']
bones = sk['bones']
order, seen = [], set()
def visit(n):
    if n in seen: return
    if bones[n]['parent']: visit(bones[n]['parent'])
    seen.add(n); order.append(n)
for n in sorted(bones): visit(n)
bidx = {n: i for i, n in enumerate(order)}
def jv(name):
    vs = sk['joints'][name]
    assert all(v in kmap for v in vs), f'eklem köşesi saklanmadı: {name}'
    return [kmap[v] for v in vs]
# yalnızca eklem (kemik başı) konumu gerekir; kuyruk kullanılmaz
skel = {'bones': [{'name': n, 'parent': bidx[bones[n]['parent']] if bones[n]['parent'] else -1,
                   'head': jv(bones[n]['head'])} for n in order]}
json.dump(skel, open(os.path.join(out, 'skeleton.json'), 'w'), separators=(',', ':'))
infl = [[] for _ in range(nBody)]
for n, lst in wt.items():
    for v, w in lst:
        if v < nBody and w > 0: infl[v].append((w, bidx[n]))
sidx, swt = bytearray(nBody * 4), bytearray(nBody * 4)
for v, l in enumerate(infl):
    l.sort(reverse=True); l = l[:4]
    s = sum(w for w, _ in l) or 1.0
    q = [round(w / s * 255) for w, _ in l]
    if q: q[0] += 255 - sum(q)          # toplam tam 255
    for j, ((_, b), qq) in enumerate(zip(l, q)):
        sidx[v * 4 + j] = b; swt[v * 4 + j] = qq
open(os.path.join(out, 'skin.bin'), 'wb').write(bytes(sidx) + bytes(swt))
print('kemik', len(order), 'skin.bin', (len(sidx) + len(swt)) // 1024, 'KB; ağırlıksız köşe', sum(1 for l in infl if not l))
