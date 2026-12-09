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
    sc = []   # ölçek satırları: değer = taban ağdaki gerçek uzaklık, böylece Sx = 1 olur (ofsetler yalnızca gövde boyutuyla ölçeklenir)
    for l in open(os.path.join(HERE, 'mouth/teeth_base/teeth_base.mhclo')):
        q = l.split()
        if q[:1] in (['x_scale'], ['y_scale'], ['z_scale']):
            ax_ = 'xyz'.index(q[0][0]); a_, b_ = int(q[1]), int(q[2])
            sc.append('%s %d %d %.6f\n' % (q[0], a_, b_, abs(V[a_][ax_] - V[b_][ax_])))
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
        cols = [color(p) if callable(color) else color for p in pos]
        if mode == 'rigid':
            ref = nearest(pos.mean(0) if anchor is None else anchor, mask)
            for p, cn_ in zip(pos, cols): self.items.append((ref, p - P[ref], cn_))
        else:
            for p, cn_ in zip(pos, cols):
                ref = nearest(p, mask); self.items.append((ref, p - P[ref], cn_))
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

# ---- tur 4: gerçekçi şekiller için yardımcılar ----
def _tri(pts):
    """Basit çokgeni kulak kesmeyle üçgenler (2B)."""
    n = len(pts); idx = list(range(n))
    if sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n)) < 0: idx.reverse()
    cr = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    out = []; guard = 0
    while len(idx) > 3 and guard < 5000:
        guard += 1; ok = False
        for i in range(len(idx)):
            a, b, c = idx[i - 1], idx[i], idx[(i + 1) % len(idx)]
            if cr(pts[a], pts[b], pts[c]) <= 1e-12: continue
            if any(cr(pts[a], pts[b], pts[j]) >= 0 and cr(pts[b], pts[c], pts[j]) >= 0 and cr(pts[c], pts[a], pts[j]) >= 0
                   for j in idx if j not in (a, b, c)): continue
            out.append([a, b, c]); idx.pop(i); ok = True; break
        if not ok: break
    if len(idx) == 3: out.append(idx)
    return out

def prism(profile, c, axes, t, z0=0.0):
    """2B profil (axes[0], axes[1] düzleminde) axes[2] yönünde t kalınlığında çıkar; z0: orta düzlem kayması."""
    R = np.asarray(axes, float); c = np.asarray(c, float); n = len(profile); pos = []
    for s in (-0.5, 0.5):
        for (u, v) in profile: pos.append(c + R[0] * u + R[1] * v + R[2] * (t * s + z0))
    fcs, cen = [], []
    for a, b, d in _tri(profile):
        fcs.append([a, b, d]); cen.append(c + R[2] * (t * 5 + z0))            # arka kapak
        fcs.append([n + a, n + b, n + d]); cen.append(c - R[2] * (t * 5 - z0))   # ön kapak
    for i in range(n):
        j = (i + 1) % n; fcs.append([i, j, n + j, n + i]); cen.append(c + R[2] * z0)
    return pos, fcs, cen

def rrect(w, h, r, n=5):
    r = min(r, w / 2 - 1e-3, h / 2 - 1e-3); pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(n + 1):
            a = np.radians(a0 + 90 * k / n); pts.append((cx + r * np.cos(a), cy + r * np.sin(a)))
    return pts

def circ(r, n=24): return [(r * np.cos(2 * np.pi * i / n), r * np.sin(2 * np.pi * i / n)) for i in range(n)]

def loft(path_pts, sections, axes, caps=True):
    """Eksen boyunca kesitler: path_pts merkezler, sections aynı sayıda (l, t) noktası, axes=(l, t)."""
    L, T = [np.asarray(a, float) for a in axes]; pos = []; n = len(sections[0]); M = len(sections)
    path_pts = [np.asarray(p, float) for p in path_pts]
    for c, sec in zip(path_pts, sections):
        for (u, v) in sec: pos.append(c + L * u + T * v)
    fcs, cen = [], []
    for j in range(M - 1):
        for k in range(n):
            k2 = (k + 1) % n; fcs.append([j * n + k, j * n + k2, (j + 1) * n + k2, (j + 1) * n + k]); cen.append(path_pts[j])
    if caps:
        for j in (0, M - 1):
            pos.append(path_pts[j]); ci = len(pos) - 1
            for k in range(n): fcs.append([ci, j * n + k, j * n + (k + 1) % n]); cen.append(path_pts[M - 1 - j])
    return pos, fcs, cen

def lathe(profile, c, axes, nu=24):
    """(r, z) profilini axes[2] ekseni etrafında döndürür."""
    R = np.asarray(axes, float); c = np.asarray(c, float); pos, rows = [], []
    for (r, z) in profile:
        if r < 1e-6: pos.append(c + R[2] * z); rows.append([len(pos) - 1] * nu)
        else:
            b = len(pos)
            for i in range(nu):
                a = 2 * np.pi * i / nu; pos.append(c + R[0] * r * np.cos(a) + R[1] * r * np.sin(a) + R[2] * z)
            rows.append(list(range(b, b + nu)))
    fcs, cen = [], []
    for j in range(len(profile) - 1):
        for i in range(nu):
            i2 = (i + 1) % nu; q = [rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]]
            q = [x for k, x in enumerate(q) if x not in q[:k]]
            if len(q) >= 3: fcs.append(q); cen.append(c)
    return pos, fcs, cen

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

N = np.zeros((nB, 3))
for f in faces:
    a_, b_, c_ = P[f[0]], P[f[1]], P[f[2]]
    nn_ = np.cross(b_ - a_, c_ - a_)
    for v_ in f: N[v_] += nn_
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
if N[np.argmax(Z)][2] < 0: N = -N
EYE3 = np.eye(3)

def face_z(x, y):
    mm = H[(np.abs(X[H] - x) < 0.13) & (np.abs(Y[H] - y) < 0.13) & (Z[H] > 0)]
    return mx(Z[mm], zEye) if mm.size else zEye

def skirt(w0, h0, w1, h1, zfront, color, hc, r0=0.2, r1=0.26):
    """Yüze oturan halkadan (w0,h0) öndeki çerçeveye (w1,h1, z=zfront) uzanan yumuşak kenar."""
    A = [(u, eyeY + v) for (u, v) in rrect(w0, h0, r0, 5)]; B = [(u, eyeY + v) for (u, v) in rrect(w1, h1, r1, 5)]
    pos = [np.array([x, y, face_z(x, y) + 0.02]) for (x, y) in A] + [np.array([x, y, zfront]) for (x, y) in B]
    n = len(A); fcs = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return pos, fcs, [hc] * n

