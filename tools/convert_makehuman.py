#!/usr/bin/env python3
"""MakeHuman verisini (CC0) uygulama için kompakt ikili dosyalara çevirir.

Kullanım:
  git clone --depth 1 https://github.com/makehumancommunity/makehuman.git mh
  python3 tools/convert_makehuman.py mh/makehuman/data app/src/main/assets/www/data

Çıktı:
  body_mesh.bin   : gövde ağı (konum, UV, üçgenler) + başlık JSON
  targets.bin     : int16 nicemlenmiş köşe farkları
  targets.json    : hedef adı -> {offset, scale} (makro hedefler + face-<özellik>-neg/pos yüz hedefleri)
  mouth.bin       : diş (üst/alt), dil ve ağız boşluğu ağları (konum = gövde köşelerine bağlı uyum verisi)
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

# ---- ağız: diş + dil dosyaları (tools/mouth, CC0) ----
MOUTH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mouth')
def read_obj(path):
    v, vt, f = [], [], []
    for line in open(path):
        p = line.split()
        if not p: continue
        if p[0] == 'v': v.append(tuple(map(float, p[1:4])))
        elif p[0] == 'vt': vt.append(tuple(map(float, p[1:3])))
        elif p[0] == 'f': f.append([tuple((int(x.split('/')[i]) - 1) if len(x.split('/')) > i and x.split('/')[i] else -1 for i in (0, 1)) for x in p[1:]])
    return v, vt, f
def read_mhclo(path):
    scale, rows, mode = {}, [], False
    for line in open(path):
        if line.startswith('#') or not line.strip(): continue
        p = line.split()
        if p[0] == 'verts': mode = True; continue
        if p[0] == 'delete_verts': mode = False; continue     # giysinin ssildiği gövde köşeleri (kullanılmıyor); aralık satırı sayı içerir
        if not mode:
            if p[0] in ('x_scale', 'y_scale', 'z_scale'): scale[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif not p[0].lstrip('-').isdigit(): continue          # verts'ten sonra gelen anahtar satırları (material vb.)
        elif len(p) == 1: rows.append(([int(p[0])] * 3, [1.0, 0.0, 0.0], [0.0, 0.0, 0.0]))
        elif len(p) == 9: rows.append(([int(x) for x in p[:3]], [float(x) for x in p[3:6]], [float(x) for x in p[6:9]]))
        else: raise SystemExit('mhclo satırı anlaşılmadı: ' + line)
    return scale, rows
t_sc, t_rows = read_mhclo(os.path.join(MOUTH, 'teeth_base/teeth_base.mhclo'))
g_sc, g_rows = read_mhclo(os.path.join(MOUTH, 'tongue01/tongue01.mhclo'))
import glob as _glob
HAIR_IDS = set()
for _f in _glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hair/hair/*/*.mhclo')):
    HAIR_IDS |= {i for r in read_mhclo(_f)[1] for i in r[0]}
# giysiler (tools/clothes/<ad>/): her klasör bir .mhclo + .obj + *_diffuse.png
CLO_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clothes')
# Mesleki giysiler (elvs_*, punkduck_*) listenin sonuna: mevcut sıra ve varsayılan seçim değişmesin
CLOTH_DIRS = sorted(_glob.glob(os.path.join(CLO_DIR, '*')), key=lambda d: (os.path.basename(d).startswith(('elvs_', 'punkduck_', 'uniform_', 'adult_', 'acc_')), os.path.basename(d)))
CLOTH_IDS = set()
for _d in CLOTH_DIRS: CLOTH_IDS |= {i for r in read_mhclo(_glob.glob(os.path.join(_d, '*.mhclo'))[0])[1] for i in r[0]}
# kas gövdeleri (tools/bodies/<ad>/): .proxy (taban modele referans) + .obj (kendi UV'leri)
BODY_IDS = set()
for _d in sorted(_glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bodies', '*'))):
    BODY_IDS |= {i for r in read_mhclo(_glob.glob(os.path.join(_d, '*.proxy'))[0])[1] for i in r[0]}
mouth_ids = {i for r in t_rows + g_rows for i in r[0]} | HAIR_IDS | CLOTH_IDS | BODY_IDS | {i for a, b, _ in t_sc.values() for i in (a, b)}
extra = sorted(mouth_ids - set(body_set) - set(joint_set))

kept = body_set + joint_set + extra    # saklanan köşeler (gövde + eklem yardımcıları + diş/dil yardımcıları)
kmap = {v: i for i, v in enumerate(kept)}
nBody = len(body_set)
assert body_set == list(range(nBody)), 'gövde köşeleri 0..N-1 değil'

# Dudaklar arasındaki kapalı temas levhası (y~6.61, ön tarafta) çıkarılır; çene açılınca ağız gerçekten açılır.
def _plate(f):
    pts = [V[v] for v, _ in f]
    c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
    n = [0.0, 0.0, 0.0]
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1])
    ln = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) ** 0.5 or 1
    return abs(c[0]) < 0.27 and 6.598 < c[1] < 6.625 and c[2] > 1.37 and abs(n[1]) / ln > 0.5
plate = [f for f in body_faces if _plate(f)]
body_faces = [f for f in body_faces if not _plate(f)]
print('dudak levhası yüzü:', len(plate))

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
def padj(b): return b + b' ' * ((-len(b)) % 4)      # JSON başlığı: boşlukla doldurulur (JSON.parse sondaki NUL'u kabul etmez)
sections = OrderedDict()
sections['basePos'] = pad4(array.array('f', [c for v in kept for c in V[v]]).tobytes())
sections['expPos'] = pad4(array.array('H', [kmap[v] for v, _ in exp]).tobytes())
sections['expUV'] = pad4(array.array('f', [c for _, vt in exp for c in VT[vt]]).tobytes())
sections['tris'] = pad4(array.array('H', tris).tobytes())
hdr = {'nKept': len(kept), 'nBody': nBody, 'nExp': len(exp), 'nTri': len(tris) // 3, 'offsets': {}}
off = 0
for k, b in sections.items():
    hdr['offsets'][k] = off; off += len(b)
hb = padj(json.dumps(hdr).encode())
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

# ---- ağız: mouth.bin (diş + dil + ağız boşluğu) ----
# Her köşe: 3 referans gövde köşesi (saklanan sıra no), 3 ağırlık, 3 ofset -> konum = Σ w·V[ref] + ofset·S
# (S: MakeHuman proxy.py ile aynı: eksen başına |V[a]-V[b]| / payda). Çene ağırlığı: 0 = kafa kemiği, 255 = çene kemiği.
from PIL import Image
LOWER = set(range(14992, 15060))               # helper-lower-teeth köşeleri
def sample(img, uv):
    w, h = img.size
    x = min(w - 1, max(0, int(uv[0] * w))); y = min(h - 1, max(0, int((1 - uv[1]) * h)))
    return img.getpixel((x, y))[:3]
def part_colors(objpath, imgpath):
    v, vt, f = read_obj(objpath); img = Image.open(imgpath).convert('RGBA')
    col, tris = [None] * len(v), []
    for face in f:
        for a, b in face:
            if col[a] is None and b >= 0: col[a] = sample(img, vt[b])
        for i in range(1, len(face) - 1): tris += [face[0][0], face[i][0], face[i + 1][0]]
    return len(v), [c or (255, 255, 255) for c in col], tris
nT, tcol, ttri = part_colors(os.path.join(MOUTH, 'teeth_base/teeth_base.obj'), os.path.join(MOUTH, 'teeth_base/teeth.png'))
nG, gcol, gtri = part_colors(os.path.join(MOUTH, 'tongue01/tongue01.obj'), os.path.join(MOUTH, 'tongue01/tongue01_diffuse.png'))
assert nT == len(t_rows) and nG == len(g_rows), (nT, len(t_rows), nG, len(g_rows))
S0 = [abs(V[t_sc[a][0]][k] - V[t_sc[a][1]][k]) / t_sc[a][2] for k, a in enumerate('xyz')]

# ağız boşluğu: dişlerin arkasında, koyu kırmızı, içe bakan yarı saydam olmayan kabuk (yalnızca ağız açılınca görünür)
import math
CC, CR, CRING, CSEG = (0.0, 6.62, 0.93), (0.36, 0.32, 0.62), 8, 14
cpos, ctri = [], []
for r in range(CRING + 1):
    th = math.pi * r / CRING
    for j in range(CSEG):
        ph = 2 * math.pi * j / CSEG
        cpos.append((CC[0] + CR[0] * math.sin(th) * math.cos(ph), CC[1] + CR[1] * math.cos(th), CC[2] + CR[2] * math.sin(th) * math.sin(ph)))
for r in range(CRING):
    for j in range(CSEG):
        a, b, c, d = r * CSEG + j, r * CSEG + (j + 1) % CSEG, (r + 1) * CSEG + j, (r + 1) * CSEG + (j + 1) % CSEG
        for tri in ((a, c, b), (b, c, d)):
            p0, p1, p2 = (cpos[i] for i in tri)
            u = [p1[i] - p0[i] for i in range(3)]; w = [p2[i] - p0[i] for i in range(3)]
            n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
            cen = [(p0[i] + p1[i] + p2[i]) / 3 for i in range(3)]
            if sum(n[i] * (CC[i] - cen[i]) for i in range(3)) < 0: tri = (tri[0], tri[2], tri[1])
            ctri += list(tri)
nC = len(cpos)

crow = [([15069] * 3, [1.0, 0.0, 0.0], [(p[k] - V[15069][k]) / S0[k] for k in range(3)]) for p in cpos]
cjaw = [round(255 * min(1, max(0, (6.66 - p[1]) / 0.2))) for p in cpos]

refs, wts, offs, cols, jaws = [], [], [], [], []
def add_part(rows, col, jawfn):
    for i, ((ids, w, o), c) in enumerate(zip(rows, col)):
        refs.extend(kmap[x] for x in ids); wts.extend(w); offs.extend(o); cols.extend(c); jaws.append(jawfn(i, ids))
add_part(t_rows, tcol, lambda i, ids: 255 if ids[0] in LOWER else 0)
add_part(g_rows, gcol, lambda i, ids: 255)
cc = (74, 21, 25)
add_part(crow, [cc] * nC, lambda i, ids: cjaw[i])
tris = list(ttri) + [nT + x for x in gtri] + [nT + nG + x for x in ctri]
sec = OrderedDict()
sec['refs'] = pad4(array.array('H', refs).tobytes())
sec['wts'] = pad4(array.array('f', wts).tobytes())
sec['offs'] = pad4(array.array('f', offs).tobytes())
sec['cols'] = pad4(bytes(cols))
sec['jaws'] = pad4(bytes(jaws))
sec['tris'] = pad4(array.array('H', tris).tobytes())
mh = {'nT': nT, 'nG': nG, 'nC': nC, 'nTri': len(tris) // 3, 'nTeethTri': len(ttri) // 3, 'nTongueTri': len(gtri) // 3,
      'scale': [[kmap[t_sc[a][0]], kmap[t_sc[a][1]], t_sc[a][2]] for a in 'xyz'], 'offsets': {}}
off = 0
for k, b in sec.items(): mh['offsets'][k] = off; off += len(b)
hb = padj(json.dumps(mh).encode())
with open(os.path.join(out, 'mouth.bin'), 'wb') as fo:
    fo.write(struct.pack('<I', len(hb))); fo.write(hb)
    for b in sec.values(): fo.write(b)
print('ağız: diş', nT, 'dil', nG, 'boşluk', nC, 'üçgen', len(tris) // 3, 'mouth.bin', off // 1024, 'KB')

# ---- kaş + kirpik: hair.bin ----
# Kartlar alfa dokulu; doku kullanmamak için her kart yüzü ızgaraya bölünür, alfa'nın dolu olduğu hücreler tutulur.
# Her köşe gövde yüzeyine (en yakın üçgen) 3 referans + ağırlık + ofset olarak yazılır (mouth.bin ile aynı biçim).
import numpy as np
class cKDTree:
    # scipy yerine numpy ile en yakın nokta araması (yavaş ama bağımlılıksız)
    def __init__(self, X): self.X = np.asarray(X, dtype=float)
    def query(self, p, k=1):
        d = np.linalg.norm(self.X - np.asarray(p, dtype=float), axis=1)
        idx = np.argsort(d)[:k]
        return d[idx], idx
HAIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hair')
Vn = np.array(V[:nBody]); BT = []
for f in body_faces + plate:
    ids = [v for v, _ in f]
    for i in range(1, len(ids) - 1): BT.append((ids[0], ids[i], ids[i + 1]))
BT = np.array(BT); vtri = [[] for _ in range(nBody)]
for k, t in enumerate(BT):
    for v in t: vtri[v].append(k)
tree = cKDTree(Vn)
def closest_bary(p, a, b, c):
    ab, ac, ap = b - a, c - a, p - a
    n = np.cross(ab, ac); nn = n @ n
    if nn < 1e-14: return None
    # düzleme izdüşüm + barisentrik; üçgen dışındaysa içeri sıkıştır
    q = p - (ap @ n) / nn * n
    w1 = (np.cross(b - q, c - q) @ n) / nn; w2 = (np.cross(c - q, a - q) @ n) / nn; w3 = 1 - w1 - w2
    w = np.clip([w1, w2, w3], 0, None); w /= w.sum()
    pr = w[0] * a + w[1] * b + w[2] * c
    return w, pr, np.linalg.norm(p - pr)
def project(p):
    _, nn_ = tree.query(p, k=6); cand = {t for v in nn_ for t in vtri[v]}; best = None
    for t in cand:
        a, b, c = Vn[BT[t][0]], Vn[BT[t][1]], Vn[BT[t][2]]
        r = closest_bary(p, a, b, c)
        if r and (best is None or r[2] < best[0]): best = (r[2], BT[t], r[0], r[1])
    return best[1], best[2], best[3]
SB = [abs(V[t_sc[a][0]][k] - V[t_sc[a][1]][k]) / t_sc[a][2] for k, a in enumerate('xyz')]   # ofset ölçeği (view.js ile aynı formül)
variants, hrefs, hwts, hoffs, htris, hcols = [], [], [], [], [], []
def build(kind, name, folder, N):
    ov, ovt, of = read_obj(os.path.join(folder, name + '.obj'))
    sc, rows = read_mhclo(os.path.join(folder, name + '.mhclo'))
    img = Image.open(os.path.join(folder, name + '.png')).convert('RGBA'); W, H = img.size
    alpha = np.array(img)[..., 3]
    Sx = [abs(V[sc[a][0]][k] - V[sc[a][1]][k]) / sc[a][2] for k, a in enumerate('xyz')] if sc else [1, 1, 1]
    P = np.array([sum(w[j] * np.array(V[ids[j]]) for j in range(3)) + np.array(o) * Sx for ids, w, o in rows])
    UV = np.array(ovt)
    def a_at(u, v): return alpha[min(H - 1, max(0, int((1 - v) * H))), min(W - 1, max(0, int(u * W)))]
    key, pts, tris_ = {}, [], []
    def vid(fi, i, j):
        k = (fi, i, j)
        if k not in key: key[k] = len(pts); pts.append(None)
        return key[k]
    for fi, face in enumerate(of):
        c4 = [face[0], face[1], face[2], face[3] if len(face) > 3 else face[2]]
        pp = [P[c[0]] for c in c4]; uu = [UV[c[1]] for c in c4]
        def bil(a, b, c, d, s, t): return (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t
        for i in range(N):
            for j in range(N):
                uc = bil(uu[0], uu[1], uu[2], uu[3], (i + .5) / N, (j + .5) / N)
                if a_at(*uc) < 128: continue
                q = [vid(fi, i, j), vid(fi, i + 1, j), vid(fi, i + 1, j + 1), vid(fi, i, j + 1)]
                for (ii, jj), k in zip(((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)), q):
                    pts[k] = bil(pp[0], pp[1], pp[2], pp[3], ii / N, jj / N)
                tris_ += [q[0], q[1], q[2], q[0], q[2], q[3], q[2], q[1], q[0], q[3], q[2], q[0]]   # çift yüzlü
    base = len(hrefs) // 3
    for p in pts:
        ids, w, pr = project(np.array(p))
        hrefs.extend(int(kmap[i]) for i in ids); hwts.extend(float(x) for x in w); hoffs.extend(float(x) for x in (np.array(p) - pr) / SB)
    hcols.extend([128] * len(pts)); htris.extend(tris_)
    variants.append({'kind': kind, 'name': name, 'nV': len(pts), 'nTri': len(tris_) // 3, 'vOff': base, 'tOff': len(htris) // 3 - len(tris_) // 3})
    print(name, 'köşe', len(pts), 'üçgen', len(tris_) // 3)

def build_hair(name, folder):
    ov, ovt, of = read_obj(os.path.join(folder, name + '.obj'))
    sc, rows = read_mhclo(os.path.join(folder, name + '.mhclo'))
    img = Image.open(glob.glob(os.path.join(folder, '*diffuse.png'))[0]).convert('RGBA'); W, H = img.size
    px = np.array(img)
    UV = np.array(ovt)
    Sx = np.array([abs(V[sc[a][0]][k] - V[sc[a][1]][k]) / sc[a][2] for k, a in enumerate('xyz')])
    def at(u, v): return px[min(H - 1, max(0, int((1 - v) * H))), min(W - 1, max(0, int(u * W)))]
    keep, tris_ = {}, []
    for face in of:
        uu = [UV[c[1]] for c in face]; cen = sum(uu) / len(uu)
        smp = [cen] + [(u + cen) / 2 for u in uu]
        if sum(1 for q in smp if at(*q)[3] >= 128) < 2: continue
        ids = [c[0] for c in face]
        for i in ids: keep.setdefault(i, len(keep))
        for i in range(1, len(ids) - 1):
            a, b, c = keep[ids[0]], keep[ids[i]], keep[ids[i + 1]]
            tris_ += [a, b, c, c, b, a]                      # çift yüzlü
    order = sorted(keep, key=keep.get); col = {}
    for face in of:
        for c in face:
            if c[0] in keep and c[0] not in col: col[c[0]] = at(*UV[c[1]])[:3].astype(float)
    lum = np.array([col[i].mean() for i in order]); lum = lum / (lum.mean() or 1)
    base = len(hrefs) // 3
    for i in order:
        ids, w, o = rows[i]
        hrefs.extend(int(kmap[x]) for x in ids); hwts.extend(w); hoffs.extend(float(x) for x in np.array(o) * Sx / SB)
    hcols.extend(int(min(255, max(0, round(l * 128)))) for l in lum)
    t0 = len(htris) // 3; htris.extend(tris_)
    variants.append({'kind': 'hair', 'name': name, 'nV': len(order), 'nTri': len(tris_) // 3, 'vOff': base, 'tOff': t0})
    print(name, 'köşe', len(order), 'üçgen', len(tris_) // 3)
import glob
for d in sorted(glob.glob(os.path.join(HAIR, 'hair/*'))): build_hair(os.path.basename(d), d)
for d in sorted(glob.glob(os.path.join(HAIR, 'eyebrows/*'))): build('brow', os.path.basename(d), d, 3)
for d in sorted(glob.glob(os.path.join(HAIR, 'eyelashes/*'))): build('lash', os.path.basename(d), d, 2)
sec = OrderedDict()
sec['refs'] = pad4(array.array('H', hrefs).tobytes()); sec['wts'] = pad4(array.array('f', hwts).tobytes())
sec['offs'] = pad4(array.array('f', hoffs).tobytes()); sec['cols'] = pad4(bytes(hcols)); sec['tris'] = pad4(array.array('I', htris).tobytes())
hh = {'variants': variants, 'scale': [[kmap[t_sc[a][0]], kmap[t_sc[a][1]], t_sc[a][2]] for a in 'xyz'], 'offsets': {}}
off = 0
for k, b in sec.items(): hh['offsets'][k] = off; off += len(b)
hb = padj(json.dumps(hh).encode())
with open(os.path.join(out, 'hair.bin'), 'wb') as fo:
    fo.write(struct.pack('<I', len(hb))); fo.write(hb)
    for b in sec.values(): fo.write(b)
print('hair.bin', off // 1024, 'KB')

# ---- giysiler -> clothes.bin (saç ile aynı düzen; renkler doku RGB'si, 3 bayt/köşe) ----
def read_delete(path):
    out, mode = set(), False
    for line in open(path):
        if line.startswith('#') or not line.strip(): continue
        p = line.split()
        if p[0] == 'delete_verts': mode = True; continue
        if p[0] == 'verts': mode = False; continue
        if not mode or not p[0].lstrip('-').isdigit(): continue
        if len(p) == 2 and p[1].lstrip('-').isdigit(): out.update(range(int(p[0]), int(p[1]) + 1))
        elif len(p) == 1: out.add(int(p[0]))
    return sorted(v for v in out if v < nBody)
FEMALE_ONLY = ('toigo_halter_dress', 'toigo_shift_dress', 'toigo_dress_with_tiered', 'toigo_bodice_dress', 'toigo_keyhole', 'toigo_camisole', 'toigo_strapless', 'toigo_cut_out', 'aethelraed_flapper')
# aksesuarlar (tools/make_acc.py): ad -> (tür, cinsiyet, yaş grupları, Türkçe ad). Yaş: b bebek 0-3, c çocuk 4-12, a yetişkin 13+
ACC_META = {
    'acc_sword': ('acc_weapon', 'unisex', 'a', 'Kılıç'),
    'acc_shield': ('acc_weapon', 'unisex', 'a', 'Kalkan'),
    'acc_bow': ('acc_weapon', 'unisex', 'a', 'Yay'),
    'acc_axe': ('acc_weapon', 'unisex', 'a', 'Balta'),
    'acc_staff': ('acc_weapon', 'unisex', 'a', 'Asa'),
    'acc_stethoscope': ('acc_neck', 'unisex', 'a', 'Stetoskop'),
    'acc_medbag': ('acc_held', 'unisex', 'a', 'Tıbbi çanta'),
    'acc_schoolbag': ('acc_other', 'unisex', 'c', 'Okul çantası'),
    'acc_pacifier': ('acc_other', 'unisex', 'b', 'Emzik'),
    'acc_bib': ('acc_neck', 'unisex', 'b', 'Önlük'),
    'acc_teddy': ('acc_held', 'unisex', 'bc', 'Oyuncak ayı'),
    'acc_mask': ('acc_face', 'unisex', 'ca', 'Maske'),
    'acc_headphones': ('acc_ear', 'unisex', 'ca', 'Kulaklık'),
    'acc_scarf': ('acc_neck', 'unisex', 'ca', 'Eşarp'),
    'acc_bracelet': ('acc_hand', 'female', 'ca', 'Bilezik'),
    'acc_book': ('acc_held', 'unisex', 'ca', 'Kitap'),
    'acc_cup': ('acc_held', 'unisex', 'ca', 'Bardak'),
    'acc_sunglasses': ('acc_face', 'unisex', 'ca', 'Güneş gözlüğü'),
    'acc_glasses': ('acc_face', 'unisex', 'ca', 'Numaralı gözlük'),
    'acc_earring': ('acc_ear', 'female', 'a', 'Küpe'),
    'acc_necklace': ('acc_neck', 'female', 'a', 'Kolye'),
    'acc_watch': ('acc_hand', 'unisex', 'a', 'Saat'),
    'acc_phone': ('acc_held', 'unisex', 'ca', 'Telefon'),
    'acc_tablet': ('acc_held', 'unisex', 'ca', 'Tablet'),
    'acc_backpack': ('acc_other', 'unisex', 'ca', 'Sırt çantası'),
    'acc_diving': ('acc_face', 'unisex', 'ca', 'Dalış gözlüğü'),
    'acc_vr': ('acc_face', 'unisex', 'a', 'VR gözlüğü'),
    'acc_hoop': ('acc_ear', 'female', 'a', 'Halka küpe'),
    'acc_tie': ('acc_neck', 'male', 'a', 'Kravat'),
    'acc_bowtie': ('acc_neck', 'male', 'ca', 'Papyon'),
    'acc_ring': ('acc_hand', 'unisex', 'a', 'Yüzük'),
    'acc_gloves': ('acc_hand', 'unisex', 'ca', 'Eldiven'),
    'acc_laptop': ('acc_held', 'unisex', 'a', 'Laptop'),
    'acc_umbrella': ('acc_held', 'unisex', 'ca', 'Şemsiye'),
    'acc_bottle': ('acc_held', 'unisex', 'b', 'Biberon'),
    'acc_handbag': ('acc_other', 'female', 'a', 'Çanta'),
    'acc_belt': ('acc_other', 'unisex', 'a', 'Kemer'),
}
def acc_extra(name):
    if not name.startswith('acc_'): return {}
    m = ACC_META.get(name)
    if not m: raise SystemExit('ACC_META içinde yok: ' + name)
    return {'label': m[3], 'ages': m[2]}
ADULT_MALE = ('adult_trunks', 'adult_boardshorts', 'adult_swim_shirt', 'adult_rashsuit')
def cloth_meta(name):
    if name.startswith('acc_'):
        if name not in ACC_META: raise SystemExit('ACC_META içinde yok: ' + name)
        return ACC_META[name][0], ACC_META[name][1]
    if name.startswith('adult_'): return 'suit', 'male' if name in ADULT_MALE else 'female'   # tools/make_swimwear.py (yalnızca 18+)
    if name.startswith('uniform_hat'): return 'hat', 'unisex'
    if name.startswith('uniform_'): return 'suit', 'unisex'   # tools/make_uniforms.py ile üretilen mesleki üniformalar
    if 'shoes' in name: kind = 'shoes'
    elif 'fedora' in name: kind = 'hat'
    elif any(w in name for w in ('pants', 'shorts', 'jeans')): kind = 'pants'
    elif any(w in name for w in ('suit', 'dress', 'skirt', 'kimono', 'tunic', 'jacket', 'coverall')): kind = 'suit'
    else: kind = None
    if name.startswith('male_') or name.endswith('_male') or name.endswith('_male1') or 'male_coverall' in name: gender = 'male'
    elif name.startswith('female_') or name.endswith('_female') or name.endswith('_female1') or name.startswith(FEMALE_ONLY) or name == 'punkduck_tennis_dress': gender = 'female'
    else: gender = 'unisex'
    return kind, gender
def _obj(folder, name):
    import glob as _g, os as _o
    p = _o.path.join(folder, name + '.obj')
    return p if _o.path.exists(p) else sorted(_g.glob(_o.path.join(folder, '*.obj')))[0]
def _tex(folder):
    import glob as _g, os as _o
    c = _g.glob(_o.path.join(folder, '*diffuse.png'))  # tam eslesme once
    if not c: c = _g.glob(_o.path.join(folder, '*diffuse*.png'))
    if not c:
        c = [f for f in _g.glob(_o.path.join(folder, '*.png')) if not any(s in _o.path.basename(f).lower() for s in ('norm', 'spec', 'nrm'))]
    return sorted(c)[0]
def build_cloth(name, folder):
    ov, ovt, of = read_obj(_obj(folder, name))
    sc, rows = read_mhclo(os.path.join(folder, name + '.mhclo'))
    img = Image.open(_tex(folder)).convert('RGBA'); W, H = img.size
    px = np.array(img)
    UV = np.array(ovt)
    Sx = np.array([abs(V[sc[a][0]][k] - V[sc[a][1]][k]) / sc[a][2] for k, a in enumerate('xyz')])
    def at(u, v): return px[min(H - 1, max(0, int((1 - v) * H))), min(W - 1, max(0, int(u * W)))]
    keep, tris_ = {}, []
    for face in of:
        uu = [UV[c[1]] for c in face]; cen = sum(uu) / len(uu)
        smp = [cen] + [(u + cen) / 2 for u in uu]
        # giysi: alfa ile yuz eleme yok (delik olusumunu onler)
        ids = [c[0] for c in face]
        for i in ids: keep.setdefault(i, len(keep))
        for i in range(1, len(ids) - 1):
            a, b, c = keep[ids[0]], keep[ids[i]], keep[ids[i + 1]]
            tris_ += [a, b, c, c, b, a]
    order = sorted(keep, key=keep.get); col = {}
    for face in of:
        for c in face:
            if c[0] in keep and c[0] not in col: col[c[0]] = [int(x) for x in at(*UV[c[1]])[:3]]
    base = len(crefs) // 3
    for i in order:
        ids, w, o = rows[i]
        crefs.extend(int(kmap[x]) for x in ids); cwts.extend(w); coffs.extend(float(x) for x in np.array(o) * Sx / SB)
        ccols.extend(col.get(i, [128, 128, 128]))
        acc = {}                                  # köşe ağırlığı = 3 referansın (taban köşe) ağırlıklarının karışımı
        for j in range(3):
            for wv, bn in full_infl[ids[j]]: acc[bn] = acc.get(bn, 0.0) + w[j] * wv
        top = sorted(((bn, max(0.0, x)) for bn, x in acc.items()), key=lambda kv: -kv[1])[:4]
        tot = sum(x for _, x in top) or 1.0
        q = [min(255, max(0, round(x / tot * 255))) for _, x in top]
        if q: q[0] += 255 - sum(q)
        for j in range(4):
            cskI.append(top[j][0] if j < len(top) else 0); cskW.append(q[j] if j < len(top) else 0)
    t0 = len(ctris) // 3; ctris.extend(tris_)
    _dels = read_delete(os.path.join(folder, name + '.mhclo'))
    kind, gender = cloth_meta(name)
    cvariants.append({'del': _dels, 'kind': kind, 'gender': gender, 'adult': name.startswith('adult_'), **acc_extra(name), 'name': name, 'nV': len(order), 'nTri': len(tris_) // 3, 'vOff': base, 'tOff': t0})
    print('giysi', name, kind, gender, 'köşe', len(order), 'üçgen', len(tris_) // 3)

cvariants, crefs, cwts, coffs, ctris, ccols = [], [], [], [], [], []
cskI, cskW = [], []
full_infl = [[] for _ in range(len(V))]   # tüm taban köşeleri için kemik ağırlıkları (gövde dışı yardımcılar dahil)
for n, lst in wt.items():
    for v, w in lst:
        if w > 0: full_infl[v].append((w, bidx[n]))
for d in CLOTH_DIRS: build_cloth(os.path.basename(d), d)
csec = OrderedDict()
csec['refs'] = pad4(array.array('H', crefs).tobytes()); csec['wts'] = pad4(array.array('f', cwts).tobytes())
csec['offs'] = pad4(array.array('f', coffs).tobytes()); csec['cols'] = pad4(bytes(ccols)); csec['tris'] = pad4(array.array('I', ctris).tobytes())
csec['skidx'] = pad4(bytes(cskI)); csec['skwt'] = pad4(bytes(cskW))
ch = {'variants': cvariants, 'scale': [[kmap[t_sc[a][0]], kmap[t_sc[a][1]], t_sc[a][2]] for a in 'xyz'], 'offsets': {}}
off = 0
for k, b in csec.items(): ch['offsets'][k] = off; off += len(b)
cb = padj(json.dumps(ch).encode())
with open(os.path.join(out, 'clothes.bin'), 'wb') as fo:
    fo.write(struct.pack('<I', len(cb))); fo.write(cb)
    for b in csec.values(): fo.write(b)
print('clothes.bin', off // 1024, 'KB')

# ---- kas gövdeleri -> bodies.bin (köşe = proxy'nin (köşe, uv) çifti; referans/ağırlık/ofset/uv/cilt ağırlığı) ----
def build_body(name, folder):
    ov, ovt, of = read_obj(os.path.join(folder, name + '.obj'))
    sc, rows = read_mhclo(os.path.join(folder, name + '.proxy'))
    assert len(rows) == len(ov), 'proxy satır sayısı obj ile uyuşmuyor: ' + name
    Sx = np.array([abs(V[sc[a][0]][k] - V[sc[a][1]][k]) / sc[a][2] for k, a in enumerate('xyz')])
    key2, ex, tris_ = {}, [], []
    for face in of:
        ids = []
        for c in face:
            k = (c[0], c[1])
            if k not in key2: key2[k] = len(ex); ex.append(k)
            ids.append(key2[k])
        for i in range(1, len(ids) - 1): tris_ += [ids[0], ids[i], ids[i + 1]]
    base = len(brefs) // 3
    for v, vt in ex:
        ids, w, o = rows[v]
        brefs.extend(int(kmap[x]) for x in ids); bwts.extend(w); boffs.extend(float(x) for x in np.array(o) * Sx / SB)
        u, t = ovt[vt] if vt >= 0 else (0.0, 0.0)
        buv.extend([float(u), float(t)])
        acc = {}
        for j in range(3):
            for wv, bn in full_infl[ids[j]]: acc[bn] = acc.get(bn, 0.0) + w[j] * wv
        top = sorted(((bn, max(0.0, x)) for bn, x in acc.items()), key=lambda kv: -kv[1])[:4]
        tot = sum(x for _, x in top) or 1.0
        q = [min(255, max(0, round(x / tot * 255))) for _, x in top]
        if q: q[0] += 255 - sum(q)
        for j in range(4):
            bskI.append(top[j][0] if j < len(top) else 0); bskW.append(q[j] if j < len(top) else 0)
    t0 = len(btris) // 3; btris.extend(tris_)
    bvariants.append({'name': name, 'gender': 'male' if name.startswith('male_') else 'female', 'nV': len(ex), 'nTri': len(tris_) // 3, 'vOff': base, 'tOff': t0})
    print('gövde', name, 'köşe', len(ex), 'üçgen', len(tris_) // 3)

bvariants, brefs, bwts, boffs, buv, btris, bskI, bskW = [], [], [], [], [], [], [], []
for d in sorted(_glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bodies', '*'))):
    build_body(os.path.basename(d), d)
bsec = OrderedDict()
bsec['refs'] = pad4(array.array('H', brefs).tobytes()); bsec['wts'] = pad4(array.array('f', bwts).tobytes())
bsec['offs'] = pad4(array.array('f', boffs).tobytes()); bsec['uv'] = pad4(array.array('f', buv).tobytes())
bsec['skidx'] = pad4(bytes(bskI)); bsec['skwt'] = pad4(bytes(bskW)); bsec['tris'] = pad4(array.array('I', btris).tobytes())
bh = {'variants': bvariants, 'scale': [[kmap[t_sc[a][0]], kmap[t_sc[a][1]], t_sc[a][2]] for a in 'xyz'], 'offsets': {}}
off = 0
for k, b in bsec.items(): bh['offsets'][k] = off; off += len(b)
bb = padj(json.dumps(bh).encode())
with open(os.path.join(out, 'bodies.bin'), 'wb') as fo:
    fo.write(struct.pack('<I', len(bb))); fo.write(bb)
    for b in bsec.values(): fo.write(b)
print('bodies.bin', off // 1024, 'KB')
