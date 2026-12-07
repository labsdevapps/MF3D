#!/usr/bin/env python3
"""Mesleki üniformaları (doktor, polis, aşçı) MakeHuman gövde ağından üretir.

Giysi = gövde köşelerinin normal yönünde kaydırılmış kopyası. Her giysi köşesi tek bir gövde köşesine
bağlıdır (.mhclo), bu yüzden gövdenin tüm ayarlarıyla (boy, kilo, cinsiyet...) birlikte şekil alır.
Renkler köşe başınadır: palette.png içindeki bir kareyi gösteren UV ile verilir.

Kullanım:  python3 tools/make_uniforms.py mh/makehuman/data
Çıktı:     tools/clothes/uniform_*/   (sonra convert_makehuman.py çalıştırılır)
"""
import sys, os, json
import numpy as np
from PIL import Image

src = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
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

# vertex normals
N = np.zeros((nB, 3))
for f in faces:
    a, b, c = P[f[0]], P[f[1]], P[f[2]]
    n = np.cross(b - a, c - a)
    for v in f: N[v] += n
N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
if N[:, 2][np.argmax(P[:, 2])] < 0: N = -N   # dışa baksın

TOP = {'spine01', 'spine02', 'spine03', 'spine04', 'breast', 'clavicle', 'shoulder01', 'upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02'}
BOT = {'spine05', 'pelvis', 'upperleg01', 'upperleg02', 'lowerleg01', 'lowerleg02'}
sel = np.array([(bone[v] in TOP and P[v, 1] < 5.95) or bone[v] in BOT for v in range(nB)])
# komşu çoğunluğuyla küçük delikleri kapat
nbr = [set() for _ in range(nB)]
for f in faces:
    for i in range(4): nbr[f[i]] |= {f[(i + 1) % 4], f[(i + 3) % 4]}
BAD = ('head', 'jaw', 'foot', 'toe', 'finger', 'metacarpal', 'wrist', 'neck', 'levator', 'oris', 'orb', 'oculi', 'ris')
for _ in range(3):
    add = [v for v in range(nB) if not sel[v] and not bone[v].startswith(BAD) and P[v, 1] < 5.9 and P[v, 1] > -7.3
           and sum(sel[u] for u in nbr[v]) >= 3]
    for v in add: sel[v] = True

def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)