def head_loop(y, add=0.05, K=36):
    """Kafayı verilen yükseklikte saran halka: her açıda gerçek kafa yüzeyini (+add) izler, havada kalmaz."""
    mm = H[np.abs(Y[H] - y) < 0.10]
    zf_, zb_ = float(Z[mm].max()), float(Z[mm].min()); cz = (zf_ + zb_) / 2
    ang = np.arctan2(X[mm], Z[mm] - cz); rad = np.hypot(X[mm], Z[mm] - cz)
    rs = []
    for i in range(K):
        t = 2 * np.pi * i / K
        dd = np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi); sel = dd < 0.3
        rs.append(float(rad[sel].max()) if sel.any() else (zf_ - zb_) / 2)
    rs = np.array(rs); rs = np.maximum(rs, np.maximum(np.roll(rs, 1), np.roll(rs, -1)))
    rs = (np.roll(rs, 1) + rs + np.roll(rs, -1)) / 3 + add
    path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K
        path.append((rs[i] * np.sin(t), y, cz + rs[i] * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    return path, hints, cz

def loop_pt(path, cz, sx, x):
    """Halkanın ön yarısında, x'i sx*x'e en yakın noktası (yan çubuğun halkaya tam oturması için)."""
    best = min((i for i, q in enumerate(path) if q[2] > cz and q[0] * sx > 0), key=lambda i: abs(path[i][0] - sx * x))
    return np.array(path[best])

def skull_top(z, add=0.0):
    """Kafa tepesinin (x≈0) verilen derinlikteki yüksekliği; seyrek ağ delikleri için geniş pencere."""
    m_ = H[(AX[H] < 0.3) & (np.abs(Z[H] - z) < 0.3)]
    return mx(Y[m_], top - 0.3) + add

def skull_rear(y):
    """Verilen yükseklikte kafanın arka yüzeyinin z'si (x≈0)."""
    m_ = H[(AX[H] < 0.4) & (np.abs(Y[H] - y) < 0.2)]
    return mn(Z[m_], mn(Z[H], -0.4))

# ====== gözlükler ======
def arms(m, color, r, x0, anchor):
    """Her sap tek bir boru: camın dış kenarından şakağı izleyerek kulağın üstünden geçer, arkasında aşağı kıvrılır."""
    zf = zEye + TUNE['lens_front']; ya = eyeY + 0.10
    ex = mx(AX[ears], hx); yh = (earTop + lobeY) / 2
    for s in (-1, 1):
        pts = []
        for z in np.linspace(zf, earZ + 0.25, 6):
            side = head_x(ya, z, 0.10, 0.2) + r + 0.01
            pts.append(np.array([s * max(x0, side) if z > zf - 0.01 else s * side, ya, z]))
        pts[0] = np.array([s * x0, eyeY + 0.12, zf])
        pts.append(np.array([s * (ex + r + 0.02), ya - 0.02, earZ + 0.02]))                      # kulağın üstü
        pts.append(np.array([s * (head_x(yh, earZ - 0.25, 0.1, 0.12) + r + 0.01), yh + 0.08, earZ - 0.25]))   # kulağın arkası
        pts.append(np.array([s * (head_x(yh - 0.1, earZ - 0.4, 0.1, 0.12) + r + 0.01), yh - 0.1, earZ - 0.4]))
        m.add(tube(spline(pts, 4), r, n=6), color, mask=ishead, anchor=anchor)

def _frames(m, r, gap, h, lens=None, bridge_y=0.14, rr=0.14):
    """Göz aralığına (2*eyeX) göre çerçeve genişliği: iki çerçeve arasında en az `gap` boşluk kalır."""
    zf = zEye + TUNE['lens_front']; A = np.array([0, eyeY, zf])
    wl = 2 * eyeX - gap - 2 * r
    for s in (-1, 1):
        if lens: m.add(prism(rrect(wl, h, rr, 5), (s * eyeX, eyeY, zf), EYE3, 0.03), lens, mask=ishead, anchor=A)
        ring_ = [(s * eyeX + u, eyeY + v, zf) for (u, v) in rrect(wl, h, rr, 5)]
        m.add(tube(ring_, r, closed=True, n=6, hints=[(0, 0, 1.0)] * len(ring_)), 'frame', mask=ishead, anchor=A)
    xi = eyeX - wl / 2                                              # çerçevenin iç kenarı
    m.add(tube(spline([(-xi - r, eyeY + bridge_y, zf), (0, eyeY + bridge_y + 0.03, zBridge + 0.04), (xi + r, eyeY + bridge_y, zf)], 5), r * 0.9, n=6), 'frame', mask=ishead, anchor=A)
    arms(m, 'frame', r * 0.8, eyeX + wl / 2 + r, A)

def sunglasses():
    m = Mesh(); zf = zEye + TUNE['lens_front']
    lens_c = lambda p: 'l0' if p[1] > eyeY + 0.12 else ('l1' if p[1] > eyeY - 0.08 else 'l2')
    _frames(m, 0.035, 0.14, 0.42, lens=lens_c, bridge_y=0.15)
    return emit('acc_sunglasses', m, {'l0': (30, 32, 42), 'l1': (66, 70, 84), 'l2': (118, 122, 136), 'frame': (214, 200, 168)})
res['sunglasses'] = sunglasses()

def glasses():
    m = Mesh()
    _frames(m, 0.024, 0.16, 0.36, lens=None, bridge_y=0.10, rr=0.12)
    return emit('acc_glasses', m, {'frame': (88, 56, 40)})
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
def ring_fit(c, axis, u, v, d, length, pad, n=28):
    """Kesite oturan halka: her açıda kesitin en uzak noktası + pad (dışbükey kabuk)."""
    c = np.asarray(c, float); pos, fcs, cen = [], [], []
    du, dv = d @ u, d @ v; rr = []
    for k in range(n):
        t = 2 * np.pi * k / n; pr = du * np.cos(t) + dv * np.sin(t)
        rr.append(float(pr.max()) + pad)
    for s_ in (-0.5, 0.5):
        for k in range(n):
            t = 2 * np.pi * k / n
            pos.append(c + axis * length * s_ + (u * np.cos(t) + v * np.sin(t)) * rr[k])
    for k in range(n):
        k2 = (k + 1) % n; fcs.append([k, k2, n + k2, n + k]); cen.append(c + axis * length * (-0.5))
    return (pos, fcs, cen), rr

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
    prim, rr = ring_fit(c, axis, u, v, d, 0.42, 0.05)
    m.add(prim, 'strap', mode='deform', mask=isfore)
    tc = c + u * (rr[0] + 0.03); ax = (axis, v, u)                  # lathe ekseni = u (kadran yukarı bakar)
    m.add(lathe([(0, 0.06), (0.17, 0.06), (0.215, 0.045), (0.215, -0.04), (0, -0.04)], tc, ax, nu=22), 'case', mask=isfore, anchor=tc)
    m.add(lathe([(0, 0.066), (0.165, 0.066), (0.165, 0.058), (0, 0.058)], tc, ax, nu=22), 'dial', mask=isfore, anchor=tc)
    for k in range(12):
        a = 2 * np.pi * k / 12; ln = 0.035 if k % 3 == 0 else 0.02
        p = tc + u * 0.07 + (axis * np.cos(a) + v * np.sin(a)) * 0.14
        m.add(box(p, (0.02, ln, 0.012), [axis * np.cos(a) + v * np.sin(a), -axis * np.sin(a) + v * np.cos(a), u]), 'mark', mask=isfore, anchor=tc)
    m.add(box(tc + u * 0.074 + axis * 0.04, (0.085, 0.016, 0.008), [axis, v, u]), 'hand', mask=isfore, anchor=tc)
    m.add(box(tc + u * 0.078 + v * 0.045, (0.016, 0.12, 0.008), [axis, v, u]), 'hand', mask=isfore, anchor=tc)
    m.add(box(tc + axis * 0.25, (0.06, 0.05, 0.05), [axis, v, u]), 'case', mask=isfore, anchor=tc)   # kurma
    for s_ in (-1, 1):                                               # kordon tokası
        m.add(box(c + u * (rr[0] + 0.02) - axis * 0.0 + v * s_ * 0.0 + axis * s_ * 0.17, (0.025, 0.2, 0.02), [axis, v, u]), 'strap2', mask=isfore, anchor=tc)
    return emit('acc_watch', m, {'strap': (52, 36, 28), 'case': (196, 198, 204), 'dial': (22, 26, 38), 'mark': (230, 230, 235), 'hand': (230, 120, 60), 'strap2': (40, 28, 22)})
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
def hand_frame(sgn):
    """El: avuç merkezi, parmak yönü, avuç normali (gövdeye/aşağıya bakan taraf), dışa doğru yön."""
    idx = np.where(ishand & (sgn * X > 0.3))[0]
    wi = np.where(iswrist & (sgn * X > 0.3))[0]
    wc = P[wi].mean(0) if wi.size else P[idx].mean(0)
    fc = P[idx].mean(0)
    f = fc - wc; f /= np.linalg.norm(f)
    d = P[idx] - fc; n = np.linalg.svd(d, full_matrices=False)[2][2]
    if n @ np.array([-sgn, -1.0, 0]) < 0: n = -n
    return fc + n * 0.10, f, n, np.array([sgn, 0, 0.0])
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def basis(a, up=(0, 1.0, 0)):
    """a eksenli dik üçlü: (a, yan, derinlik)."""
    a = unit(a); l = np.cross(a, up)
    if np.linalg.norm(l) < 1e-3: l = np.cross(a, (1.0, 0, 0))
    l = unit(l); t = np.cross(a, l); return a, l, t
HM = ishand | isfore
def slab(c, w, h, t, name_body, name_screen, mask, axes):
    """axes = (genişlik yönü, boy yönü, ekranın baktığı yön)"""
    m = Mesh(); ax = np.asarray(axes, float)
    m.add(box(c, (w, h, t), ax), name_body, mask=mask, anchor=c)
    m.add(box(c + ax[2] * (t / 2 + 0.006), (w * 0.9, h * 0.94, 0.012), ax), name_screen, mask=mask, anchor=c)
    return m
def phone():
    pc, f, n, out = hand_frame(-1)
    c = pc + np.array([0, 0.65, 0.15]); ax = np.eye(3); m = Mesh(); t = 0.085
    m.add(prism(rrect(0.72, 1.45, 0.12), c, ax, t), 'body', mask=HM, anchor=c)
    m.add(prism(rrect(0.67, 1.40, 0.095), c, ax, 0.012, z0=t / 2 + 0.004), 'screen', mask=HM, anchor=c)
    m.add(prism(rrect(0.3, 0.025, 0.012, 2), c + (0, 0.66, 0), ax, 0.008, z0=t / 2 + 0.012), 'bezel', mask=HM, anchor=c)   # hoparlör
    cols = ['i0', 'i1', 'i2', 'i3', 'i4', 'i5']; k = 0
    for r_ in range(5):
        for q in range(4):
            p = c + (-0.255 + q * 0.17, 0.46 - r_ * 0.19, 0)
            m.add(prism(rrect(0.115, 0.115, 0.03, 2), p, ax, 0.006, z0=t / 2 + 0.013), cols[(k * 5 + r_) % 6], mask=HM, anchor=c); k += 1
    for q in range(4):
        p = c + (-0.255 + q * 0.17, -0.58, 0)
        m.add(prism(rrect(0.115, 0.115, 0.03, 2), p, ax, 0.006, z0=t / 2 + 0.013), cols[(q + 2) % 6], mask=HM, anchor=c)
    m.add(prism(rrect(0.2, 0.2, 0.06, 3), c + (-0.2, 0.55, 0), ax, 0.022, z0=-t / 2 - 0.008), 'camb', mask=HM, anchor=c)    # kamera çıkıntısı (arka)
    for dy in (0.04, -0.04): m.add(prism(circ(0.034, 10), c + (-0.2, 0.55 + dy, 0), ax, 0.01, z0=-t / 2 - 0.022), 'lens', mask=HM, anchor=c)
    return emit('acc_phone', m, {'body': (30, 32, 38), 'screen': (28, 56, 108), 'bezel': (10, 10, 14), 'camb': (48, 50, 58), 'lens': (14, 16, 26),
                                 'i0': (236, 96, 80), 'i1': (96, 190, 120), 'i2': (92, 150, 232), 'i3': (246, 196, 70), 'i4': (170, 120, 220), 'i5': (240, 240, 244)})
res['phone'] = phone()
def tablet():
    pc, f, n, out = hand_frame(1)
    c = pc + np.array([0, 0.95, 0.2]); ax = np.eye(3); m = Mesh(); t = 0.10
    m.add(prism(rrect(1.7, 2.4, 0.16), c, ax, t), 'body', mask=HM, anchor=c)
    m.add(prism(rrect(1.6, 2.3, 0.11), c, ax, 0.012, z0=t / 2 + 0.004), 'bezel', mask=HM, anchor=c)
    m.add(prism(rrect(1.48, 2.18, 0.05), c, ax, 0.012, z0=t / 2 + 0.01), 'screen', mask=HM, anchor=c)
    m.add(prism(circ(0.025, 8), c + (0, 1.1, 0), ax, 0.01, z0=t / 2 + 0.01), 'lens', mask=HM, anchor=c)
    m.add(prism(rrect(1.3, 0.55, 0.06, 3), c + (0, 0.55, 0), ax, 0.006, z0=t / 2 + 0.018), 'w1', mask=HM, anchor=c)
    m.add(prism(rrect(0.62, 0.62, 0.06, 3), c + (-0.34, -0.2, 0), ax, 0.006, z0=t / 2 + 0.018), 'w2', mask=HM, anchor=c)
    m.add(prism(rrect(0.62, 0.62, 0.06, 3), c + (0.34, -0.2, 0), ax, 0.006, z0=t / 2 + 0.018), 'w3', mask=HM, anchor=c)
    m.add(prism(rrect(1.3, 0.3, 0.06, 3), c + (0, -0.8, 0), ax, 0.006, z0=t / 2 + 0.018), 'w1', mask=HM, anchor=c)
    return emit('acc_tablet', m, {'body': (196, 198, 204), 'bezel': (14, 14, 18), 'screen': (34, 70, 128), 'lens': (30, 40, 70),
                                  'w1': (70, 112, 180), 'w2': (236, 160, 70), 'w3': (110, 190, 140)})
res['tablet'] = tablet()


# ====== tur 2 ======
def mask_piece():
    m = Mesh(); nu, nv = 17, 15
    yt = eyeY - 0.22; yb = chin + 0.04
    zc = face_z(0, chin + 0.12)
    hw = lambda v: 0.30 + 0.46 * np.sin(np.pi * min(v * 1.08, 1.0)) ** 0.7
    Zg = np.zeros((nv, nu)); Xg = np.zeros((nv, nu)); Yg = np.zeros((nv, nu))
    for j in range(nv):
        v = j / (nv - 1); y = yt + (yb - yt) * v
        for i in range(nu):
            u = -1 + 2 * i / (nu - 1); x = u * hw(v)
            z = face_z(x, y) if v < 0.88 else face_z(x, chin + 0.15) - (v - 0.88) / 0.12 * 0.22
            Xg[j, i], Yg[j, i], Zg[j, i] = x, y, z
    for _ in range(3):                                   # z'yi yumuşat
        Zp = Zg.copy()
        for j in range(nv):
            for i in range(nu):
                js = slice(max(j - 1, 0), j + 2); is_ = slice(max(i - 1, 0), i + 2)
                Zg[j, i] = Zp[js, is_].mean()
    pos = []
    for j in range(nv):
        v = j / (nv - 1)
        for i in range(nu):
            u = -1 + 2 * i / (nu - 1)
            puff = 0.2 * np.sin(np.pi * v) ** 0.9 * (1 - u * u) ** 0.8
            pos.append(np.array([Xg[j, i], Yg[j, i], Zg[j, i] + 0.05 + puff]))
    fs = [[j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu - 1)]
    hc = np.array([0, eyeY, (zEye + mn(Z[H], -1.0)) / 2])
    pleat = lambda p: 'fold' if (abs(((p[1] - yt) % 0.36) - 0.18) < 0.03 and abs(p[0]) < 0.6) else 'white'
    m.add((pos, fs, [hc] * len(fs)), pleat, mode='deform', mask=ishead)
    ex0, ex1 = mn(AX[ears], hx - 0.1), mx(AX[ears], hx); ym = (lobeY + earTop) / 2
    for s in (-1, 1):
        a = pos[7 * nu + (nu - 1 if s > 0 else 0)]
        yf = lobeY + 0.05
        pts = [a,
               np.array([s * (head_x(yf, earZ + 0.55, 0.15, 0.2) + 0.04), yf, earZ + 0.55]),     # yanak, kulağın önü
               np.array([s * (ex1 + 0.05), earTop + 0.03, earZ + 0.05]),                          # kulağın üstünden aş
               np.array([s * (ex0 + 0.06), ym + 0.12, earZ - 0.22]),                              # kulağın arkası
               np.array([s * (head_x(ym, earZ - 0.5, 0.12, 0.15) + 0.04), ym, earZ - 0.5])]       # kafa yüzeyinde bitir
        m.add(tube(spline(pts, 5), 0.03, n=6), 'loop', mode='deform', mask=ishead)
    return emit('acc_mask', m, {'white': (238, 240, 244), 'fold': (196, 200, 208), 'loop': (232, 234, 238)})
res['mask'] = mask_piece()

def headphones():
    m = Mesh()
    ym = (lobeY + earTop) / 2
    rx = hx + 0.24; ry = top - ym + 0.34; ez = earZ + 0.12
    path = [(rx * np.cos(np.pi * i / 16), ym + ry * np.sin(np.pi * i / 16), ez) for i in range(17)]
    m.add(tube(spline(path, 4), [0.1] * 65, n=8), 'band', mode='deform', mask=ishead)
    m.add(tube(spline([path[5], path[8], path[11]], 4), 0.115, n=8), 'pad', mode='deform', mask=ishead)
    for s in (-1, 1):
        xs = head_x(ym, earZ, 0.35, 0.6) + 0.12
        m.add(ellipsoid((s * xs, ym, ez), (0.17, 0.34, 0.30), nu=14, nv=8), 'cup', mode='deform', mask=ishead)
        m.add(ellipsoid((s * (xs - 0.1), ym, ez), (0.09, 0.28, 0.25), nu=12, nv=8), 'pad', mode='deform', mask=ishead)
        m.add(rod((s * rx, ym + 0.1, ez), (s * (xs + 0.04), ym + 0.2, ez), 0.1, 0.1), 'band', mask=ishead)
    return emit('acc_headphones', m, {'band': (34, 34, 40), 'cup': (52, 52, 60), 'pad': (22, 22, 26)})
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
    prim, rr = ring_fit(wc, axis, u, v, d, 0.22, 0.08)
    m.add(prim, 'gold', mode='deform', mask=isfore)
    return emit('acc_bracelet', m, {'gold': (222, 176, 62)})
res['bracelet'] = bracelet()

def book():
    pc, f, n, out = hand_frame(-1)
    c = pc + np.array([0, 0.75, 0.0]); m = Mesh()
    ax = (np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), np.array([out[0], 0, 0]))     # genişlik: öne-arkaya, kapak dışa bakar
    W, Hh, T = 1.5, 2.0, 0.36
    for sg in (-1, 1):                                    # iki kapak
        m.add(prism(rrect(W, Hh, 0.04, 2), c, ax, 0.04, z0=sg * (T / 2 - 0.02)), 'cover', mask=HM, anchor=c)
    m.add(prism(rrect(W - 0.1, Hh - 0.1, 0.02, 2), c + ax[0] * -0.03, ax, T - 0.06), 'page', mask=HM, anchor=c)
    sp = [c + ax[0] * (W / 2) + ax[2] * (T / 2 * np.sin(a)) + ax[0] * (0.0 * np.cos(a)) for a in np.linspace(-np.pi / 2, np.pi / 2, 7)]
    sec = [(0.0, 0.0)] * 1
    m.add(loft([c + ax[1] * -Hh / 2, c + ax[1] * Hh / 2], [[(0.2 * np.cos(a) * 0 + (W / 2 + 0.02 + 0.0) * 0 + 0.0, 0.0)] * 1 for a in [0]] * 2, (ax[0], ax[2]), caps=False) if False else
          prism([(W / 2 - 0.02, -T / 2), (W / 2 + 0.06, -T / 2 * 0.7), (W / 2 + 0.09, 0), (W / 2 + 0.06, T / 2 * 0.7), (W / 2 - 0.02, T / 2)],
                c + ax[1] * 0, (ax[0], ax[2], ax[1]), Hh - 0.02), 'cover', mask=HM, anchor=c)                                        # yuvarlak sırt
    m.add(prism(rrect(0.9, 0.34, 0.03, 2), c + ax[1] * 0.35 - ax[0] * 0.15, ax, 0.012, z0=T / 2 + 0.004), 'gold', mask=HM, anchor=c)   # başlık şeridi
    m.add(prism(rrect(0.9, 0.06, 0.02, 2), c + ax[1] * -0.2 - ax[0] * 0.15, ax, 0.012, z0=T / 2 + 0.004), 'gold', mask=HM, anchor=c)
    m.add(box(c - ax[1] * (Hh / 2 + 0.12) - ax[0] * 0.1, (0.07, 0.3, 0.015), ax), 'ribbon', mask=HM, anchor=c)                      # ayraç
    return emit('acc_book', m, {'cover': (150, 40, 40), 'page': (245, 240, 225), 'gold': (222, 176, 62), 'ribbon': (230, 200, 70)})
res['book'] = book()

def cup():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    c = pc + np.array([0, 0.1, 0.0]); rs = [0.31, 0.32, 0.335, 0.35, 0.365, 0.375]
    m.add(tube([c + (0, -0.55 + 1.1 * i / 5, 0) for i in range(6)], rs, n=16), 'cup', mode='rigid', mask=HM, anchor=c)
    m.add(ellipsoid(c + (0, -0.55, 0), (0.31, 0.04, 0.31), nu=16, nv=4), 'cup', mask=HM, anchor=c)
    rim = [c + (0.375 * np.cos(2 * np.pi * i / 20), 0.55, 0.375 * np.sin(2 * np.pi * i / 20)) for i in range(20)]
    m.add(tube(rim, 0.03, closed=True, n=6, hints=[(np.cos(2 * np.pi * i / 20), 0, np.sin(2 * np.pi * i / 20)) for i in range(20)]), 'cup', mask=HM, anchor=c)
    m.add(ellipsoid(c + (0, 0.47, 0), (0.34, 0.03, 0.34), nu=16, nv=4), 'coffee', mask=HM, anchor=c)
    hp = [c + (out[0] * 0.36, 0.38, 0), c + (out[0] * 0.66, 0.34, 0), c + (out[0] * 0.74, 0.0, 0), c + (out[0] * 0.66, -0.34, 0), c + (out[0] * 0.34, -0.36, 0)]
    m.add(tube(spline(hp, 4), 0.055, n=6), 'cup', mask=HM, anchor=c)
    m.add(box(c + (0, 0.1, 0.372), (0.5, 0.28, 0.01), [(1.0, 0, 0), (0, 1.0, 0), (0, 0, 1.0)]), 'logo', mask=HM, anchor=c)
    return emit('acc_cup', m, {'cup': (240, 240, 236), 'coffee': (96, 62, 40), 'logo': (200, 60, 60)})
res['cup'] = cup()


# ====== tur 3 ======
def sword():
    m = Mesh(); pc, f, n, out = hand_frame(-1)
    a, l, t = basis((out[0] * 0.55, 0.45, 0.70)); ax = [l, a, t]
    A = lambda k, s=0.0: pc + a * k + l * s
    gp = [A(-0.5 + 1.05 * i / 8) for i in range(9)]
    m.add(tube(gp, [0.10, 0.125, 0.10, 0.125, 0.10, 0.125, 0.10, 0.125, 0.11], n=8), 'grip', mask=HM, anchor=pc)
    m.add(ellipsoid(A(-0.62), (0.17, 0.17, 0.17), nu=10, nv=8), 'guard', mask=HM, anchor=pc)
    gd = [A(0.62 + 0.07 * (abs(s) / 0.7) ** 2, s) for s in np.linspace(-0.7, 0.7, 9)]
    m.add(tube(gd, 0.075, n=8), 'guard', mask=HM, anchor=pc)
    for s_ in (-0.7, 0.7): m.add(ellipsoid(A(0.69, s_), (0.1, 0.1, 0.1), nu=8, nv=6), 'guard', mask=HM, anchor=pc)
    ks = [0.66, 5.4, 6.0, 6.45, 6.62]; ws = [0.40, 0.36, 0.27, 0.13, 0.01]
    secs = [[(w / 2, 0.0), (0.0, 0.032), (-w / 2, 0.0), (0.0, -0.032)] for w in ws]
    m.add(loft([A(k) for k in ks], secs, (l, t)), 'blade', mask=HM, anchor=pc)
    m.add(box(A(3.0), (0.07, 4.8, 0.07), ax), 'fuller', mask=HM, anchor=pc)
    return emit('acc_sword', m, {'blade': (206, 212, 220), 'fuller': (146, 152, 164), 'guard': (196, 160, 60), 'grip': (90, 52, 30)})
res['sword'] = sword()

def shield():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    c = pc + np.array([out[0] * 0.5, 0.3, 1.0]); ax = (np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0]))
    R = 1.5
    m.add(lathe([(0, 0.15), (0.45, 0.145), (1.0, 0.12), (1.4, 0.085), (R, 0.06), (R, -0.06), (0, -0.08)], c, ax, nu=28), 'face', mask=HM, anchor=pc)
    m.add(lathe([(0, 0.3), (0.2, 0.28), (0.36, 0.22), (0.42, 0.15), (0.42, 0.12), (0, 0.12)], c, ax, nu=18), 'boss', mask=HM, anchor=pc)
    rim = [c + (R * np.cos(2 * np.pi * i / 32), R * np.sin(2 * np.pi * i / 32), 0.0) for i in range(32)]
    m.add(tube(rim, 0.085, closed=True, n=8, hints=[(np.cos(2 * np.pi * i / 32), np.sin(2 * np.pi * i / 32), 0) for i in range(32)]), 'rim', mask=HM, anchor=pc)
    for k in range(8):
        a_ = np.pi * k / 8 + np.pi / 16
        d = np.array([np.cos(a_), np.sin(a_), 0.0]); nrm = np.array([-np.sin(a_), np.cos(a_), 0.0])
        m.add(box(c + (0, 0, 0.125), (2.6, 0.045, 0.03), [d, nrm, (0, 0, 1.0)]) if False else box(c + d * 0 + (0, 0, 0.125), (2.7, 0.04, 0.03), [d, nrm, np.array([0, 0, 1.0])]), 'plank', mask=HM, anchor=pc)
    m.add(box(c + (0, 0, -0.16), (1.1, 0.17, 0.12), [ax[0], ax[1], ax[2]]), 'strap', mask=HM, anchor=pc)
    return emit('acc_shield', m, {'face': (128, 88, 54), 'boss': (150, 154, 162), 'rim': (96, 100, 110), 'plank': (86, 56, 34), 'strap': (60, 38, 24)})
