#!/usr/bin/env python3
"""Aksesuarları (gözlük, küpe, kolye, saat, sırt çantası, telefon, tablet) MakeHuman gövde ağından üretir.

Her parça basit geometriden (kutu, elipsoid, boru, kayış) kurulur ve gövde köşelerine ofsetle bağlanır:
  - sert parçalar (gözlük camı, küpe, çanta, telefon): tek bir gövde köşesine bağlı, şekil bozulmadan kemikle hareket eder
  - esnek parçalar (zincir, kayış, saat kordonu): her köşe en yakın gövde köşesine bağlı, vücut ayarlarıyla şekil alır
Konumlar gövde ağından hesaplanır (kafa üstü/çene, göz hizası, kulak, boyun, bilek, el). Ayar sabitleri
dosyanın başındaki TUNE tablosundadır; cihazda oturmayan bir parça için yalnızca oradaki sayı değiştirilir.

Kullanım:  python3 tools/make_acc.py mh/makehuman/data [önizleme_klasörü]
Çıktı:     tools/clothes/acc_*/   (sonra convert_makehuman.py çalıştırılır)
Parçanın türü, cinsiyeti, yaş grubu ve Türkçe adı convert_makehuman.py içindeki ACC_META tablosundadır.
"""
import sys, os, json
import numpy as np
from PIL import Image

src = sys.argv[1]
PREV = sys.argv[2] if len(sys.argv) > 2 else None
HERE = os.path.dirname(os.path.abspath(__file__))

# ---- ayar tablosu (birim: gövde ağı birimi, ~10 cm) ----
TUNE = {
    'eye_line': 0.52,        # göz hizası: çeneden tepeye oranı
    'eye_half': 0.19,        # gözler arası yarı mesafe / kafa genişliği
    'lens_front': 0.14,      # cam, yüz yüzeyinin ne kadar önünde
    'chain_drop': 1.6,       # kolye önde ne kadar sarkar
    'chain_gap': 0.06,       # zincir ile gövde arası boşluk
    'watch_shift': 0.25,     # saat bileğin biraz dirsek yönünde
    'phone_down': 0.30,      # telefon elin ne kadar altında (merkez)
    'tablet_down': 1.0,      # tablet elin ne kadar altında (merkez)
    'bag_gap': 0.06,         # çanta ile sırt arası boşluk
}

V, faces, g = [], [], None
for l in open(os.path.join(src, '3dobjs/base.obj')):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append(tuple(map(float, p[1:4])))
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f' and g == 'body': faces.append([int(x.split('/')[0]) - 1 for x in p[1:]])
nB = max(v for f in faces for v in f) + 1
P = np.array(V[:nB])
wt = json.load(open(os.path.join(src, 'rigs/default_weights.mhw')))['weights']
best = [(0.0, '')] * nB
for n, lst in wt.items():
    for v, w in lst:
        if v < nB and w > best[v][0]: best[v] = (w, n)
bone = [b[1].split('.')[0] for b in best]
X, Y, Z = P[:, 0], P[:, 1], P[:, 2]
AX = np.abs(X)
has = lambda *pre: np.array([b.startswith(pre) for b in bone])
isarm = has('clavicle', 'shoulder', 'upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')
ishead = has('head', 'jaw', 'oris', 'orb', 'oculi', 'ris', 'nose', 'ear', 'tongue', 'teeth', 'eye', 'levator')
isneck = has('neck')
istorso = has('spine01', 'spine02', 'spine03', 'spine04', 'spine05', 'breast', 'pelvis')
ishand = has('finger', 'metacarpal')
iswrist = has('wrist')
isfore = has('lowerarm', 'wrist')
TR = np.where(isneck | istorso)[0]
for nm, m in (('kafa', ishead), ('boyun', isneck), ('gövde', istorso), ('el', ishand), ('bilek/ön kol', isfore)):
    if not m.any(): sys.exit('Gövdede %s köşeleri bulunamadı (kemik adları beklenenden farklı)' % nm)

def mx(a, default):
    a = np.asarray(a)
    return float(a.max()) if a.size else default
def mn(a, default):
    a = np.asarray(a)
    return float(a.min()) if a.size else default

def nearest(p, mask=None):
    idx = np.arange(nB) if mask is None else np.where(mask)[0]
    return int(idx[np.argmin(np.linalg.norm(P[idx] - p, axis=1))])