def outfit(name, off_fn, col_fn, palette, keep=None, mask=None):
    S = sel if mask is None else mask
    idx = [v for v in range(nB) if S[v] and (keep is None or keep(v, *P[v], N[v]))]
    new = {v: i for i, v in enumerate(idx)}
    fs = [f for f in faces if all(v in new for v in f)]
    folder = os.path.join(HERE, 'clothes', name); os.makedirs(folder, exist_ok=True)
    pal = list(palette.values()); pidx = {k: i for i, k in enumerate(palette)}
    img = Image.new('RGB', (8, 8), (128, 128, 128))
    for i, c in enumerate(pal): img.putpixel((i % 8, i // 8), tuple(c))
    img.save(os.path.join(folder, 'palette.png'))
    rows, objv, vts = [], [], []
    for v in idx:
        x, y, z = P[v]; nrm = N[v]
        off = off_fn(v, x, y, z, nrm)
        cname = col_fn(v, x, y, z, nrm)
        if np.isscalar(off) and cname in ('pkt', 'btn'): off += 0.05      # cep / düğme hafif kabarık
        o = nrm * off if np.isscalar(off) else np.asarray(off, dtype=float)
        objv.append(P[v] + o)
        rows.append('%d %d %d 1.000000 0.000000 0.000000 %.6f %.6f %.6f' % (v, v, v, o[0], o[1], o[2]))
        k = pidx[col_fn(v, x, y, z, nrm)]
        vts.append(((k % 8 + 0.5) / 8, 1 - (k // 8 + 0.5) / 8))
    with open(os.path.join(folder, name + '.obj'), 'w') as fo:
        fo.write('# ' + name + ' (make_uniforms.py)\n')
        for p in objv: fo.write('v %.5f %.5f %.5f\n' % tuple(p))
        for t in vts: fo.write('vt %.4f %.4f\n' % t)
        for f in fs: fo.write('f ' + ' '.join('%d/%d' % (new[v] + 1, new[v] + 1) for v in f) + '\n')
    sc = [l for l in open(os.path.join(HERE, 'mouth/teeth_base/teeth_base.mhclo')) if l.split()[:1] in (['x_scale'], ['y_scale'], ['z_scale'])]
    with open(os.path.join(folder, name + '.mhclo'), 'w') as fo:
        fo.write('# Üretilmiş giysi (tools/make_uniforms.py), CC0\nname %s\nobj_file %s.obj\nmaterial %s.mhmat\nz_depth 52\n' % (name, name, name))
        fo.writelines(sc)
        fo.write('verts 0\n' + '\n'.join(rows) + '\n')
    open(os.path.join(folder, name + '.mhmat'), 'w').write('name %s\ndiffuseTexture palette.png\n' % name)
    print(name, len(idx), 'köşe', len(fs), 'dörtgen')
    return idx, fs, np.array(objv), np.array([pal[pidx[col_fn(v, *P[v], N[v])]] for v in idx])

box = lambda x, y, z, n, x0, x1, y0, y1: n[2] > 0.3 and z > 0.2 and x0 <= abs(x) <= x1 and y0 <= y <= y1
btn_line = lambda x, y, z, n, y0, y1, st: n[2] > 0.3 and z > 0.2 and abs(x) < 0.07 and y0 < y < y1 and (y % st) < st * 0.3
neck = lambda x, y, z: y > 5.45 and (x * x + (z - 0.2) ** 2) ** 0.5 < 1.15
front = lambda x, y, z, n: n[2] > 0.3 and z > 0.2
sleeve = lambda v: bone[v].startswith('lowerarm') or bone[v].startswith('upperarm')

# ---- doktor: beyaz önlük (diz üstü), altta açık mavi forma, koyu pantolon ----
DOC = {'pkt': (214, 214, 220), 'coat': (238, 238, 240), 'scrub': (120, 175, 205), 'plk': (196, 196, 202), 'trs': (52, 62, 84)}
HEM = -3.7
def doc_off(v, x, y, z, n):
    # Önceki 0.65 birimlik alt etek ofseti doktor önlüğünü çadır gibi şişiriyordu.
    # Kontrollü 0.14-0.20 boşluk: göğüs/kalça silüetini korur, gövdeye gömülmeyi azaltır.
    if y > HEM: return 0.16 + 0.04 * smooth((-0.4 - y) / 3.3) if y < -0.4 else 0.16
    return 0.14
def doc_col(v, x, y, z, n):
    if y <= HEM: return 'trs' if not (-4.35 < y < -4.2) else 'plk'
    if box(x, y, z, n, 0.55, 1.3, 3.0, 3.7) or box(x, y, z, n, 0.9, 1.7, -0.1, 0.8): return 'pkt'   # göğüs ve kalça cepleri
    if front(x, y, z, n):
        if y > 3.9 and abs(x) < 0.62 * (y - 3.9) / 1.7: return 'scrub'
        if y <= 3.9 and abs(x) < 0.22:                                   # önlük önü açık: içte forma, belden aşağı pantolon
            return 'scrub' if y > 1.2 else 'trs'
        if y <= 3.9 and abs(abs(x) - 0.22) < 0.05: return 'plk'          # önlük kenarı
    return 'coat'

# ---- polis: açık mavi gömlek, lacivert pantolon, siyah kemer, kravat, apolet ----
POL = {'shirt': (104, 144, 198), 'navy': (24, 32, 58), 'belt': (14, 14, 18), 'gold': (222, 184, 70), 'pkt': (78, 114, 168), 'btn': (196, 198, 204)}
def pol_off(v, x, y, z, n): return 0.14 if y > 1.3 else 0.17
def pol_col(v, x, y, z, n):
    if 1.0 < y < 1.5: return 'belt'
    if y <= 1.0: return 'navy'
    if neck(x, y, z): return 'navy'
    if front(x, y, z, n) and abs(x) < 0.16 and 3.3 < y: return 'navy'
    if btn_line(x, y, z, n, 1.5, 3.2, 0.8): return 'btn'
    if box(x, y, z, n, 0.45, 1.25, 2.7, 3.5) and not (0.7 < x < 1.15 and 3.1 < y < 3.6): return 'pkt'   # göğüs cepleri
    if y > 5.0 and 1.5 < abs(x) < 2.2 and n[1] > 0.7: return 'navy'                      # apolet (dar)
    if front(x, y, z, n) and 0.7 < x < 1.15 and 3.1 < y < 3.6: return 'gold'            # rozet
    return 'shirt'

# ---- aşçı: beyaz çift sıra düğmeli ceket, kırmızı boyun mendili, koyu pantolon ----
CHF = {'jkt': (245, 245, 245), 'btn': (150, 150, 156), 'red': (190, 45, 45), 'trs': (68, 68, 74)}
def chf_off(v, x, y, z, n):
    if y > -1.0: return 0.24
    return 0.17
def chf_col(v, x, y, z, n):
    if y <= -1.0: return 'trs'
    if neck(x, y, z): return 'red'
    if front(x, y, z, n) and 0.1 < y < 5.2 and abs(abs(x) - 0.5) < 0.1 and (y % 0.9) < 0.3: return 'btn'
    return 'jkt'

# ---- hemşire: kısa kollu V yakalı forma (yeşil-mavi) + bol pantolon ----
NUR = {'top': (84, 182, 172), 'trs': (70, 160, 152), 'trim': (230, 240, 240)}
def nur_keep(v, x, y, z, n):
    if (bone[v].startswith('upperarm') or bone[v].startswith('lowerarm')) and y < 4.3: return False   # kısa kol
    if front(x, y, z, n) and y > 4.3 and abs(x) < 0.6 * (y - 4.3) / 1.2: return False                  # V yaka (cilt görünür)
    return True
def nur_off(v, x, y, z, n): return 0.14 if y > 1.0 else 0.19
def nur_col(v, x, y, z, n):
    if y <= 1.0: return 'trs'
    if neck(x, y, z) and front(x, y, z, n): return 'trim'
    return 'top'

# ---- öğretmen: gri-mavi blazer, beyaz bluz, koyu pantolon ----
TCH = {'btn': (190, 190, 198), 'pkt': (74, 86, 108), 'blz': (88, 100, 124), 'blouse': (236, 236, 238), 'trs': (58, 58, 66)}
def tch_off(v, x, y, z, n): return 0.20 if y > -0.1 else 0.16
def tch_col(v, x, y, z, n):
    if y <= -0.1: return 'trs'
    if btn_line(x, y, z, n, 1.0, 2.8, 0.9): return 'btn'
    if box(x, y, z, n, 0.8, 1.6, 0.0, 0.5): return 'pkt'
    if front(x, y, z, n) and y > 3.2 and abs(x) < 0.5 * (y - 3.2) / 2.2: return 'blouse'
    return 'blz'

# ---- tamirci: mavi tulum (kadın ve erkek) ----
MEC = {'pkt': (36, 74, 124), 'cov': (46, 92, 150), 'dark': (30, 62, 112), 'zip': (200, 200, 205)}
def mec_off(v, x, y, z, n): return 0.20
def mec_col(v, x, y, z, n):
    if neck(x, y, z): return 'dark'
    if box(x, y, z, n, 0.5, 1.25, 3.0, 3.8): return 'pkt'
    if front(x, y, z, n) and abs(x) < 0.06 and y > 0.0: return 'zip'
    if 1.2 < y < 1.6: return 'dark'
    if bone[v].startswith('lowerarm') and y < 3.0: return 'dark'
    if y < -6.8: return 'dark'
    return 'cov'

# ---- inşaat işçisi: turuncu tulum, gri yansıtıcı şeritler ----
CON = {'pkt': (200, 92, 16), 'cov': (232, 112, 22), 'refl': (196, 198, 204), 'dark': (170, 78, 14)}
def con_col(v, x, y, z, n):
    if neck(x, y, z): return 'dark'
    if box(x, y, z, n, 1.0, 1.7, 0.0, 0.9): return 'pkt'
    if front(x, y, z, n) and y > 1.3 and 0.45 < abs(x) < 0.85: return 'refl'          # askı şeritleri
    if 2.3 < y < 2.7 and abs(x) < 1.9 and not sleeve(v): return 'refl'                   # göğüs bandı
    if bone[v].startswith('lowerarm') and 3.1 < y < 3.45: return 'refl'                  # kol bandı
    if -4.5 < y < -4.1: return 'refl'                                                    # bacak bandı
    if 1.2 < y < 1.6: return 'dark'
    return 'cov'

# ---- garson: beyaz gömlek, siyah yelek, siyah papyon, siyah pantolon ----
WAI = {'shirt': (244, 244, 246), 'vest': (26, 26, 30), 'trs': (30, 30, 36), 'bow': (14, 14, 16), 'btn': (170, 170, 176)}
def wai_off(v, x, y, z, n):
    if y > 1.3: return 0.13 if sleeve(v) else 0.17
    return 0.16
def wai_col(v, x, y, z, n):
    if y <= 1.3: return 'trs'
    if neck(x, y, z) and front(x, y, z, n): return 'bow'
    if sleeve(v) or y > 5.0: return 'shirt'
    if btn_line(x, y, z, n, 1.4, 3.6, 0.7): return 'btn'
    if front(x, y, z, n) and y > 3.0 and abs(x) < 0.75 * (y - 3.0) / 2.0: return 'shirt'   # yelek V açıklığı
    return 'vest'

# ---- çiftçi: kareli gömlek + kot salopet ----
FAR = {'pkt': (38, 70, 120), 'den': (52, 92, 150), 'dden': (36, 68, 116), 'red': (190, 60, 52), 'red2': (150, 38, 34), 'btn': (214, 190, 90)}
def far_off(v, x, y, z, n):
    if y <= 1.3: return 0.18
    return 0.16 if sleeve(v) else 0.2
def far_col(v, x, y, z, n):
    if y <= 1.3: return 'dden' if (-4.45 < y < -4.25) else 'den'                        # pantolon (dizde dikiş izi)
    if box(x, y, z, n, 0.0, 0.5, 2.0, 2.9): return 'pkt'
    bib = abs(x) < 1.1 and y < 3.9 and front(x, y, z, n)
    strap = 0.5 < abs(x) < 1.0 and 3.8 <= y < 5.5 and not sleeve(v) and (n[2] > 0.2 or n[2] < -0.2)
    if bib or strap:
        if front(x, y, z, n) and abs(abs(x) - 0.8) < 0.1 and 3.55 < y < 3.8: return 'btn'  # düğme
        return 'den'
    if y < 1.3 + 0.35: return 'dden'
    return 'red' if (int(np.floor(y * 2.2)) + int(np.floor((x + 10) * 2.2))) % 2 == 0 else 'red2'

# ---- sporcu: eşofman takımı (lacivert, kırmızı şerit, beyaz fermuar) ----
TRK = {'nav': (34, 48, 92), 'red': (196, 44, 48), 'wht': (232, 232, 236), 'dark': (22, 32, 66)}
def trk_off(v, x, y, z, n): return 0.16 if y > 1.3 else 0.18
def trk_col(v, x, y, z, n):
    if neck(x, y, z): return 'dark'
    if front(x, y, z, n) and abs(x) < 0.06 and y > 1.0: return 'wht'                    # fermuar
    if 1.2 < y < 1.5: return 'dark'
    if y <= 1.2 and abs(abs(x) - 1.45) < 0.12 and abs(z) < 1.4 and -6.8 < y: return 'red'   # paça yan şeridi
    if y > 1.3 and sleeve(v) and abs(abs(x) - 0) >= 0 and (n[1] > 0.55) and y > 3.9: return 'red'   # kol üstü şerit
    if y < -6.8 or bone[v].startswith('lowerarm') and y < 3.0: return 'dark'
    return 'nav'

# ---- şapkalar: kafa köşelerinden (saç çizgisi üstü) ----
HEADTOP = np.array([bone[v] == 'head' and P[v, 1] > 7.55 and not (abs(P[v, 0]) > 0.8 and P[v, 1] < 7.8) for v in range(nB)])
UP = np.array([0, 1.0, 0])
def hat_off_dome(th, front_visor=0.0):
    def f(v, x, y, z, n):
        o = n * th
        if front_visor and n[2] > 0.5 and y < 7.85 and z > 0.6:
            o = o + np.array([0, -0.12, front_visor])
        return o
    return f
# polis kepi: lacivert, siyah siperlik, siyah bant, altın rozet
CAPP = {'navy': (24, 32, 58), 'blk': (12, 12, 14), 'gold': (222, 184, 70), 'pkt': (78, 114, 168), 'btn': (196, 198, 204)}
def cap_col(v, x, y, z, n):
    if y < 7.78: return 'blk'
    if front(x, y, z, n) and abs(x) < 0.28 and 7.8 < y < 8.15: return 'gold'
    return 'navy'
# inşaat kaskı: sarı
HRD = {'yel': (245, 200, 20), 'dy': (205, 160, 10)}
def hrd_col(v, x, y, z, n): return 'dy' if abs(x) < 0.06 and y > 7.9 else 'yel'
# aşçı şapkası: beyaz, yukarı kabaran
CHP = {'wht': (248, 248, 248), 'gry': (214, 214, 218)}
def chat_off(v, x, y, z, n):
    h = smooth((y - 7.55) / 0.9)
    r = max(np.hypot(x, z - 0.2), 0.35)
    radial = np.array([x, 0, z - 0.2]) / r * (0.85 * h)
    return n * 0.22 + UP * (1.9 * h) + radial
def chat_col(v, x, y, z, n): return 'gry' if y < 7.7 else 'wht'

res = {}
res['doctor'] = outfit('uniform_doctor', doc_off, doc_col, DOC)
res['police'] = outfit('uniform_police', pol_off, pol_col, POL)
res['chef'] = outfit('uniform_chef', chf_off, chf_col, CHF)
res['nurse'] = outfit('uniform_nurse', nur_off, nur_col, NUR, nur_keep)
res['teacher'] = outfit('uniform_teacher', tch_off, tch_col, TCH)
res['mechanic'] = outfit('uniform_mechanic', mec_off, mec_col, MEC)
res['construction'] = outfit('uniform_construction', mec_off, con_col, CON)
res['waiter'] = outfit('uniform_waiter', wai_off, wai_col, WAI)
res['farmer'] = outfit('uniform_farmer', far_off, far_col, FAR)
res['tracksuit'] = outfit('uniform_tracksuit', trk_off, trk_col, TRK)
res['hat_police'] = outfit('uniform_hat_police', hat_off_dome(0.3, 0.7), cap_col, CAPP, mask=HEADTOP)
res['hat_hard'] = outfit('uniform_hat_hard', hat_off_dome(0.34, 0.45), hrd_col, HRD, mask=HEADTOP)
res['hat_chef'] = outfit('uniform_hat_chef', chat_off, chat_col, CHP, mask=HEADTOP)

# önizleme (ön ve yan, düz gölgeli)
if len(sys.argv) > 2:
    from PIL import ImageDraw
    for key, (idx, fs, pos, cols) in res.items():
        new = {v: i for i, v in enumerate(idx)}
        hat = key.startswith('hat'); SC = 150 if hat else 36; YO = 7.2 if hat else 0
        W = 420; im = Image.new('RGB', (W * 2, 700), (60, 66, 76)); d = ImageDraw.Draw(im)
        for view in (0, 1):
            ox = view * W + W // 2
            polys = []
            for f in fs:
                q = pos[[new[v] for v in f]]
                nn = np.cross(q[1] - q[0], q[2] - q[0]); nn /= (np.linalg.norm(nn) + 1e-9)
                axis = np.array([0, 0, 1.0]) if view == 0 else np.array([1.0, 0, 0])
                if nn @ axis < 0: nn = -nn
                depth = (q @ axis).mean()
                c = cols[[new[v] for v in f]].mean(0) * (0.55 + 0.45 * abs(nn @ axis))
                pts = [((ox + (p[0] if view == 0 else -p[2]) * SC), (650 if not hat else 520) - (p[1] + 8.5 - YO - (8.5 if hat else 0)) * SC) for p in q]
                polys.append((depth, pts, tuple(int(max(0, min(255, k))) for k in c)))
            for depth, pts, c in sorted(polys, key=lambda t: t[0]): d.polygon(pts, fill=c)
        im.save('/tmp/prev_%s.png' % key)