res['shield'] = shield()

def bow():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    a, l, t = basis((out[0] * 0.10, 1.0, 0.0), up=(0, 0, 1.0))
    belly = np.array([0, 0, 1.0])
    pts = [pc + a * (5.3 * u) + belly * (0.9 * (1 - u * u)) for u in np.linspace(-1, 1, 13)]
    m.add(tube(spline(pts, 4), 0.1, n=6), 'wood', mask=HM, anchor=pc)
    m.add(tube([pts[0], pts[-1]], 0.02, n=4), 'string', mask=HM, anchor=pc)
    m.add(box(pc + belly * 0.9, (0.3, 1.0, 0.3), [l, a, belly]), 'grip', mask=HM, anchor=pc)
    return emit('acc_bow', m, {'wood': (110, 72, 40), 'string': (236, 232, 220), 'grip': (60, 38, 24)})
res['bow'] = bow()

def axe():
    m = Mesh(); pc, f, n, out = hand_frame(-1)
    a, l, t = basis((out[0] * 0.30, 0.78, 0.55)); ax = (l, a, t)
    A = lambda k, s=0.0: pc + a * k + l * s
    hp = [A(-0.6 + 4.9 * i / 8) for i in range(9)]
    m.add(tube(hp, [0.12, 0.11, 0.105, 0.11, 0.115, 0.115, 0.11, 0.105, 0.1], n=8), 'wood', mask=HM, anchor=pc)
    m.add(ellipsoid(A(-0.62), (0.15, 0.2, 0.15), nu=8, nv=6), 'wood', mask=HM, anchor=pc)
    m.add(box(A(3.75), (0.3, 0.7, 0.3), ax), 'steel', mask=HM, anchor=pc)                      # yuva
    prof = [(-0.25, 0.15), (0.25, 0.15), (0.25, -0.12), (0.55, -0.5), (0.9, -1.05), (0.7, -1.22), (0.35, -1.3), (0.0, -1.33),
            (-0.35, -1.3), (-0.7, -1.22), (-0.9, -1.05), (-0.55, -0.5), (-0.25, -0.12)]
    prof = [(k, s) for (k, s) in prof]
    sp = [(s, k) for (k, s) in prof]                                                            # (l yönü, a yönü)
    inner = [(0.72 * s - 0.0, 0.72 * k) for (s, k) in sp]
    m.add(prism(sp, A(3.75), ax, 0.045), 'edge', mask=HM, anchor=pc)
    m.add(prism([(s * 0.78 - 0.08, k * 0.78) for (s, k) in sp], A(3.75), ax, 0.15), 'steel', mask=HM, anchor=pc)
    m.add(box(A(3.75, 0.28), (0.26, 0.42, 0.2), ax), 'steel', mask=HM, anchor=pc)              # arka çıkıntı
    return emit('acc_axe', m, {'wood': (120, 80, 44), 'steel': (150, 154, 162), 'edge': (216, 222, 230)})