# ---- yazıcı (make_swimwear.py ile aynı biçim) ----
def write_cloth(name, items, tris, palette):
    folder = os.path.join(HERE, 'clothes', name); os.makedirs(folder, exist_ok=True)
    pal = list(palette.values()); pidx = {k: i for i, k in enumerate(palette)}
    img = Image.new('RGB', (8, 8), (128, 128, 128))
    for i, c in enumerate(pal): img.putpixel((i % 8, i // 8), tuple(c))
    img.save(os.path.join(folder, 'palette.png'))
    objv, rows, vts = [], [], []
    for ref, off, cn in items:
        off = np.asarray(off, dtype=float)
        objv.append(P[ref] + off)
        rows.append('%d %d %d 1.000000 0.000000 0.000000 %.6f %.6f %.6f' % (ref, ref, ref, off[0], off[1], off[2]))
        k = pidx[cn]; vts.append(((k % 8 + 0.5) / 8, 1 - (k // 8 + 0.5) / 8))
    with open(os.path.join(folder, name + '.obj'), 'w') as fo:
        fo.write('# ' + name + ' (make_acc.py)\n')
        for p in objv: fo.write('v %.5f %.5f %.5f\n' % tuple(p))
        for t in vts: fo.write('vt %.4f %.4f\n' % t)
        for f in tris: fo.write('f ' + ' '.join('%d/%d' % (i + 1, i + 1) for i in f) + '\n')
    sc = [l for l in open(os.path.join(HERE, 'mouth/teeth_base/teeth_base.mhclo')) if l.split()[:1] in (['x_scale'], ['y_scale'], ['z_scale'])]
    with open(os.path.join(folder, name + '.mhclo'), 'w') as fo:
        fo.write('# Üretilmiş aksesuar (tools/make_acc.py), CC0\nname %s\nobj_file %s.obj\nmaterial %s.mhmat\nz_depth 52\n' % (name, name, name))
        fo.writelines(sc)
        fo.write('verts 0\n' + '\n'.join(rows) + '\n')
    open(os.path.join(folder, name + '.mhmat'), 'w').write('name %s\ndiffuseTexture palette.png\n' % name)
    print(name, len(items), 'köşe', len(tris), 'yüz')
    return np.array(objv), np.array([pal[pidx[c]] for _, _, c in items]), tris

class Mesh:
    """Parçalar dünya koordinatında eklenir; her parça sert (tek köşeye bağlı) ya da esnek (köşe başına bağlı) olur."""
    def __init__(self): self.items, self.tris = [], []
    def add(self, prim, color, mode='rigid', mask=None, anchor=None):
        pos, fcs, cen = prim
        pos = np.asarray(pos, float)
        base = len(self.items)
        if mode == 'rigid':
            ref = nearest(pos.mean(0) if anchor is None else anchor, mask)
            for p in pos: self.items.append((ref, p - P[ref], color))
        else:
            for p in pos:
                ref = nearest(p, mask); self.items.append((ref, p - P[ref], color))
        for fi, f in enumerate(fcs):          # üçgenler dışa bakacak şekilde (parçanın kendi merkezine göre)
            q = pos[f]; nn = np.cross(q[1] - q[0], q[2] - q[0]); c = q.mean(0)
            ctr = cen[fi] if cen is not None else pos.mean(0)
            f = list(f)
            self.tris.append([base + i for i in (f if nn @ (c - ctr) >= 0 else f[::-1])])

def emit(name, m, palette): return write_cloth(name, m.items, m.tris, palette)

# ---- temel şekiller: (köşeler, yüzler, yüz merkezleri veya None) ----
def box(c, size, axes=None):
    R = np.eye(3) if axes is None else np.asarray(axes, float)
    h = np.asarray(size, float) / 2; c = np.asarray(c, float)
    pos = [c + R[0] * h[0] * sx + R[1] * h[1] * sy + R[2] * h[2] * sz for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    return pos, [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]], None

def ellipsoid(c, r, axes=None, nu=14, nv=8):
    R = np.eye(3) if axes is None else np.asarray(axes, float); c = np.asarray(c, float)
    pos = [c + R[1] * r[1]]
    for j in range(1, nv):
        th = np.pi * j / nv
        for i in range(nu):
            ph = 2 * np.pi * i / nu
            pos.append(c + R[0] * r[0] * np.sin(th) * np.cos(ph) + R[1] * r[1] * np.cos(th) + R[2] * r[2] * np.sin(th) * np.sin(ph))
    pos.append(c - R[1] * r[1])
    f = [[0, 1 + i, 1 + (i + 1) % nu] for i in range(nu)]
    for j in range(nv - 2):
        a = 1 + j * nu; b = a + nu
        for i in range(nu): f.append([a + i, b + i, b + (i + 1) % nu, a + (i + 1) % nu])
    last = len(pos) - 1; a = 1 + (nv - 2) * nu
    f += [[last, a + (i + 1) % nu, a + i] for i in range(nu)]
    return pos, f, None

def rod(p0, p1, w, h):
    """İki nokta arasında w x h kesitli çubuk (h: yukarı yönde kalınlık)."""
    p0 = np.asarray(p0, float); p1 = np.asarray(p1, float)
    d = p1 - p0; L = np.linalg.norm(d); d = d / L
    up = np.array([0, 1.0, 0]) if abs(d[1]) < 0.9 else np.array([1.0, 0, 0])
    u = np.cross(d, up); u /= np.linalg.norm(u); v = np.cross(u, d)
    return box((p0 + p1) / 2, (L, h, w), [d, v, u])

def tube(path, r, closed=False, n=8, hints=None):
    path = np.asarray(path, float); M = len(path); pos, cen, fcs = [], [], []
    T = np.zeros_like(path)
    for j in range(M):
        a = path[(j + 1) % M] if (closed or j < M - 1) else path[j]
        b = path[(j - 1) % M] if (closed or j > 0) else path[j]
        t = a - b; T[j] = t / (np.linalg.norm(t) + 1e-9)
    u = None
    for j in range(M):
        if hints is not None:
            u = np.cross(T[j], hints[j])
        else:
            if u is None:
                hint = np.array([0, 1.0, 0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0]); u = np.cross(T[0], hint)
            u = u - T[j] * (u @ T[j])
        if np.linalg.norm(u) < 1e-6: u = np.cross(T[j], np.array([1.0, 0, 0]))
        u = u / np.linalg.norm(u); v = np.cross(T[j], u)
        rj = r if np.isscalar(r) else r[j]
        for k in range(n):
            a = 2 * np.pi * k / n
            pos.append(path[j] + rj * (np.cos(a) * u + np.sin(a) * v))
    for j in range(M if closed else M - 1):
        j2 = (j + 1) % M
        for k in range(n):
            k2 = (k + 1) % n
            fcs.append([j * n + k, j * n + k2, j2 * n + k2, j2 * n + k]); cen.append(path[j])
    return pos, fcs, cen

def band(path, width, thick, wdir=(1.0, 0, 0)):
    """Kayış: genişlik wdir yönünde sabit, yol boyunca ilerleyen dikdörtgen kesit."""
    path = np.asarray(path, float); M = len(path); u = np.asarray(wdir, float); pos, fcs, cen = [], [], []
    for j in range(M):
        a = path[min(j + 1, M - 1)]; b = path[max(j - 1, 0)]
        t = (a - b) / (np.linalg.norm(a - b) + 1e-9)
        v = np.cross(t, u); v /= np.linalg.norm(v)
        for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            pos.append(path[j] + u * width / 2 * su + v * thick / 2 * sv)
    for j in range(M - 1):
        for k in range(4):
            k2 = (k + 1) % 4
            fcs.append([j * 4 + k, j * 4 + k2, (j + 1) * 4 + k2, (j + 1) * 4 + k]); cen.append(path[j])
    return pos, fcs, cen

def ring(c, axis, ra, rb, length, up=(0, 1.0, 0), n=24):
    """Eksen etrafında elips kesitli kısa boru (bileklik, kordon)."""
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    u = np.asarray(up, float) - a * (np.asarray(up, float) @ a); u /= np.linalg.norm(u); v = np.cross(a, u)
    c = np.asarray(c, float); pos, fcs, cen = [], [], []
    for s in (-0.5, 0.5):
        for k in range(n):
            t = 2 * np.pi * k / n
            pos.append(c + a * length * s + u * ra * np.cos(t) + v * rb * np.sin(t))
    for k in range(n):
        k2 = (k + 1) % n; fcs.append([k, k2, n + k2, n + k]); cen.append(c + a * length * (-0.5))
    return pos, fcs, cen

def spline(pts, per=8):
    pts = [np.asarray(p, float) for p in pts]; out = []
    for i in range(len(pts) - 1):
        p0 = pts[max(i - 1, 0)]; p1 = pts[i]; p2 = pts[i + 1]; p3 = pts[min(i + 2, len(pts) - 1)]
        for s in range(per):
            t = s / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(pts[-1]); return out

# ---- gövde ölçüleri ----
H = np.where(ishead)[0]
hx = mx(AX[H], 0.8)                                  # kafa yarı genişliği (kulaklar dahil)
top = mx(Y[H], 8.0); zmax = mx(Z[H], 1.0)
chin = mn(Y[H[Z[H] > 0.5 * zmax]], top - 2.0)
eyeY = chin + TUNE['eye_line'] * (top - chin)
eyeX = TUNE['eye_half'] * 2 * hx
band_ = H[np.abs(Y[H] - eyeY) < 0.3]
zEye = mx(Z[band_[np.abs(AX[band_] - eyeX) < 0.18]], zmax * 0.8)     # göz çevresi yüz yüzeyi
zBridge = mx(Z[band_[AX[band_] < 0.12]], zEye)
ears = H[AX[H] > 0.9 * hx]
lobeY = mn(Y[ears], eyeY - 0.9); earZ = float(Z[ears].mean()) if len(ears) else 0.0
earTop = mx(Y[ears], eyeY + 0.2)
Nk = np.where(isneck)[0]
ncz = float(Z[Nk].mean()); nbase = mn(Y[Nk], top - 3.0)
print('kafa: tepe %.2f çene %.2f göz %.2f ±%.2f kulak %.2f/%.2f genişlik %.2f' % (top, chin, eyeY, eyeX, lobeY, earTop, hx))

def head_x(y, z, win=0.35, zw=0.45):
    """Kafanın verilen yükseklik ve derinlikteki yan yüzeyi (|x| en büyük)."""
    m = H[(np.abs(Y[H] - y) < win) & (np.abs(Z[H] - z) < zw)]
    return mx(AX[m], hx)

def surf_r(y, t, win=0.18, ang=0.5):
    d = TR[np.abs(Y[TR] - y) < win]
    if d.size == 0: return 0.7
    th = np.arctan2(X[d], Z[d] - ncz)
    dd = np.abs((th - t + np.pi) % (2 * np.pi) - np.pi)
    m = dd < ang
    if not m.any(): return 0.7
    return float(np.hypot(X[d][m], Z[d][m] - ncz).max())

def torso_z(x, y, front=True, dx=0.35, dy=0.3):
    m = TR[(np.abs(X[TR] - x) < dx) & (np.abs(Y[TR] - y) < dy)]
    if m.size == 0: return 0.6 if front else -0.6
    return float(Z[m].max()) if front else float(Z[m].min())

res = {}

# ====== gözlükler ======
def arms(m, color, w, h):
    for s in (-1, 1):
        x0, z0 = s * (eyeX + 0.5), zEye + TUNE['lens_front'] - 0.02
        pts = []
        for i in range(5):
            t = i / 4; z = z0 + (earZ - z0) * t; lin = x0 + (s * (hx + 0.04) - x0) * t
            xx = s * max(abs(lin), head_x(eyeY + 0.08, z) + 0.04)
            pts.append(np.array([xx, eyeY + 0.12 - 0.04 * t, z]))
        for a, b in zip(pts[:-1], pts[1:]): m.add(rod(a, b, w, h), color)

def sunglasses():
    m = Mesh(); zf = zEye + TUNE['lens_front']
    for s in (-1, 1):
        m.add(ellipsoid((s * eyeX, eyeY, zf), (0.46, 0.32, 0.035)), 'lens')
        m.add(rod((s * (eyeX - 0.46), eyeY + 0.31, zf), (s * (eyeX + 0.46), eyeY + 0.31, zf), 0.07, 0.07), 'frame')
        m.add(rod((s * (eyeX - 0.46), eyeY - 0.30, zf), (s * (eyeX + 0.46), eyeY - 0.30, zf), 0.06, 0.05), 'frame')
        m.add(rod((s * (eyeX + 0.46), eyeY - 0.30, zf), (s * (eyeX + 0.46), eyeY + 0.31, zf), 0.07, 0.05), 'frame')
        m.add(rod((s * (eyeX - 0.46), eyeY - 0.30, zf), (s * (eyeX - 0.46), eyeY + 0.31, zf), 0.07, 0.05), 'frame')
    m.add(rod((-0.12, eyeY + 0.2, zBridge + 0.08), (0.12, eyeY + 0.2, zBridge + 0.08), 0.07, 0.07), 'frame')
    arms(m, 'frame', 0.07, 0.07)
    return emit('acc_sunglasses', m, {'lens': (20, 24, 30), 'frame': (14, 14, 16)})
res['sunglasses'] = sunglasses()

def glasses():
    m = Mesh(); zf = zEye + TUNE['lens_front']
    for s in (-1, 1):
        path = [(s * eyeX + 0.42 * np.cos(2 * np.pi * i / 36), eyeY + 0.30 * np.sin(2 * np.pi * i / 36), zf) for i in range(36)]
        m.add(tube(path, 0.03, closed=True, n=6, hints=[(0, 0, 1.0)] * 36), 'frame')
    br = [(-eyeX + 0.42, eyeY + 0.12, zf), (0, eyeY + 0.2, zBridge + 0.08), (eyeX - 0.42, eyeY + 0.12, zf)]
    m.add(tube(spline(br, 6), 0.03, n=6), 'frame')
    arms(m, 'frame', 0.05, 0.05)
    return emit('acc_glasses', m, {'frame': (92, 58, 40)})
res['glasses'] = glasses()

# ====== küpe ======
def earring():
    m = Mesh()
    for s in (-1, 1):
        xs = head_x(lobeY + 0.1, earZ, 0.2, 0.5) + 0.05
        c = np.array([s * xs, lobeY + 0.1, earZ])
        m.add(ellipsoid(c, (0.06, 0.06, 0.06), nu=10, nv=6), 'gold')
        m.add(rod(c, c + (0, -0.30, 0), 0.03, 0.03), 'gold')
        m.add(ellipsoid(c + (0, -0.42, 0), (0.08, 0.13, 0.08), nu=10, nv=6), 'gem')
    return emit('acc_earring', m, {'gold': (222, 176, 62), 'gem': (60, 110, 214)})
res['earring'] = earring()

# ====== kolye ======
def necklace():
    m = Mesh(); K = 56; ybase = nbase + 0.3; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K
        y = ybase - TUNE['chain_drop'] * max(0.0, np.cos(t)) ** 2.5
        r = surf_r(y, t) + TUNE['chain_gap']
        path.append((r * np.sin(t), y, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.035, closed=True, n=6, hints=hints), 'gold', mode='deform', mask=isneck | istorso)
    py = path[0][1]; pz = path[0][2]
    m.add(ellipsoid((0, py - 0.14, pz + 0.04), (0.12, 0.17, 0.05), nu=12, nv=8), 'gem')
    m.add(ellipsoid((0, py - 0.14, pz + 0.02), (0.15, 0.20, 0.03), nu=12, nv=8), 'gold')
    return emit('acc_necklace', m, {'gold': (222, 176, 62), 'gem': (200, 40, 70)})
res['necklace'] = necklace()

# ====== saat (sol bilek: x > 0) ======
def side_pts(mask, sgn):
    idx = np.where(mask & (sgn * X > 0.3))[0]
    return idx
def watch():
    m = Mesh()
    wi = side_pts(iswrist, 1); fi = side_pts(isfore, 1)
    if wi.size == 0: wi = fi
    wc = P[wi].mean(0); fc = P[fi].mean(0)
    axis = wc - fc; axis /= np.linalg.norm(axis)
    c = wc - axis * TUNE['watch_shift']
    sec = fi[np.abs((P[fi] - c) @ axis) < 0.25]
    d = P[sec] - c; d = d - np.outer(d @ axis, axis)
    up = np.array([0, 1.0, 0]); u = up - axis * (up @ axis); u /= np.linalg.norm(u); v = np.cross(axis, u)
    ra = float(np.abs(d @ u).max()) + 0.07; rb = float(np.abs(d @ v).max()) + 0.07
    m.add(ring(c, axis, ra, rb, 0.34, up=u), 'strap', mode='deform', mask=isfore)
    top_c = c + u * (ra + 0.05)
    ax = [axis, u, v]
    m.add(box(top_c, (0.56, 0.12, 0.56), ax), 'case', mask=isfore)
    m.add(box(top_c + u * 0.065, (0.44, 0.03, 0.44), ax), 'screen', mask=isfore)
    return emit('acc_watch', m, {'strap': (52, 36, 28), 'case': (196, 198, 204), 'screen': (18, 22, 34)})
res['watch'] = watch()

# ====== sırt çantası ======
def backpack():
    m = Mesh(); zb = torso_z(0, 3.9, front=False, dx=0.8, dy=0.9)
    zc = zb - 0.5 - TUNE['bag_gap']; yc = 3.9
    m.add(box((0, yc, zc), (2.1, 2.8, 1.0)), 'main', mask=istorso)
    m.add(box((0, yc - 0.55, zc - 0.55), (1.5, 1.2, 0.2)), 'pocket', mask=istorso)
    m.add(box((0, yc + 1.45, zc), (1.7, 0.12, 0.8)), 'trim', mask=istorso)
    for s in (-1, 1):
        x0 = s * 0.85
        ytop = mx(Y[TR[(np.abs(X[TR] - x0) < 0.3) & (np.abs(Z[TR] - ncz) < 0.9)]], 5.6) + 0.07
        zbk = lambda y: torso_z(x0, y, front=False) - 0.07
        zfr = lambda y: torso_z(x0, y, front=True) + 0.07
        pts = [(x0, 3.2, zc + 0.2), (x0, 4.3, zbk(4.4)), (x0, 5.0, zbk(5.0)), (x0, ytop, ncz), (x0, 5.0, zfr(5.0)), (x0, 4.3, zfr(4.3)), (x0, 3.5, zfr(3.5))]
        m.add(band(spline(pts, 6), 0.5, 0.09), 'trim', mode='deform', mask=istorso)
    return emit('acc_backpack', m, {'main': (46, 98, 168), 'pocket': (32, 70, 128), 'trim': (26, 30, 38)})
res['backpack'] = backpack()

# ====== el: telefon (sağ el: x < 0) ve tablet (sol el: x > 0) ======
def hand_pt(sgn):
    idx = np.where(ishand & (sgn * X > 0.3))[0]
    if idx.size == 0: idx = np.where(isfore & (sgn * X > 0.3))[0]
    return P[idx].mean(0)
def slab(c, w, h, t, name_body, name_screen, mask):
    m = Mesh(); ax = np.eye(3)
    m.add(box(c, (w, h, t), ax), name_body, mask=mask)
    m.add(box(c + (0, 0, t / 2 + 0.006), (w * 0.9, h * 0.94, 0.012), ax), name_screen, mask=mask)
    return m
def phone():
    hc = hand_pt(-1); c = hc + np.array([0, -TUNE['phone_down'], 0.0])
    return emit('acc_phone', slab(c, 0.72, 1.45, 0.085, 'body', 'screen', ishand | isfore), {'body': (30, 32, 38), 'screen': (36, 74, 130)})
res['phone'] = phone()
def tablet():
    hc = hand_pt(1); c = hc + np.array([0, -TUNE['tablet_down'], 0.0])
    return emit('acc_tablet', slab(c, 1.7, 2.4, 0.10, 'body', 'screen', ishand | isfore), {'body': (196, 198, 204), 'screen': (36, 74, 130)})
res['tablet'] = tablet()


# ====== tur 2 ======
def mask_piece():
    m = Mesh()
    my = chin + 0.9
    zf = mx(Z[H[np.abs(Y[H] - my) < 0.3]], zEye * 0.8)
    m.add(ellipsoid((0, my, zf + 0.05), (0.8, 0.42, 0.10), nu=16, nv=8), 'paper', mode='deform', mask=ishead)
    return emit('acc_mask', m, {'paper': (236, 242, 246)})
res['mask'] = mask_piece()

def headphones():
    m = Mesh()
    ym = (lobeY + earTop) / 2
    rx = hx + 0.12; ry = top - ym + 0.12
    path = [(rx * np.cos(np.pi * i / 16), ym + ry * np.sin(np.pi * i / 16), earZ) for i in range(17)]
    m.add(tube(spline(path, 4), 0.09, n=6), 'band', mode='deform', mask=ishead)
    for s in (-1, 1):
        xs = head_x(ym, earZ, 0.35, 0.6) + 0.1
        m.add(ellipsoid((s * xs, ym, earZ), (0.13, 0.22, 0.2), nu=12, nv=8), 'cup', mode='deform', mask=ishead)
    return emit('acc_headphones', m, {'band': (34, 34, 40), 'cup': (52, 52, 60)})
res['headphones'] = headphones()

def scarf():
    m = Mesh(); y0 = nbase + 0.45; K = 40; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K
        r = surf_r(y0, t) + 0.1
        path.append((r * np.sin(t), y0, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.14, closed=True, n=8, hints=hints), 'wool', mode='deform', mask=isneck | istorso)
    fx, fz = path[0][0], path[0][2]
    tail = [(fx, y0 - 0.1, fz + 0.1), (fx + 0.05, y0 - 0.8, fz + 0.18), (fx + 0.08, y0 - 1.6, fz + 0.2)]
    m.add(band(spline(tail, 4), 0.42, 0.08), 'wool', mode='deform', mask=isneck | istorso)
    return emit('acc_scarf', m, {'wool': (182, 60, 60)})
res['scarf'] = scarf()

def bracelet():
    m = Mesh()
    wi = side_pts(iswrist, 1); fi = side_pts(isfore, 1)
    if wi.size == 0: wi = fi
    wc = P[wi].mean(0); fc = P[fi].mean(0)
    axis = wc - fc; axis /= np.linalg.norm(axis)
    up = np.array([0, 1.0, 0]); u = up - axis * (up @ axis); u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    d = P[wi] - wc; d = d - np.outer(d @ axis, axis)
    ra = float(np.abs(d @ u).max()) + 0.09; rb = float(np.abs(d @ v).max()) + 0.09
    m.add(ring(wc, axis, ra, rb, 0.22, up=u), 'gold', mode='deform', mask=isfore)
    return emit('acc_bracelet', m, {'gold': (222, 176, 62)})
res['bracelet'] = bracelet()

def book():
    hc = hand_pt(-1); c = hc + np.array([0, -0.6, 0.25])
    return emit('acc_book', slab(c, 0.9, 1.25, 0.22, 'cover', 'page', ishand | isfore), {'cover': (150, 40, 40), 'page': (245, 240, 225)})
res['book'] = book()

def cup():
    m = Mesh(); hc = hand_pt(1); c = hc + np.array([0, -0.5, 0.3])
    m.add(tube([c + (0, -0.45, 0), c + (0, 0.45, 0)], 0.32, n=12), 'cup', mode='rigid', mask=ishand | isfore)
    return emit('acc_cup', m, {'cup': (240, 240, 236)})
res['cup'] = cup()


# ====== tur 3 ======
def sword():
    m = Mesh(); hc = hand_pt(-1)
    m.add(box(hc + (0, -0.2, 0), (0.22, 1.2, 0.22)), 'grip', mask=ishand | isfore)
    m.add(box(hc + (0, 0.5, 0), (1.2, 0.16, 0.18)), 'guard', mask=ishand | isfore)
    m.add(box(hc + (0, 4.2, 0), (0.14, 7.0, 0.04)), 'blade', mask=ishand | isfore)
    return emit('acc_sword', m, {'blade': (200, 206, 214), 'guard': (196, 160, 60), 'grip': (90, 52, 30)})
res['sword'] = sword()

def shield():
    m = Mesh(); hc = hand_pt(1) + np.array([0, 0.6, 0.7])
    m.add(ellipsoid(hc, (1.5, 1.8, 0.18), nu=14, nv=8), 'face', mask=ishand | isfore)
    m.add(ellipsoid(hc + (0, 0, 0.2), (0.4, 0.4, 0.2), nu=10, nv=6), 'boss', mask=ishand | isfore)
    return emit('acc_shield', m, {'face': (120, 84, 52), 'boss': (222, 176, 62)})
res['shield'] = shield()

def bow():
    m = Mesh(); hc = hand_pt(1)
    pts = [hc + np.array([0.6 * (1 - t * t), 5.0 * t, 0.0]) for t in np.linspace(-1, 1, 13)]
    m.add(tube(spline(pts, 4), 0.1, n=6), 'wood', mask=ishand | isfore)
    m.add(tube([hc + (0, 5.0, 0), hc + (0, -5.0, 0)], 0.02, n=4), 'string', mask=ishand | isfore)
    return emit('acc_bow', m, {'wood': (110, 72, 40), 'string': (236, 232, 220)})
res['bow'] = bow()

def axe():
    m = Mesh(); hc = hand_pt(-1)
    m.add(box(hc + (0, 2.0, 0), (0.22, 5.0, 0.22)), 'wood', mask=ishand | isfore)
    m.add(box(hc + (0, 4.4, 0.25), (1.3, 1.5, 0.3)), 'steel', mask=ishand | isfore)
    return emit('acc_axe', m, {'wood': (120, 80, 44), 'steel': (176, 180, 188)})
res['axe'] = axe()

def staff():
    m = Mesh(); hc = hand_pt(-1)
    m.add(box(hc + (0, 4.0, 0), (0.2, 10.0, 0.2)), 'wood', mask=ishand | isfore)
    m.add(ellipsoid(hc + (0, 9.6, 0), (0.42, 0.42, 0.42), nu=10, nv=6), 'gem', mask=ishand | isfore)
    return emit('acc_staff', m, {'wood': (100, 66, 38), 'gem': (80, 150, 220)})
res['staff'] = staff()

def stethoscope():
    m = Mesh(); K = 40; yb = nbase + 0.5; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K
        y = yb - 1.0 * max(0.0, np.cos(t)) ** 2.5
        r = surf_r(y, t) + 0.08
        path.append((r * np.sin(t), y, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.07, closed=True, n=6, hints=hints), 'tube', mode='deform', mask=isneck | istorso)
    yd = nbase - 1.8; zd = torso_z(0, yd, front=True) + 0.1
    m.add(ellipsoid((0, yd, zd), (0.35, 0.35, 0.1), nu=12, nv=8), 'disk', mask=istorso)
    return emit('acc_stethoscope', m, {'tube': (40, 40, 46), 'disk': (196, 198, 204)})
res['stethoscope'] = stethoscope()

def medbag():
    m = Mesh(); hc = hand_pt(1)
    m.add(box(hc + (0, -0.4, 0), (1.6, 1.0, 0.7)), 'case', mask=ishand | isfore)
    m.add(box(hc + (0, 0.25, 0), (0.8, 0.14, 0.14)), 'handle', mask=ishand | isfore)
    m.add(box(hc + (0, -0.4, 0.36), (0.3, 0.3, 0.04)), 'cross', mask=ishand | isfore)
    return emit('acc_medbag', m, {'case': (232, 232, 236), 'handle': (40, 40, 46), 'cross': (200, 40, 40)})
res['medbag'] = medbag()

def schoolbag():
    m = Mesh(); zb = torso_z(0, 3.9, front=False, dx=0.8, dy=0.9); zc = zb - 0.5 - TUNE['bag_gap']
    m.add(box((0, 3.9, zc), (1.9, 2.4, 0.9)), 'main', mask=istorso)
    m.add(box((0, 3.4, zc - 0.5), (1.4, 1.0, 0.2)), 'pocket', mask=istorso)
    m.add(box((0, 5.1, zc), (1.6, 0.14, 0.8)), 'trim', mask=istorso)
    return emit('acc_schoolbag', m, {'main': (232, 178, 40), 'pocket': (200, 146, 28), 'trim': (40, 40, 46)})
res['schoolbag'] = schoolbag()

def pacifier():
    m = Mesh(); my = chin + 0.9
    zf = mx(Z[H[np.abs(Y[H] - my) < 0.3]], zEye * 0.8); zp = zf + 0.35
    m.add(ellipsoid((0, my, zp), (0.3, 0.3, 0.14), nu=10, nv=6), 'nipple', mask=ishead)
    m.add(ellipsoid((0, my - 0.45, zp), (0.5, 0.12, 0.1), nu=12, nv=6), 'shield', mask=ishead)
    return emit('acc_pacifier', m, {'nipple': (246, 176, 196), 'shield': (96, 180, 230)})
res['pacifier'] = pacifier()

def bib():
    m = Mesh(); yb = nbase - 1.2; zb = torso_z(0, yb, front=True) + 0.1
    m.add(box((0, yb, zb), (1.6, 2.0, 0.08)), 'bib', mask=istorso)
    m.add(rod((0, nbase + 0.2, ncz + 0.4), (0, yb + 0.8, zb), 0.1, 0.1), 'strap', mask=istorso)
    return emit('acc_bib', m, {'bib': (250, 214, 92), 'strap': (232, 96, 92)})
res['bib'] = bib()

def teddy():
    m = Mesh(); hc = hand_pt(-1)
    m.add(ellipsoid(hc + (0, -0.8, 0.3), (1.0, 1.3, 0.9), nu=12, nv=8), 'bear', mask=ishand | isfore)
    m.add(ellipsoid(hc + (0, 0.9, 0.3), (0.8, 0.8, 0.8), nu=12, nv=8), 'bear', mask=ishand | isfore)
    for s in (-1, 1):
        m.add(ellipsoid(hc + (s * 0.6, 1.7, 0.3), (0.3, 0.3, 0.15), nu=8, nv=6), 'bear', mask=ishand | isfore)
    return emit('acc_teddy', m, {'bear': (156, 102, 60)})
res['teddy'] = teddy()

# ---- önizleme: ön, yan ve kafa yakını ----
if PREV:
    from PIL import ImageDraw
    os.makedirs(PREV, exist_ok=True)
    def render(polys_list, path):
        W = 420; im = Image.new('RGB', (W * 2, 760), (60, 66, 76)); d = ImageDraw.Draw(im); SC = 38
        for view in (0, 1):
            ox = view * W + W // 2; polys = []
            for pos, cols, fs, base in polys_list:
                for f in fs:
                    q = pos[f]; nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= (np.linalg.norm(nn) + 1e-9)
                    axis = np.array([0, 0, 1.0]) if view == 0 else np.array([1.0, 0, 0])
                    if nn @ axis < 0: nn = -nn
                    depth = (q @ axis).mean() + (0 if base else 0.01)
                    c = (cols[f].mean(0) if cols is not None else np.array([150, 140, 135])) * (0.55 + 0.45 * abs(nn @ axis))
                    pts = [(ox + (p[0] if view == 0 else -p[2]) * SC, 700 - (p[1] + 8.5) * SC) for p in q]
                    polys.append((depth, pts, tuple(int(max(0, min(255, k))) for k in c)))
            for depth, pts, c in sorted(polys, key=lambda t: t[0]): d.polygon(pts, fill=c)
        im.save(path)
    bodyfaces = [np.array(f) for f in faces]
    for key, (pos, cols, tris) in res.items():
        render([(P, None, bodyfaces, True), (pos, cols, [np.array(t) for t in tris], False)], os.path.join(PREV, key + '.png'))