res['axe'] = axe()

def staff():
    m = Mesh(); pc, f, n, out = hand_frame(-1)
    a = unit((out[0] * 0.05, 1.0, 0.04)); a_, l, t = basis(a); ax = [l, a, t]
    kb = (-8.3 - pc[1]) / a[1]; kt = 4.6
    M_ = 10; ks = [kb + (kt - kb) * i / (M_ - 1) for i in range(M_)]
    rs = [0.1 + 0.025 * np.sin(i * 1.3) + 0.03 * (i / (M_ - 1)) for i in range(M_)]
    m.add(tube([pc + a * k for k in ks], rs, n=8), 'wood', mask=HM, anchor=pc)
    top = pc + a * kt
    ring_ = [top + a * 0.55 + l * 0.38 * np.cos(2 * np.pi * i / 16) + a * 0.42 * np.sin(2 * np.pi * i / 16) for i in range(16)]
    m.add(tube(ring_, 0.06, closed=True, n=6), 'wood', mask=HM, anchor=pc)
    for s_ in (-1, 1): m.add(tube([top, top + a * 0.25 + l * s_ * 0.2, top + a * 0.45 + l * s_ * 0.36], 0.07, n=6), 'wood', mask=HM, anchor=pc)
    m.add(ellipsoid(top + a * 0.55, (0.27, 0.34, 0.27), axes=[l, a, t], nu=12, nv=8), 'gem', mask=HM, anchor=pc)
    m.add(box(pc + a * 0.45, (0.17, 0.1, 0.17), ax), 'trim', mask=HM, anchor=pc)
    return emit('acc_staff', m, {'wood': (100, 66, 38), 'gem': (80, 150, 220), 'trim': (180, 150, 70)})
res['staff'] = staff()

def stethoscope():
    m = Mesh(); K = 40; yb = nbase + 0.5; path, hints = [], []
    drop = 1.9
    for i in range(K):
        t = 2 * np.pi * i / K
        y = yb - drop * max(0.0, np.cos(t)) ** 3
        r = surf_r(y, t) + 0.08
        path.append((r * np.sin(t), y, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.07, closed=True, n=6, hints=hints), 'tube', mode='deform', mask=isneck | istorso)
    y0 = path[0][1]; yd = y0 - 1.0
    stem = []
    for k in range(5):
        y = y0 + (yd - y0) * k / 4; stem.append((0, y, torso_z(0, y, front=True) + 0.1))
    m.add(tube(stem, 0.07, n=6), 'tube', mode='deform', mask=istorso)
    zd = torso_z(0, yd, front=True) + 0.12
    m.add(ellipsoid((0, yd - 0.18, zd), (0.34, 0.34, 0.1), nu=12, nv=8), 'disk', mask=istorso)
    m.add(ellipsoid((0, yd - 0.18, zd + 0.06), (0.2, 0.2, 0.06), nu=10, nv=6), 'tube', mask=istorso)
    return emit('acc_stethoscope', m, {'tube': (40, 40, 46), 'disk': (196, 198, 204)})
res['stethoscope'] = stethoscope()

def medbag():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    ax = (np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0]))
    cy = pc[1] - 0.45 - 0.6; c = np.array([pc[0], cy, pc[2]])
    m.add(prism(rrect(1.9, 1.2, 0.16), c, ax, 0.8), 'case', mask=HM, anchor=pc)
    m.add(prism(rrect(1.94, 0.04, 0.01, 1), c + (0, 0.2, 0), ax, 0.84), 'seam', mask=HM, anchor=pc)
    top = cy + 0.6
    hp = [(pc[0] - 0.55, top, pc[2]), (pc[0] - 0.42, top + 0.28, pc[2]), (pc[0] - 0.2, pc[1] - 0.1, pc[2]), (pc[0] + 0.2, pc[1] - 0.1, pc[2]), (pc[0] + 0.42, top + 0.28, pc[2]), (pc[0] + 0.55, top, pc[2])]
    m.add(tube(spline(hp, 4), 0.065, n=6), 'handle', mask=HM, anchor=pc)
    m.add(box((pc[0], pc[1] - 0.1, pc[2]), (0.5, 0.2, 0.2), ax), 'grip', mask=HM, anchor=pc)
    m.add(prism(circ(0.36, 18), c + (0, -0.12, 0), ax, 0.03, z0=0.41), 'white', mask=HM, anchor=pc)
    m.add(box(c + (0, -0.12, 0.43), (0.44, 0.14, 0.03), ax), 'cross', mask=HM, anchor=pc)
    m.add(box(c + (0, -0.12, 0.43), (0.14, 0.44, 0.03), ax), 'cross', mask=HM, anchor=pc)
    for sx in (-0.55, 0.55): m.add(box(c + (sx, 0.2, 0.42), (0.14, 0.12, 0.05), ax), 'clasp', mask=HM, anchor=pc)
    return emit('acc_medbag', m, {'case': (232, 232, 236), 'seam': (190, 190, 198), 'handle': (40, 40, 46), 'grip': (60, 60, 68), 'white': (250, 250, 250), 'cross': (200, 40, 40), 'clasp': (190, 150, 60)})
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

# ====== tur 5: "Yakında" listesindeki parçalar ======
def diving():
    m = Mesh(); zf = zEye + 0.24; A = np.array([0, eyeY, zf])
    nm = H[(AX[H] < 0.14) & (Y[H] > eyeY - 0.95) & (Y[H] < eyeY - 0.35)]
    nt = nm[np.argmax(Z[nm])] if nm.size else None
    noseZ = float(Z[nt]) if nt is not None else zEye + 0.4; noseY = float(Y[nt]) if nt is not None else eyeY - 0.5
    hc = np.array([0, eyeY, (zEye + mn(Z[H], -1.0)) / 2])
    m.add(skirt(1.4, 0.64, 1.56, 0.74, zf, 'skirt', hc), 'skirt', mode='deform', mask=ishead)
    # burun cebi: burnu kuşatır, çerçevenin altından başlar, camın önüne taşmaz
    m.add(ellipsoid((0, noseY - 0.04, noseZ - 0.12), (0.30, 0.22, 0.26), nu=12, nv=8), 'skirt', mask=ishead, anchor=A)
    ring_ = [(u, eyeY + v, zf) for (u, v) in rrect(1.6, 0.78, 0.26, 5)]
    m.add(tube(ring_, 0.075, closed=True, n=6, hints=[(0, 0, 1.0)] * len(ring_)), 'frame', mask=ishead, anchor=A)
    m.add(prism(rrect(1.5, 0.68, 0.22, 5), (0, eyeY, zf), EYE3, 0.03), 'glass', mask=ishead, anchor=A)
    path, hints, cz = head_loop(eyeY + 0.13, 0.06)
    m.add(tube(path, 0.07, closed=True, n=6, hints=hints), 'strap', mode='deform', mask=ishead)
    for s in (-1, 1):
        e = loop_pt(path, cz, s, 0.78)
        m.add(rod((s * 0.78, eyeY + 0.05, zf), e, 0.07, 0.07), 'strap', mode='deform', mask=ishead)
    return emit('acc_diving', m, {'frame': (30, 110, 180), 'glass': (140, 200, 232), 'skirt': (20, 24, 30), 'strap': (24, 28, 34)})
res['diving'] = diving()

def vr():
    m = Mesh(); zf = zEye + 0.2; cz0 = zf + 0.26; A = np.array([0, eyeY, cz0])
    hc = np.array([0, eyeY, (zEye + mn(Z[H], -1.0)) / 2])
    m.add(skirt(1.5, 0.72, 1.8, 0.88, zf, 'foam', hc), 'foam', mode='deform', mask=ishead)
    m.add(prism(rrect(1.9, 0.94, 0.3, 5), (0, eyeY, cz0), EYE3, 0.5), 'body', mask=ishead, anchor=A)
    m.add(prism(rrect(1.8, 0.84, 0.26, 5), (0, eyeY, cz0), EYE3, 0.02, z0=0.255), 'plate', mask=ishead, anchor=A)
    for sx in (-0.55, 0.55): m.add(prism(circ(0.06, 10), (sx, eyeY + 0.05, cz0), EYE3, 0.02, z0=0.27), 'cam', mask=ishead, anchor=A)
    path, hints, cz = head_loop(eyeY + 0.13, 0.08)
    m.add(tube(path, 0.12, closed=True, n=6, hints=hints), 'strap', mode='deform', mask=ishead)
    for s in (-1, 1):
        e = loop_pt(path, cz, s, 0.9)
        m.add(rod((s * 0.9, eyeY + 0.05, zf + 0.05), e, 0.12, 0.12), 'strap', mode='deform', mask=ishead)
    back = np.array(path[len(path) // 2]); ry_ = back[1]                   # halkanın arka orta noktası
    zs = np.linspace(zEye - 0.15, 0.0, 6); ys = np.array([skull_top(z) for z in zs])
    ys = np.concatenate(([ys[0]], (ys[:-2] + ys[1:-1] + ys[2:]) / 3, [ys[-1]])) + 0.10      # yumuşat, yüzeyin biraz üstünde
    tp = [np.array([0, eyeY + 0.45, zf + 0.05]), np.array([0, (eyeY + 0.45 + ys[0]) / 2, (zf + zs[0]) / 2 + 0.05])]
    tp += [np.array([0, y_, z_]) for y_, z_ in zip(ys, zs)]
    for y_ in np.linspace(ys[-1] - 0.35, ry_ + 0.25, 3): tp.append(np.array([0, y_, skull_rear(y_) - 0.10]))   # ensede arkaya in
    tp.append(back)
    m.add(tube(spline(tp, 6), 0.09, n=6), 'strap', mode='deform', mask=ishead)
    return emit('acc_vr', m, {'body': (240, 242, 246), 'plate': (20, 22, 28), 'cam': (80, 84, 96), 'foam': (30, 32, 38), 'strap': (222, 226, 232)})
res['vr'] = vr()

def hoop():
    m = Mesh()
    for s in (-1, 1):
        xs = head_x(lobeY + 0.1, earZ, 0.2, 0.5) + 0.06
        c = np.array([s * xs, lobeY - 0.2, earZ])
        K = 24; path = [c + (0.3 * np.cos(2 * np.pi * i / K), 0.3 * np.sin(2 * np.pi * i / K), 0) for i in range(K)]
        m.add(tube(path, 0.04, closed=True, n=6, hints=[(np.cos(2 * np.pi * i / K), np.sin(2 * np.pi * i / K), 0) for i in range(K)]), 'gold', mask=ishead, anchor=c + (0, 0.3, 0))
    return emit('acc_hoop', m, {'gold': (222, 176, 62)})
res['hoop'] = hoop()

def tie():
    m = Mesh(); y0 = nbase - 0.2; zf = lambda y: torso_z(0, y, front=True, dx=0.4) + 0.07; MK = isneck | istorso
    for ya, yb, w in ((y0 - 0.15, y0 - 0.85, 0.30), (y0 - 0.85, y0 - 2.2, 0.54), (y0 - 2.2, y0 - 2.55, 0.36), (y0 - 2.55, y0 - 2.8, 0.16)):
        ys = np.linspace(ya, yb, 4)
        m.add(band(spline([(0, y, zf(y)) for y in ys], 3), w, 0.07), 'tie', mode='deform', mask=MK)
    for yy in (y0 - 1.1, y0 - 1.5, y0 - 1.9):
        m.add(box((0, yy, zf(yy) + 0.045), (0.5, 0.09, 0.025), EYE3), 'stripe', mask=MK, anchor=(0, yy, zf(yy)))
    m.add(ellipsoid((0, y0, zf(y0) + 0.05), (0.24, 0.2, 0.15), nu=10, nv=8), 'knot', mask=MK, anchor=(0, y0, zf(y0)))
    yn = nbase + 0.3; K = 28; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K; r = surf_r(yn, t) + 0.06
        path.append((r * np.sin(t), yn, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.06, closed=True, n=6, hints=hints), 'knot', mode='deform', mask=MK)
    return emit('acc_tie', m, {'tie': (176, 32, 44), 'stripe': (230, 200, 200), 'knot': (140, 24, 36)})
res['tie'] = tie()

def bowtie():
    m = Mesh(); yb = nbase + 0.18; zb_ = ncz + surf_r(yb, 0.0) + 0.1; c = np.array([0, yb, zb_])
    for s in (-1, 1):
        prof = [(0.06 * s, 0.07), (0.6 * s, 0.30), (0.68 * s, 0.0), (0.6 * s, -0.30), (0.06 * s, -0.07)]
        m.add(prism(prof, c, EYE3, 0.1), 'bow', mask=isneck, anchor=c)
        m.add(prism([(u * 0.8, v * 0.6) for u, v in prof], c, EYE3, 0.03, z0=0.06), 'fold', mask=isneck, anchor=c)
    m.add(ellipsoid(c + (0, 0, 0.02), (0.14, 0.14, 0.11), nu=10, nv=8), 'knot', mask=isneck, anchor=c)
    K = 28; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K; r = surf_r(yb, t) + 0.05
        path.append((r * np.sin(t), yb, ncz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.05, closed=True, n=6, hints=hints), 'knot', mode='deform', mask=isneck | istorso)
    return emit('acc_bowtie', m, {'bow': (150, 30, 54), 'fold': (118, 22, 42), 'knot': (110, 20, 38)})
res['bowtie'] = bowtie()

def ring_acc():
    m = Mesh(); fi = np.where((np.array(bone) == 'finger4-1') & (X > 0.3))[0]
    if fi.size < 4: fi = np.where((np.array(bone) == 'finger3-1') & (X > 0.3))[0]
    pc, f, n, out = hand_frame(1)
    c = P[fi].mean(0); axis = f - n * (n @ f) * 0 ; axis = axis / np.linalg.norm(axis)
    sec = fi[np.abs((P[fi] - c) @ axis) < 0.12]
    d = P[sec] - c; d = d - np.outer(d @ axis, axis)
    back = -n; u = back - axis * (back @ axis); u /= np.linalg.norm(u); v = np.cross(axis, u)
    prim, rr = ring_fit(c, axis, u, v, d, 0.13, 0.025)
    m.add(prim, 'gold', mode='deform', mask=ishand)
    top_ = c + u * (rr[0] + 0.02)
    m.add(ellipsoid(top_, (0.07, 0.07, 0.07), axes=[axis, v, u], nu=10, nv=6), 'gem', mask=ishand, anchor=c)
    m.add(ellipsoid(top_ - u * 0.02, (0.085, 0.085, 0.04), axes=[axis, v, u], nu=10, nv=6), 'gold', mask=ishand, anchor=c)
    return emit('acc_ring', m, {'gold': (222, 176, 62), 'gem': (80, 160, 235)})
res['ring'] = ring_acc()

def gloves():
    m = Mesh()
    for sgn in (-1, 1):
        wi = np.where(iswrist & (sgn * X > 0.3))[0]; wc = P[wi].mean(0)
        near = np.linalg.norm(P - wc, axis=1)
        sel = (ishand | iswrist | (isfore & (near < 0.85))) & (sgn * X > 0.3)
        idx = np.where(sel)[0]; new = {v: i for i, v in enumerate(idx)}
        cuff = lambda v: (near[v] < 0.85 and not ishand[v])
        pos = [P[v] + N[v] * (0.095 if cuff(v) else 0.05) for v in idx]
        fs = [f for f in faces if all(v in new for v in f)]
        prim = (np.array(pos), [[new[v] for v in f] for f in fs], None)
        # üçgen yön düzeltmesi: dışa bakan yüz için merkez geç
        m.add((prim[0], prim[1], [prim[0].mean(0)] * len(prim[1])), 'glove', mode='deform', mask=ishand | isfore)
        base = len(m.items) - len(idx)
        for k, v in enumerate(idx):
            if cuff(v): m.items[base + k] = (m.items[base + k][0], m.items[base + k][1], 'cuff')
    return emit('acc_gloves', m, {'glove': (52, 42, 38), 'cuff': (150, 40, 44)})
res['gloves'] = gloves()

def laptop():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    c = pc + np.array([0.12, -1.15, 0.0]); ax = (np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), np.array([1.0, 0, 0]))
    m.add(prism(rrect(3.2, 2.2, 0.14, 4), c, ax, 0.17), 'body', mask=HM, anchor=pc)
    m.add(prism(circ(0.2, 16), c, ax, 0.012, z0=0.09), 'logo', mask=HM, anchor=pc)
    m.add(prism(rrect(3.0, 0.05, 0.02, 1), c + (0, -1.0, 0), ax, 0.18), 'seam', mask=HM, anchor=pc)
    m.add(prism(rrect(0.5, 0.05, 0.02, 1), c + (0, 1.0, 0), ax, 0.18), 'seam', mask=HM, anchor=pc)
    return emit('acc_laptop', m, {'body': (198, 200, 206), 'logo': (240, 240, 244), 'seam': (120, 122, 130)})
res['laptop'] = laptop()

def umbrella():
    m = Mesh(); pc, f, n, out = hand_frame(-1)
    hk = [pc + (0, 0.05, 0.0), pc + (0, 0.5, 0.0), pc + (0, 0.82, 0.14), pc + (0, 0.95, 0.4), pc + (0, 0.82, 0.68), pc + (0, 0.55, 0.82)]
    m.add(tube(spline(hk, 4), 0.095, n=8), 'handle', mask=HM, anchor=pc)
    m.add(tube([pc + (0, -0.2, 0), pc + (0, -1.55, 0)], 0.045, n=6), 'shaft', mask=HM, anchor=pc)
    secs, path = [], []
    ys = [-1.5, -2.0, -3.0, -4.5, -6.2, -7.4, -7.9]; rs = [0.1, 0.2, 0.25, 0.23, 0.15, 0.06, 0.01]
    for y, r in zip(ys, rs):
        path.append(pc + (0, y, 0.0)); secs.append([(r * (1 + 0.14 * np.cos(8 * a)) * np.cos(a), r * (1 + 0.14 * np.cos(8 * a)) * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 16, endpoint=False)])
    m.add(loft(path, secs, (np.array([1.0, 0, 0]), np.array([0, 0, 1.0]))), 'canopy', mask=HM, anchor=pc)
    m.add(box(pc + (0, -3.6, 0), (0.54, 0.09, 0.54), EYE3), 'strap', mask=HM, anchor=pc)
    m.add(ellipsoid(pc + (0, -7.95, 0), (0.05, 0.12, 0.05), nu=8, nv=6), 'shaft', mask=HM, anchor=pc)
    return emit('acc_umbrella', m, {'handle': (90, 52, 30), 'shaft': (60, 62, 70), 'canopy': (40, 60, 120), 'strap': (30, 30, 36)})
res['umbrella'] = umbrella()

def bottle():
    m = Mesh(); pc, f, n, out = hand_frame(1)
    c = pc + np.array([0, 0.55, 0.15]); ax = (np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), np.array([0, 1.0, 0]))
    m.add(lathe([(0, -0.78), (0.3, -0.78), (0.42, -0.72), (0.43, -0.5), (0.43, 0.35), (0.38, 0.5), (0.3, 0.58)], c, ax, nu=20), 'bottle', mask=HM, anchor=pc)
    m.add(lathe([(0.31, 0.56), (0.48, 0.6), (0.48, 0.78), (0.3, 0.8)], c, ax, nu=20), 'cap', mask=HM, anchor=pc)
    m.add(lathe([(0.26, 0.78), (0.2, 0.96), (0.14, 1.12), (0.09, 1.22), (0.0, 1.25)], c, ax, nu=16), 'nipple', mask=HM, anchor=pc)
    for k in range(5):
        y = -0.5 + k * 0.17
        m.add(box(c + (0, y, 0.43), (0.18 if k % 2 == 0 else 0.1, 0.02, 0.012), EYE3), 'mark', mask=HM, anchor=pc)
    return emit('acc_bottle', m, {'bottle': (214, 232, 246), 'cap': (240, 150, 180), 'nipple': (246, 206, 130), 'mark': (90, 140, 200)})
res['bottle'] = bottle()

def handbag():
    m = Mesh(); yh = 0.2
    tsel = TR[np.abs(Y[TR] - yh) < 0.4]
    tx = mx(X[tsel], 1.7); hz = float(Z[tsel].mean())
    c = np.array([tx + 0.3, yh - 0.35, hz]); ax = (np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), np.array([1.0, 0, 0]))
    m.add(prism(rrect(1.4, 1.0, 0.2, 4), c, ax, 0.46), 'bag', mask=istorso, anchor=c)
    m.add(prism(rrect(1.44, 0.46, 0.14, 3), c + (0, 0.28, 0), ax, 0.5), 'flap', mask=istorso, anchor=c)
    m.add(prism(circ(0.07, 10), c + (0.0, 0.12, 0), ax, 0.03, z0=0.26), 'clasp', mask=istorso, anchor=c)
    pts = [(tx + 0.1, 0.7, hz)]
    for s in np.linspace(0, 1, 6):
        x = tx * 0.9 * (1 - s) - 1.2 * s; y = 0.7 + 4.8 * s
        pts.append((x, y, torso_z(x, y, True, dx=0.5) + 0.08))
    pts.append((-1.2, 5.7, ncz))
    for s in np.linspace(1, 0, 6):
        x = tx * 0.9 * (1 - s) - 1.2 * s; y = 0.7 + 4.8 * s
        pts.append((x, y, torso_z(x, y, False, dx=0.5) - 0.08))
    pts.append((tx + 0.1, 0.7, hz))
    m.add(band(spline(pts, 4), 0.3, 0.07), 'strap', mode='deform', mask=istorso | isneck)
    return emit('acc_handbag', m, {'bag': (176, 54, 74), 'flap': (146, 40, 60), 'clasp': (222, 176, 62), 'strap': (70, 40, 36)})
res['handbag'] = handbag()

def belt():
    m = Mesh(); yb = 1.25; sel = TR[np.abs(Y[TR] - yb) < 0.15]
    cz = float(Z[sel].mean()); K = 40; path, hints = [], []
    for i in range(K):
        t = 2 * np.pi * i / K; dx = X[sel]; dz = Z[sel] - cz
        th = np.arctan2(dx, dz); dd = np.abs((th - t + np.pi) % (2 * np.pi) - np.pi)
        r = float(np.hypot(dx, dz)[dd < 0.35].max()) if (dd < 0.35).any() else 1.0
        r += 0.07; path.append((r * np.sin(t), yb, cz + r * np.cos(t))); hints.append((np.sin(t), 0.0, np.cos(t)))
    m.add(tube(path, 0.09, closed=True, n=8, hints=hints), 'belt', mode='deform', mask=istorso)
    bz = path[0][2]
    m.add(prism(rrect(0.5, 0.36, 0.05, 2), (0, yb, bz + 0.05), EYE3, 0.07), 'buckle', mask=istorso, anchor=(0, yb, bz))
    m.add(prism(rrect(0.3, 0.2, 0.03, 2), (0, yb, bz + 0.05), EYE3, 0.02, z0=0.045), 'belt', mask=istorso, anchor=(0, yb, bz))
    return emit('acc_belt', m, {'belt': (60, 38, 28), 'buckle': (210, 176, 80)})
res['belt'] = belt()

# ---- önizleme: ön, yan ve kafa yakını ----
if PREV:
    from PIL import ImageDraw
    os.makedirs(PREV, exist_ok=True)
    def render(polys_list, path):
        W = 420; im = Image.new('RGB', (W * 2, 760), (60, 66, 76)); d = ImageDraw.Draw(im); SC = 38
        zc = os.environ.get('ZOOM'); ZX = ZY = 0.0
        if zc: ZX, ZY, SC = map(float, zc.split(','))
        for view in ((int(os.environ.get('ZVIEW', 0)),) if zc else (0, 1)):
            ox = (W // 2 if zc else view * W + W // 2); polys = []
            for pos, cols, fs, base in polys_list:
                for f in fs:
                    q = pos[f]; nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= (np.linalg.norm(nn) + 1e-9)
                    axis = np.array([0, 0, 1.0]) if view == 0 else np.array([1.0, 0, 0])
                    if nn @ axis < 0: nn = -nn
                    depth = (q @ axis).mean() + (0 if base else 0.01)
                    c = (cols[f].mean(0) if cols is not None else np.array([150, 140, 135])) * (0.55 + 0.45 * abs(nn @ axis))
                    pts = [(ox + ((p[0] if view == 0 else -p[2]) - ZX) * SC, (700 - (p[1] + 8.5) * SC) if not zc else 380 - (p[1] - ZY) * SC) for p in q]
                    polys.append((depth, pts, tuple(int(max(0, min(255, k))) for k in c)))
            for depth, pts, c in sorted(polys, key=lambda t: t[0]): d.polygon(pts, fill=c)
        im.save(path)
    bodyfaces = [np.array(f) for f in faces]
    for key, (pos, cols, tris) in res.items():
        render([(P, None, bodyfaces, True), (pos, cols, [np.array(t) for t in tris], False)], os.path.join(PREV, key + '.png'))
