import * as THREE from 'three';
import { OrbitControls } from '../lib/OrbitControls.js';
import { ageWeights, yearsFromAge } from './morph.js';
import { isMinorYears, minorAllows, minorTone, COVER_BONES } from './minor.js';
import { Rig } from './rig.js';
import { CLIPS, buildClip } from './anim.js';
import { eyeTemplate, eyeColors } from './eye.js';

const SKIN = new THREE.Color('#d9a891'), CLOTH = new THREE.Color('#4f6f9f'), WHITE = new THREE.Color(1, 1, 1);
export const JAW_MAX = 25;   // çene en çok kaç derece açılır (kaydırıcı 100)
const EYE_FIT = 0.97;   // göz küresi yarıçapı = göz çukuruna en yakın köşe uzaklığı x bu oran

export class View {
  constructor(canvas, data) {
    this.d = data;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1c2128');
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
    this.ctl = new OrbitControls(this.cam, canvas);
    this.ctl.enableDamping = false; this.ctl.enablePan = true; this.ctl.screenSpacePanning = true;
    this.ctl.minPolarAngle = 0.3; this.ctl.maxPolarAngle = 1.75;
    this.ctl.addEventListener('change', () => this.draw());
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#3a3f48', 1.1));
    const dl = new THREE.DirectionalLight('#ffffff', 1.6); dl.position.set(4, 10, 8); this.scene.add(dl);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#262c35' }));
    floor.position.y = -8.2; this.scene.add(floor);

    const g = this.geo = new THREE.BufferGeometry();
    // köşe düzeni: [gövde nExp] + [sol göz küresi] + [sağ göz küresi] + [ağız: üst/alt diş, dil, boşluk]
    const et = this.et = eyeTemplate(), mo = data.mouth, M0 = this.M0 = data.nExp + 2 * et.n, HB0 = this.HB0 = M0 + mo.n;
    const hv = data.hair.variants, big = k => hv.filter(x => x.kind === k).reduce((a, x) => Math.max(a, x.nV), 0);
    const bigT = k => hv.filter(x => x.kind === k).reduce((a, x) => Math.max(a, x.nTri), 0);
    const CLV = data.clothes.variants, bigC = k => CLV.filter(x => x.kind === k).reduce((a, x) => Math.max(a, x.nV), 0), bigCT = k => CLV.filter(x => x.kind === k).reduce((a, x) => Math.max(a, x.nTri), 0);
    const ACCK = this.ACCK = ['acc_face', 'acc_ear', 'acc_neck', 'acc_hand', 'acc_held', 'acc_weapon', 'acc_other'];   // aksesuar slotları (tools/make_acc.py)
    this.slot = { brow: HB0, lash: HB0 + big('brow'), hair: HB0 + big('brow') + big('lash'), suit: HB0 + big('brow') + big('lash') + big('hair'), shoes: HB0 + big('brow') + big('lash') + big('hair') + bigC('suit'), hat: HB0 + big('brow') + big('lash') + big('hair') + bigC('suit') + bigC('shoes'), pants: HB0 + big('brow') + big('lash') + big('hair') + bigC('suit') + bigC('shoes') + bigC('hat') };
    let NV = HB0 + big('brow') + big('lash') + big('hair') + bigC('suit') + bigC('shoes') + bigC('hat') + bigC('pants');
    for (const k of ACCK) { this.slot[k] = NV; NV += bigC(k); }
    this.NV = NV;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    const ix = new Uint32Array(data.tris.length + 2 * et.idx.length + mo.tris.length + 3 * (bigT('brow') + bigT('lash') + bigT('hair') + bigCT('suit') + bigCT('shoes') + bigCT('hat') + bigCT('pants') + ACCK.reduce((a, k) => a + bigCT(k), 0)));
    this.idxBase = data.tris.length + 2 * et.idx.length + mo.tris.length;
    ix.set(data.tris);
    for (let s = 0; s < 2; s++) for (let i = 0; i < et.idx.length; i++) ix[data.tris.length + s * et.idx.length + i] = et.idx[i] + data.nExp + s * et.n;
    for (let i = 0; i < mo.tris.length; i++) ix[data.tris.length + 2 * et.idx.length + i] = mo.tris[i] + M0;
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    const si = new Uint16Array(NV * 4), sw = new Float32Array(NV * 4);
    for (let e = 0; e < data.nExp; e++) {
      const k = data.expPos[e];
      for (let j = 0; j < 4; j++) { const w = data.skinW[k * 4 + j]; si[e * 4 + j] = w ? data.skinIdx[k * 4 + j] : 0; sw[e * 4 + j] = w / 255; }
    }
    // göz küreleri tamamen kendi göz kemiğine (eye.L / eye.R) bağlanır
    this.eyes = ['eye.L', 'eye.R'].map((nm, s) => {
      const bone = data.skel.findIndex(b => b.name === nm), head = data.skel[bone].head;
      let cx = 0, cy = 0, cz = 0;
      for (const v of head) { cx += data.basePos[v * 3]; cy += data.basePos[v * 3 + 1]; cz += data.basePos[v * 3 + 2]; }
      cx /= head.length; cy /= head.length; cz /= head.length;
      const cand = [];                         // göz çukuruna yakın (önde) gövde köşeleri
      for (let i = 0; i < data.nBody; i++) {
        const dx = data.basePos[i * 3] - cx, dy = data.basePos[i * 3 + 1] - cy, dz = data.basePos[i * 3 + 2] - cz;
        if (dz > 0 && dx * dx + dy * dy + dz * dz < 1) cand.push(i);
      }
      for (let i = 0; i < et.n; i++) { const e = data.nExp + s * et.n + i; si[e * 4] = bone; sw[e * 4] = 1; }
      return { head, cand: Uint16Array.from(cand), first: data.nExp + s * et.n };
    });
    // ağız köşeleri: çene (jaw) ve kafa (head) kemiği arasında; alt diş + dil + boşluk tabanı çeneyle iner
    const jawB = data.skel.findIndex(b => b.name === 'jaw'), headB = data.skel.findIndex(b => b.name === 'head');
    const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const CA = g.attributes.color.array;
    for (let i = 0; i < mo.n; i++) {
      const e = M0 + i, w = mo.jaws[i] / 255;
      si[e * 4] = jawB; sw[e * 4] = w; si[e * 4 + 1] = headB; sw[e * 4 + 1] = 1 - w;
      for (let c = 0; c < 3; c++) CA[e * 3 + c] = lin(mo.cols[i * 3 + c]);
    }
    this.skinBase = SKIN; this.skinTex = {}; this.mouthOpen = 0; this.sel = { brow: null, lash: null, hair: null }; this.selC = { suit: null, shoes: null, hat: null, pants: null, acc_face: null, acc_ear: null, acc_neck: null, acc_hand: null, acc_held: null, acc_weapon: null, acc_other: null }; this.hairColor = new THREE.Color('#3b2a20'); this.browColor = new THREE.Color('#3b2a20'); this.lashColor = new THREE.Color('#1a1411');
    this.hn = new Float32Array(NV * 3);
    this.mn = new Float32Array(mo.n * 3);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    this.rig = new Rig(data.skel);
    this.matSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });   // gövde: cilt dokusu
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });        // diğer parçalar: düz renk
    const uvA = new Float32Array(NV * 2); uvA.set(data.expUV.subarray(0, data.nExp * 2)); g.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
    g.addGroup(0, data.tris.length, 0); g.addGroup(data.tris.length, ix.length - data.tris.length, 1);
    this.mesh = new THREE.SkinnedMesh(g, [this.matSkin, this.mat]); this.mesh.name = 'Human3DStudio';
    this.mesh.add(this.rig.root); this.mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
    const BV = data.bodies.variants, capV = BV.reduce((a, x) => Math.max(a, x.nV), 0), capT = BV.reduce((a, x) => Math.max(a, x.nTri), 0);
    const bg = this.bodyGeo = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capV * 3), 3));
    bg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(capV * 3), 3));
    bg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(capV * 3), 3));
    bg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(capV * 2), 2));
    bg.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(capV * 4), 4));
    bg.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(capV * 4), 4));
    bg.setIndex(new THREE.BufferAttribute(new Uint32Array(capT * 3), 1));
    this.bodyMesh = new THREE.SkinnedMesh(bg, this.matSkin);
    this.bodyMesh.bind(this.rig.skeleton, new THREE.Matrix4());
    this.bodyMesh.frustumCulled = false; this.bodyMesh.visible = false; this.scene.add(this.bodyMesh);
    this.bodySel = null;

    this.tp = new Float32Array(data.nKept * 3);
    this.cur = null; this.mixer = null; this.clock = new THREE.Clock();
    this.kn = new Float32Array(data.nKept * 3);
    this.kc = new Float32Array(data.nKept);
    this.scale = 1; this.top = 0;
    // gövde köşeleri için komşuluk (normal yumuşatma)
    const nb = Array.from({ length: data.nBody }, () => new Set());
    for (let t = 0; t < data.tris.length; t += 3) {
      const a = data.expPos[data.tris[t]], b = data.expPos[data.tris[t + 1]], c = data.expPos[data.tris[t + 2]];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) if (x < data.nBody && y < data.nBody) { nb[x].add(y); nb[y].add(x); }
    }
    this.nb = nb.map(s => Uint16Array.from(s));
    this.n2 = new Float32Array(data.nKept * 3);
    // 18 yaş altı zorunlu örtü: kemik ağırlığına göre seçilen gövde köşeleri
    const coverBone = data.skel.map(b => COVER_BONES.test(b.name));
    this.mc = new Uint8Array(data.nBody);
    for (let i = 0; i < data.nBody; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) if (coverBone[data.skinIdx[i * 4 + j]]) w += data.skinW[i * 4 + j] / 255;
      this.mc[i] = w >= 0.2 ? 1 : 0;
    }
    this.minor = false; this.skinKey = null;
    this.cw = new Float32Array(data.nKept);
    addEventListener('resize', () => this.resize());
    this.resize();
  }
  resize() {
    const c = this.r.domElement, w = c.clientWidth, h = c.clientHeight;
    this.r.setSize(w, h, false); this.cam.aspect = w / h;
    this.applyInset(w, h); this.draw();
  }
  // Alttaki panelin kapladığı yüksekliği (px) ayır; model üstteki boş alana sığsın.
  setInset(px) { this.inset = px; this.resize(); }
  applyInset(w, h) {
    const inset = Math.min(this.inset || 0, h * 0.7);
    if (inset > 0) this.cam.setViewOffset(w, h, 0, inset / 2, w, h); else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }
  // Konumları güncelle, normalleri hesapla, korumalı katmanı (giysi) boya.
  update(pos, age, heightScale) {
    const d = this.d, { nKept, nBody, nExp, expPos, tris } = d;
    const minor = this.minor = isMinorYears(yearsFromAge(age));
    this.enforceMinor();
    if (minor) pos = this.flattenCovered(pos);
    // normaller (kept köşeler üzerinde, dikişlerde pürüzsüz)
    const n = this.kn; n.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = expPos[tris[t]] * 3, b = expPos[tris[t + 1]] * 3, c = expPos[tris[t + 2]] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
    }
    // boy çizgisi
    let ymin = 1e9, ymax = -1e9;
    for (let i = 0; i < nBody; i++) { const y = pos[i * 3 + 1]; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
    const H = ymax - ymin;
    // ZORUNLU ÖRTÜ: 18 yaş altında gövde her zaman kaplıdır; ekran, küçük resim ve dışa aktarma aynı geometriyi kullanır.
    const aw = ageWeights(age);
    const neckT = 0.74 * aw.baby + 0.80 * aw.child + 0.83 * (aw.young + aw.old);
    const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
    const cw = this.cw;
    for (let i = 0; i < nBody; i++) {
      cw[i] = minor && this.mc[i] ? 1 : 0;   // 18 yaş altında kapatılamayan örtü
    }
    // kaplı bölgede normaller yumuşatılır: anatomik kabartılar ışıkta belli olmasın
    for (let i = 0; i < nKept; i++) {
      const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1;
      n[i * 3] /= l; n[i * 3 + 1] /= l; n[i * 3 + 2] /= l;
    }
    let A = n, B = this.n2;
    for (let it = 0; it < 8; it++) {
      B.set(A);
      for (let i = 0; i < nBody; i++) {
        const w = cw[i]; if (w < 0.01) continue;
        const nbr = this.nb[i]; if (!nbr.length) continue;
        let x = 0, y = 0, z = 0;
        for (let j = 0; j < nbr.length; j++) { const k = nbr[j] * 3; x += A[k]; y += A[k + 1]; z += A[k + 2]; }
        const m = nbr.length;
        B[i * 3] = A[i * 3] * (1 - w) + (x / m) * w; B[i * 3 + 1] = A[i * 3 + 1] * (1 - w) + (y / m) * w; B[i * 3 + 2] = A[i * 3 + 2] * (1 - w) + (z / m) * w;
      }
      [A, B] = [B, A];
    }
    const nn = A;
    const P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, C = this.geo.attributes.color.array;
    // ölçek ve yükseklik doğrudan köşelere işlenir (ayaklar y=-8.2'de); iskelet aynı dönüşümle kurulur
    const s = heightScale, dy = -8.2 - ymin * s, tp = this.tp;
    for (let i = 0; i < nKept; i++) { tp[i * 3] = pos[i * 3] * s; tp[i * 3 + 1] = pos[i * 3 + 1] * s + dy; tp[i * 3 + 2] = pos[i * 3 + 2] * s; }
    for (let e = 0; e < nExp; e++) {
      const k = expPos[e], k3 = k * 3, e3 = e * 3;
      P[e3] = tp[k3]; P[e3 + 1] = tp[k3 + 1]; P[e3 + 2] = tp[k3 + 2];
      const l = Math.hypot(nn[k3], nn[k3 + 1], nn[k3 + 2]) || 1;
      N[e3] = nn[k3] / l; N[e3 + 1] = nn[k3 + 1] / l; N[e3 + 2] = nn[k3 + 2] / l;
      const w = k < nBody ? cw[k] : 0;
      C[e3] = this.skinBase.r + (CLOTH.r - this.skinBase.r) * w; C[e3 + 1] = this.skinBase.g + (CLOTH.g - this.skinBase.g) * w; C[e3 + 2] = this.skinBase.b + (CLOTH.b - this.skinBase.b) * w;
    }
    this.nnPrev = nn; this.fitEyes(tp); this.fitMouth(tp); this.fitHair(tp); this.fitCloth(tp); this.fitBody(tp);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = this.geo.attributes.color.needsUpdate = true;
    this.top = (ymax - ymin) * heightScale;
    this.rig.fit(tp); this.rebuild(); this.draw(); this.scheduleCover();
  }
  // Göz küreleri: merkez = göz kemiği başı, yarıçap = çukura en yakın köşe uzaklığı (göz boyutu hedefiyle birlikte büyür/küçülür)
  fitEyes(tp) {
    const P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, { et } = this;
    for (const e of this.eyes) {
      let cx = 0, cy = 0, cz = 0;
      for (const v of e.head) { cx += tp[v * 3]; cy += tp[v * 3 + 1]; cz += tp[v * 3 + 2]; }
      cx /= e.head.length; cy /= e.head.length; cz /= e.head.length;
      let m = 1e9;
      for (const i of e.cand) {
        const dx = tp[i * 3] - cx, dy = tp[i * 3 + 1] - cy, dz = tp[i * 3 + 2] - cz, q = dx * dx + dy * dy + dz * dz;
        if (q < m) m = q;
      }
      const R = Math.sqrt(m) * EYE_FIT;
      for (let i = 0; i < et.n; i++) {
        const o = (e.first + i) * 3, x = et.pos[i * 3], y = et.pos[i * 3 + 1], z = et.pos[i * 3 + 2];
        P[o] = cx + x * R; P[o + 1] = cy + y * R; P[o + 2] = cz + z * R;
        N[o] = x; N[o + 1] = y; N[o + 2] = z;
      }
    }
  }
  // Ağız: diş/dil/boşluk köşeleri = referans köşelerin ağırlıklı toplamı + ofset x ölçek (MakeHuman proxy uyumu), normaller üçgenlerden
  fitMouth(tp) {
    const mo = this.d.mouth, P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, M0 = this.M0, n = this.mn;
    const S = [0, 1, 2].map(k => { const [a, b, den] = mo.scale[k]; return Math.abs(tp[a * 3 + k] - tp[b * 3 + k]) / den; });
    const { refs, wts, offs } = mo;
    for (let i = 0; i < mo.n; i++) {
      const o = (M0 + i) * 3;
      for (let k = 0; k < 3; k++)
        P[o + k] = tp[refs[i * 3] * 3 + k] * wts[i * 3] + tp[refs[i * 3 + 1] * 3 + k] * wts[i * 3 + 1] + tp[refs[i * 3 + 2] * 3 + k] * wts[i * 3 + 2] + offs[i * 3 + k] * S[k];
    }
    n.fill(0);
    const t = mo.tris;
    for (let f = 0; f < t.length; f += 3) {
      const a = (M0 + t[f]) * 3, b = (M0 + t[f + 1]) * 3, c = (M0 + t[f + 2]) * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [t[f], t[f + 1], t[f + 2]]) { n[q * 3] += nx; n[q * 3 + 1] += ny; n[q * 3 + 2] += nz; }
    }
    for (let i = 0; i < mo.n; i++) {
      const l = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) || 1, o = (M0 + i) * 3;
      N[o] = n[i * 3] / l; N[o + 1] = n[i * 3 + 1] / l; N[o + 2] = n[i * 3 + 2] / l;
    }
  }
  // Kaş / kirpik: seçili varyant slota yazılır (konum, renk, deri ağırlığı, üçgenler)
  // Cilt dokusu: null = düz ten rengi; anahtar = skins/<anahtar>.jpg (ilk seçimde yüklenir)
  async setSkin(key) {
    this.skinKey = key;
    if (key && !this.skinTex[key]) {
      const t = await new THREE.TextureLoader().loadAsync('skins/' + key + '.jpg');
      t.colorSpace = THREE.SRGBColorSpace; this.skinTex[key] = t;
    }
    this.applySkin(); this.draw();
  }
  applySkin() {
    const key = this.skinKey, tex = !this.minor && key ? this.skinTex[key] || null : null;
    if (this.matSkin.map !== tex) { this.matSkin.map = tex; this.matSkin.needsUpdate = true; }
    this.skinBase = tex ? WHITE : this.minor ? new THREE.Color(minorTone(key)) : SKIN;
  }
  // Yaş 18 altına inince izin verilmeyen gövde, giysi ve doku kaldırılır
  enforceMinor() {
    this.applySkin();
    if (!this.minor) return;
    if (this.bodySel) this.setBody(null);
    for (const [kind, s] of Object.entries(this.selC)) if (s && !minorAllows(s)) { this.selC[kind] = null; this.writeIndex(); }
  }
  // Örtülü bölgedeki ayrıntıları geometride de düzleştirir (GLB/GLTF çıktısı dahil)
  flattenCovered(pos) {
    let A = Float32Array.from(pos), B = Float32Array.from(pos);
    for (let it = 0; it < 12; it++) {
      for (let i = 0; i < this.d.nBody; i++) {
        const nbr = this.nb[i]; if (!this.mc[i] || !nbr.length) continue;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let j = 0; j < nbr.length; j++) sum += A[nbr[j] * 3 + c];
          B[i * 3 + c] = sum / nbr.length;
        }
      }
      [A, B] = [B, A];
    }
    return A;
  }
  // Kas gövdesi (proxy): taban modelin köşelerine bağlı ayrı bir ağ; taban gövdenin üçgenleri gizlenir
  setBody(name) {
    this.bodySel = name && !this.minor ? this.d.bodies.variants.find(x => x.name === name) : null;
    this.geo.groups[0].count = this.bodySel ? 0 : this.d.tris.length;
    const bm = this.bodyGeo;
    if (!this.bodySel) { this.bodyMesh.visible = false; this.draw(); return; }
    const s = this.bodySel, B = this.d.bodies, si = bm.attributes.skinIndex.array, sw = bm.attributes.skinWeight.array, uv = bm.attributes.uv.array, ix = bm.index.array;
    for (let i = 0; i < s.nV; i++) {
      const q0 = (s.vOff + i) * 4;
      for (let q = 0; q < 4; q++) { si[i * 4 + q] = B.skidx[q0 + q]; sw[i * 4 + q] = B.skwt[q0 + q] / 255; }
      uv[i * 2] = B.uv[(s.vOff + i) * 2]; uv[i * 2 + 1] = B.uv[(s.vOff + i) * 2 + 1];
    }
    for (let i = 0; i < s.nTri * 3; i++) ix[i] = B.tris[s.tOff * 3 + i];
    bm.setDrawRange(0, s.nTri * 3);
    bm.index.needsUpdate = bm.attributes.skinIndex.needsUpdate = bm.attributes.skinWeight.needsUpdate = bm.attributes.uv.needsUpdate = true;
    this.bodyMesh.visible = true;
    if (this.tp.some(x => x)) { this.fitBody(this.tp); this.computeCover(); this.maskBody(); }
    this.draw();
  }
  fitBody(tp) {
    if (!this.bodySel) return;
    const s = this.bodySel, B = this.d.bodies, bm = this.bodyGeo, P = bm.attributes.position.array, N = bm.attributes.normal.array, C = bm.attributes.color.array, ix = bm.index.array;
    const cw = this.cw, bs = this.skinBase, d = this.d;
    const S = [0, 1, 2].map(k => { const [a, b, den] = B.scale[k]; return Math.abs(tp[a * 3 + k] - tp[b * 3 + k]) / den; });
    for (let i = 0; i < s.nV; i++) {
      const r = (s.vOff + i) * 3, o = i * 3; let w = 0;
      for (let c = 0; c < 3; c++) P[o + c] = tp[B.refs[r] * 3 + c] * B.wts[r] + tp[B.refs[r + 1] * 3 + c] * B.wts[r + 1] + tp[B.refs[r + 2] * 3 + c] * B.wts[r + 2] + B.offs[r + c] * S[c];
      for (let j = 0; j < 3; j++) if (B.refs[r + j] < d.nBody) w += B.wts[r + j] * cw[B.refs[r + j]];
      w = Math.min(1, w);
      C[o] = bs.r + (CLOTH.r - bs.r) * w; C[o + 1] = bs.g + (CLOTH.g - bs.g) * w; C[o + 2] = bs.b + (CLOTH.b - bs.b) * w;
    }
    N.fill(0, 0, s.nV * 3);
    for (let t = 0; t < s.nTri; t++) {
      const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2];
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) { N[q * 3] += nx; N[q * 3 + 1] += ny; N[q * 3 + 2] += nz; }
    }
    for (let i = 0; i < s.nV; i++) { const o = i * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
    bm.attributes.position.needsUpdate = bm.attributes.normal.needsUpdate = bm.attributes.color.needsUpdate = true;
  }
  setHair(kind, name) {
    this.sel[kind] = name ? this.d.hair.variants.find(x => x.name === name) : null;
    const g = this.geo, H = this.d.hair, d = this.d, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array;
    const headB = d.skel.findIndex(b => b.name === 'head');
    for (const k of ['brow', 'lash', 'hair']) {
      const s = this.sel[k]; if (!s) continue;
      const base = this.slot[k], col = k === 'brow' ? this.browColor : k === 'lash' ? this.lashColor : this.hairColor, C = g.attributes.color.array;
      for (let i = 0; i < s.nV; i++) {
        const e = base + i, acc = new Map();
        if (k === 'hair') {                                   // saç: tamamen kafa kemiğine, doku tonu köşe renginde
          const f = H.cols[s.vOff + i] / 128;
          si[e * 4] = headB; sw[e * 4] = 1; for (let q = 1; q < 4; q++) { si[e * 4 + q] = 0; sw[e * 4 + q] = 0; }
          C[e * 3] = Math.min(1, col.r * f); C[e * 3 + 1] = Math.min(1, col.g * f); C[e * 3 + 2] = Math.min(1, col.b * f);
          continue;
        }
        for (let j = 0; j < 3; j++) {
          const r = H.refs[(s.vOff + i) * 3 + j], w = H.wts[(s.vOff + i) * 3 + j];
          if (r >= d.nBody) continue;
          for (let q = 0; q < 4; q++) { const sw8 = d.skinW[r * 4 + q]; if (sw8) acc.set(d.skinIdx[r * 4 + q], (acc.get(d.skinIdx[r * 4 + q]) || 0) + w * sw8 / 255); }
        }
        const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = top.reduce((a, b) => a + b[1], 0) || 1;
        for (let q = 0; q < 4; q++) { si[e * 4 + q] = top[q] ? top[q][0] : 0; sw[e * 4 + q] = top[q] ? top[q][1] / tot : 0; }
        C[e * 3] = col.r; C[e * 3 + 1] = col.g; C[e * 3 + 2] = col.b;
      }
    }
    this.writeIndex();
    g.attributes.skinIndex.needsUpdate = g.attributes.skinWeight.needsUpdate = g.attributes.color.needsUpdate = true;
    if (this.tp.some(x => x)) { this.fitHair(this.tp); this.fitCloth(this.tp); this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true; }
    this.draw();
  }
  // Giysi altında kalan gövde üçgenlerini gizler. Bu giysi dosyalarında MakeHuman silme listesi (delete_verts) yok;
  // gövde giysinin altında açıkta kaldığı için hareket sırasında giysiyi delip "yırtık" gibi görünüyordu.
  // Bir gövde köşesi, kendi normali boyunca bir giysi üçgenine çarpıyorsa "örtülü" sayılır; üç köşesi de örtülü olan üçgen gizlenir.
  // P: giysi üçgenlerinin köşe konumları, QP/QN: sınanacak köşeler ve normalleri.
  coverTest(P, tris, nT, QP, QN, count, out) {
    out.fill(0);
    if (!nT) return;
    const cs = 0.5, grid = new Map(), key = (x, y, z) => ((x + 512) * 1048576) + ((y + 512) * 1024) + (z + 512);
    for (let t = 0; t < nT; t++) {
      const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      const x0 = Math.min(P[a * 3], P[b * 3], P[c * 3]), x1 = Math.max(P[a * 3], P[b * 3], P[c * 3]);
      const y0 = Math.min(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]), y1 = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]);
      const z0 = Math.min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]), z1 = Math.max(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]);
      for (let x = Math.floor(x0 / cs); x <= Math.floor(x1 / cs); x++) for (let y = Math.floor(y0 / cs); y <= Math.floor(y1 / cs); y++) for (let z = Math.floor(z0 / cs); z <= Math.floor(z1 / cs); z++) {
        const kk = key(x, y, z), g = grid.get(kk); if (g) g.push(t); else grid.set(kk, [t]);
      }
    }
    const IN = 0.1, TMAX = 0.9, seen = new Int32Array(nT).fill(-1);
    for (let i = 0; i < count; i++) {
      const l = Math.hypot(QN[i * 3], QN[i * 3 + 1], QN[i * 3 + 2]) || 1;
      const dx = QN[i * 3] / l, dy = QN[i * 3 + 1] / l, dz = QN[i * 3 + 2] / l;
      const ox = QP[i * 3] - dx * IN, oy = QP[i * 3 + 1] - dy * IN, oz = QP[i * 3 + 2] - dz * IN;
      let hit = false;
      for (let st = 0; st <= 4 && !hit; st++) {
        const tt = (TMAX + IN) * st / 4, g = grid.get(key(Math.floor((ox + dx * tt) / cs), Math.floor((oy + dy * tt) / cs), Math.floor((oz + dz * tt) / cs)));
        if (!g) continue;
        for (const t of g) {
          if (seen[t] === i) continue; seen[t] = i;
          const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
          const e1x = P[b * 3] - P[a * 3], e1y = P[b * 3 + 1] - P[a * 3 + 1], e1z = P[b * 3 + 2] - P[a * 3 + 2];
          const e2x = P[c * 3] - P[a * 3], e2y = P[c * 3 + 1] - P[a * 3 + 1], e2z = P[c * 3 + 2] - P[a * 3 + 2];
          const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
          const det = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(det) < 1e-9) continue;
          const f = 1 / det, sx = ox - P[a * 3], sy = oy - P[a * 3 + 1], sz = oz - P[a * 3 + 2];
          const u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
          const v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) continue;
          const tr = f * (e2x * qx + e2y * qy + e2z * qz);
          if (tr > 0 && tr < TMAX + IN) { hit = true; break; }
        }
      }
      if (hit) out[i] = 1;
    }
  }
  // örtülme dizilerini günceller (giysi/gövde seçimi değişince ve vücut ölçüleri durulunca çağrılır)
  computeCover() {
    const nB = this.d.nBody, CL = this.d.clothes, P = this.geo.attributes.position.array, tris = [];
    for (const k of ['suit', 'pants', 'shoes']) {
      const s = this.selC[k]; if (!s) continue;
      for (let t = 0; t < s.nTri; t += 2) for (let q = 0; q < 3; q++) tris.push(this.slot[k] + CL.tris[(s.tOff + t) * 3 + q]);
    }
    const nT = tris.length / 3;
    if (!this.cov) this.cov = new Uint8Array(nB);
    if (this.nnPrev && this.tp.some(x => x)) this.coverTest(P, tris, nT, this.tp, this.nnPrev, nB, this.cov); else this.cov.fill(0);
    if (this.bodySel) {
      const bm = this.bodyGeo, n = this.bodySel.nV;
      if (!this.covB) this.covB = new Uint8Array(bm.attributes.position.count);
      const tmp = new Uint8Array(n);
      this.coverTest(P, tris, nT, bm.attributes.position.array, bm.attributes.normal.array, n, tmp);
      this.covB.fill(0); this.covB.set(tmp);
    } else if (this.covB) this.covB.fill(0);
  }
  // vücut ölçüleri değişirken her karede değil, kaydırma durunca hesaplanır
  scheduleCover() {
    clearTimeout(this._cvT);
    this._cvT = setTimeout(() => { this.computeCover(); this.writeIndex(); this.draw(); }, 250);
  }
  // kas gövdesi (proxy) ağında örtülü üçgenleri gizler
  maskBody() {
    if (!this.bodySel) return;
    const s = this.bodySel, B = this.d.bodies, ix = this.bodyGeo.index.array, cv = this.covB;
    for (let t = 0; t < s.nTri; t++) {
      const a = B.tris[(s.tOff + t) * 3], b = B.tris[(s.tOff + t) * 3 + 1], c = B.tris[(s.tOff + t) * 3 + 2];
      if (cv && cv[a] && cv[b] && cv[c]) { ix[t * 3] = ix[t * 3 + 1] = ix[t * 3 + 2] = a; }
      else { ix[t * 3] = a; ix[t * 3 + 1] = b; ix[t * 3 + 2] = c; }
    }
    this.bodyGeo.index.needsUpdate = true;
  }
  writeIndex() {
    const g = this.geo, ix = g.index.array, H = this.d.hair, CL = this.d.clothes;
    // Secili kiyafetlerin altindaki vucut ucgenleri gizlenir (bozuk ucgen = gorunmez)
    const hid = new Set();
    for (const k of ['suit', 'shoes', 'hat', 'pants']) { const s = this.selC[k]; if (s && s.del) for (const v of s.del) hid.add(v); }
    const BT = this.d.tris, EP = this.d.expPos;
    for (let t = 0; t < BT.length; t += 3) {
      const a = BT[t], b = BT[t + 1], c = BT[t + 2];
      const cv = this.cov;
      if ((hid.size && hid.has(EP[a]) && hid.has(EP[b]) && hid.has(EP[c])) || (cv && cv[EP[a]] && cv[EP[b]] && cv[EP[c]])) { ix[t] = ix[t + 1] = ix[t + 2] = a; }
      else { ix[t] = a; ix[t + 1] = b; ix[t + 2] = c; }
    }
    this.maskBody();
    let n = this.idxBase;
    for (const k of ['brow', 'lash', 'hair']) {
      const s = this.sel[k]; if (!s) continue;
      for (let i = 0; i < s.nTri * 3; i++) ix[n++] = H.tris[s.tOff * 3 + i] + this.slot[k];
    }
    for (const k of ['suit', 'shoes', 'hat', 'pants', ...this.ACCK]) {
      const s = this.selC[k]; if (!s) continue;
      for (let i = 0; i < s.nTri * 3; i++) ix[n++] = CL.tris[s.tOff * 3 + i] + this.slot[k];
    }
    this.idxCount = n; g.setDrawRange(0, n); g.index.needsUpdate = true;
  }
  // Giysi (takım / ayakkabı): seçili varyantın köşeleri ve doku renkleri slota yazılır
  setClothColor(kind, hex) {
    this.clothTint = this.clothTint || {};
    this.clothTint[kind] = hex ? new THREE.Color(hex) : null;
    const s = this.selC[kind]; if (!s) return;
    this.writeCloth(kind, s);
    this.geo.attributes.color.needsUpdate = true;
    this.draw();
  }
  setCloth(kind, name) {
    let pick = name ? this.d.clothes.variants.find(x => x.name === name) : null;
    if (this.minor) {
      if (kind === 'suit' && !pick) return;          // 18 yaş altında takım çıkarılamaz
      if (pick && !minorAllows(pick)) return;
    }
    this.selC[kind] = pick;
    const g = this.geo;
    if (this.selC[kind]) this.writeCloth(kind, this.selC[kind]);
    this.writeIndex();
    g.attributes.skinIndex.needsUpdate = g.attributes.skinWeight.needsUpdate = g.attributes.color.needsUpdate = true;
    if (this.tp.some(x => x)) { this.fitCloth(this.tp); g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; this.computeCover(); this.writeIndex(); }
    this.draw();
  }
  writeCloth(kind, s) {
    const CL = this.d.clothes, g = this.geo, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, C = g.attributes.color.array, base = this.slot[kind];
    const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    for (let i = 0; i < s.nV; i++) {
      const e = base + i, r0 = (s.vOff + i) * 3, q0 = (s.vOff + i) * 4;
      for (let q = 0; q < 4; q++) { si[e * 4 + q] = CL.skidx[q0 + q]; sw[e * 4 + q] = CL.skwt[q0 + q] / 255; }
      const tn = this.clothTint && this.clothTint[kind];
      const L0 = tn ? 0.2126 * lin(CL.cols[r0]) + 0.7152 * lin(CL.cols[r0 + 1]) + 0.0722 * lin(CL.cols[r0 + 2]) : 0, lift = Math.min(1.5, 0.5 + 1.3 * Math.sqrt(L0));
      for (let c = 0; c < 3; c++) C[e * 3 + c] = tn ? (c === 0 ? tn.r : c === 1 ? tn.g : tn.b) * lift : lin(CL.cols[r0 + c]);
    }
  }
  // Şapka saçın üstünde durur: saç şapkayı delerse şapka merkezden dışarı doğru gerektiği kadar itilir (saç yoksa itilmez)
  pushHat(s, base) {
    const hs = this.sel.hair; if (!hs) return;
    const P = this.geo.attributes.position.array;
    let cx = 0, cz = 0, ymin = Infinity;
    for (let i = 0; i < s.nV; i++) { const o = (base + i) * 3; cx += P[o]; cz += P[o + 2]; if (P[o + 1] < ymin) ymin = P[o + 1]; }
    cx /= s.nV; cz /= s.nV;
    const cy = ymin - 0.5, hd = new Float32Array(s.nV * 4);
    for (let i = 0; i < s.nV; i++) {
      const o = (base + i) * 3, x = P[o] - cx, y = P[o + 1] - cy, z = P[o + 2] - cz, l = Math.hypot(x, y, z) || 1;
      hd[i * 4] = x / l; hd[i * 4 + 1] = y / l; hd[i * 4 + 2] = z / l; hd[i * 4 + 3] = l;
    }
    const hb = this.slot.hair, idx = [];
    for (let i = 0; i < hs.nV; i++) if (P[(hb + i) * 3 + 1] >= ymin + 0.5) idx.push(i);
    const step = Math.max(1, Math.ceil(idx.length / 900));
    let need = 0;
    for (let a = 0; a < idx.length; a += step) {
      const o = (hb + idx[a]) * 3, x = P[o] - cx, y = P[o + 1] - cy, z = P[o + 2] - cz, l = Math.hypot(x, y, z) || 1;
      let bd = -2, bj = 0;
      for (let j = 0; j < s.nV; j++) { const dt = (x * hd[j * 4] + y * hd[j * 4 + 1] + z * hd[j * 4 + 2]) / l; if (dt > bd) { bd = dt; bj = j; } }
      need = Math.max(need, l - hd[bj * 4 + 3]);
    }
    const push = Math.min(0.7, Math.max(0, need) + 0.06);
    for (let i = 0; i < s.nV; i++) { const o = (base + i) * 3; P[o] += hd[i * 4] * push; P[o + 1] += hd[i * 4 + 1] * push; P[o + 2] += hd[i * 4 + 2] * push; }
  }
  // Vücut yüzeyini üçgen tabanlı uzamsal ızgaraya alır. En yakın köşe yerine
  // en yakın üçgeni kullanmak, göğüs/kasık gibi eğimli bölgelerde yanlış normal seçimini önler.
  buildBodyGrid(tp) {
    const d = this.d, tris = d.tris, EP = d.expPos, nB = d.nBody, cell = 0.4;
    const grid = new Map();
    const key = (x, y, z) => ((x + 512) * 1048576) + ((y + 512) * 1024) + (z + 512);
    for (let t = 0; t < tris.length; t += 3) {
      const a = EP[tris[t]], b = EP[tris[t + 1]], c = EP[tris[t + 2]];
      if (a >= nB || b >= nB || c >= nB) continue;
      const x0 = Math.floor(Math.min(tp[a * 3], tp[b * 3], tp[c * 3]) / cell);
      const x1 = Math.floor(Math.max(tp[a * 3], tp[b * 3], tp[c * 3]) / cell);
      const y0 = Math.floor(Math.min(tp[a * 3 + 1], tp[b * 3 + 1], tp[c * 3 + 1]) / cell);
      const y1 = Math.floor(Math.max(tp[a * 3 + 1], tp[b * 3 + 1], tp[c * 3 + 1]) / cell);
      const z0 = Math.floor(Math.min(tp[a * 3 + 2], tp[b * 3 + 2], tp[c * 3 + 2]) / cell);
      const z1 = Math.floor(Math.max(tp[a * 3 + 2], tp[b * 3 + 2], tp[c * 3 + 2]) / cell);
      const id = t / 3;
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
        const kk = key(x, y, z), bucket = grid.get(kk);
        if (bucket) bucket.push(id); else grid.set(kk, [id]);
      }
    }
    return { grid, cell, key, tris, EP, seen: new Int32Array(tris.length / 3), stamp: 0 };
  }
  // Kumaşı vücut yüzeyinden güvenli mesafeye taşır. Düzgün üçgen yüzeyi ve
  // interpolasyonlu normal kullanılır; böylece tek bir uzak/yanlış köşe kumaşı saptırmaz.
  clearBody(tp, P, base, nV, gap = 0.16, maxPush = 0.5, surface = null) {
    const nn = this.nnPrev;
    if (!nn) return;
    const S = surface || this.buildBodyGrid(tp), { grid, cell, key, tris, EP, seen } = S;
    const maxD2 = 0.9 * 0.9;
    for (let i = 0; i < nV; i++) {
      const o = (base + i) * 3, px = P[o], py = P[o + 1], pz = P[o + 2];
      const cx = Math.floor(px / cell), cy = Math.floor(py / cell), cz = Math.floor(pz / cell);
      let bestD2 = maxD2, ba = -1, bb = -1, bc = -1, bu = 0, bv = 0, bw = 0;
      const stamp = ++S.stamp;
      // 5x5x5 hücre: 0.8 birime kadar yakın vücut yüzeylerini kaçırmaz.
      for (let ax = -2; ax <= 2; ax++) for (let ay = -2; ay <= 2; ay++) for (let az = -2; az <= 2; az++) {
        const bucket = grid.get(key(cx + ax, cy + ay, cz + az));
        if (!bucket) continue;
        for (const id of bucket) {
          if (seen[id] === stamp) continue;
          seen[id] = stamp;
          const t = id * 3, a = EP[tris[t]], b = EP[tris[t + 1]], c = EP[tris[t + 2]];
          const ax0 = tp[a * 3], ay0 = tp[a * 3 + 1], az0 = tp[a * 3 + 2];
          const bx0 = tp[b * 3], by0 = tp[b * 3 + 1], bz0 = tp[b * 3 + 2];
          const cx0 = tp[c * 3], cy0 = tp[c * 3 + 1], cz0 = tp[c * 3 + 2];
          const abx = bx0 - ax0, aby = by0 - ay0, abz = bz0 - az0;
          const acx = cx0 - ax0, acy = cy0 - ay0, acz = cz0 - az0;
          const apx = px - ax0, apy = py - ay0, apz = pz - az0;
          const d1 = abx * apx + aby * apy + abz * apz;
          const d2 = acx * apx + acy * apy + acz * apz;
          let qx, qy, qz, u, v, w;
          if (d1 <= 0 && d2 <= 0) {
            qx = ax0; qy = ay0; qz = az0; u = 1; v = 0; w = 0;
          } else {
            const bpx = px - bx0, bpy = py - by0, bpz = pz - bz0;
            const d3 = abx * bpx + aby * bpy + abz * bpz;
            const d4 = acx * bpx + acy * bpy + acz * bpz;
            if (d3 >= 0 && d4 <= d3) {
              qx = bx0; qy = by0; qz = bz0; u = 0; v = 1; w = 0;
            } else {
              const vc = d1 * d4 - d3 * d2;
              if (vc <= 0 && d1 >= 0 && d3 <= 0) {
                v = d1 / (d1 - d3); u = 1 - v; w = 0;
                qx = ax0 + abx * v; qy = ay0 + aby * v; qz = az0 + abz * v;
              } else {
                const cpx = px - cx0, cpy = py - cy0, cpz = pz - cz0;
                const d5 = abx * cpx + aby * cpy + abz * cpz;
                const d6 = acx * cpx + acy * cpy + acz * cpz;
                if (d6 >= 0 && d5 <= d6) {
                  qx = cx0; qy = cy0; qz = cz0; u = 0; v = 0; w = 1;
                } else {
                  const vb = d5 * d2 - d1 * d6;
                  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
                    w = d2 / (d2 - d6); u = 1 - w; v = 0;
                    qx = ax0 + acx * w; qy = ay0 + acy * w; qz = az0 + acz * w;
                  } else {
                    const va = d3 * d6 - d5 * d4;
                    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
                      w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - w;
                      qx = bx0 + (cx0 - bx0) * w; qy = by0 + (cy0 - by0) * w; qz = bz0 + (cz0 - bz0) * w;
                    } else {
                      const den = va + vb + vc;
                      if (Math.abs(den) < 1e-12) continue;
                      v = vb / den; w = vc / den; u = 1 - v - w;
                      qx = ax0 * u + bx0 * v + cx0 * w;
                      qy = ay0 * u + by0 * v + cy0 * w;
                      qz = az0 * u + bz0 * v + cz0 * w;
                    }
                  }
                }
              }
            }
          }
          const dx = px - qx, dy = py - qy, dz = pz - qz, dist2 = dx * dx + dy * dy + dz * dz;
          if (dist2 < bestD2) { bestD2 = dist2; ba = a; bb = b; bc = c; bu = u; bv = v; bw = w; }
        }
      }
      if (ba < 0) continue;
      let nx = nn[ba * 3] * bu + nn[bb * 3] * bv + nn[bc * 3] * bw;
      let ny = nn[ba * 3 + 1] * bu + nn[bb * 3 + 1] * bv + nn[bc * 3 + 1] * bw;
      let nz = nn[ba * 3 + 2] * bu + nn[bb * 3 + 2] * bv + nn[bc * 3 + 2] * bw;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const signed = (px - (tp[ba * 3] * bu + tp[bb * 3] * bv + tp[bc * 3] * bw)) * nx
        + (py - (tp[ba * 3 + 1] * bu + tp[bb * 3 + 1] * bv + tp[bc * 3 + 1] * bw)) * ny
        + (pz - (tp[ba * 3 + 2] * bu + tp[bb * 3 + 2] * bv + tp[bc * 3 + 2] * bw)) * nz;
      if (signed < gap) {
        const push = Math.min(gap - signed, maxPush);
        P[o] += nx * push; P[o + 1] += ny * push; P[o + 2] += nz * push;
      }
    }
  }
  fitCloth(tp) {
    const CL = this.d.clothes, P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array;
    const S = [0, 1, 2].map(k => { const [a, b, den] = CL.scale[k]; return Math.abs(tp[a * 3 + k] - tp[b * 3 + k]) / den; });
    const bodySurface = (this.selC.suit || this.selC.pants) ? this.buildBodyGrid(tp) : null;
    for (const k of ['suit', 'shoes', 'hat', 'pants', ...this.ACCK]) {
      const s = this.selC[k]; if (!s) continue;
      const base = this.slot[k];
      for (let i = 0; i < s.nV; i++) {
        const r = (s.vOff + i) * 3, o = (base + i) * 3;
        for (let c = 0; c < 3; c++) P[o + c] = tp[CL.refs[r] * 3 + c] * CL.wts[r] + tp[CL.refs[r + 1] * 3 + c] * CL.wts[r + 1] + tp[CL.refs[r + 2] * 3 + c] * CL.wts[r + 2] + CL.offs[r + c] * S[c];
      }
      if (k === 'hat') this.pushHat(s, base);
      else if (k === 'suit') this.clearBody(tp, P, base, s.nV, 0.16, 0.5, bodySurface);
      else if (k === 'pants') this.clearBody(tp, P, base, s.nV, 0.18, 0.5, bodySurface);
      // normaller: giysinin kendi üçgenlerinden (gövde normalleri bu köşelerde yok). Üçgenler her yüzey için
      // ters yönlü bir çift olarak yazılmış; normal için yalnızca çiftin ilk üçgeni kullanılır.
      N.fill(0, base * 3, (base + s.nV) * 3);
      for (let t = 0; t < s.nTri; t += 2) {
        const a = base + CL.tris[(s.tOff + t) * 3], b = base + CL.tris[(s.tOff + t) * 3 + 1], c = base + CL.tris[(s.tOff + t) * 3 + 2];
        const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
        const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const q of [a, b, c]) { N[q * 3] += nx; N[q * 3 + 1] += ny; N[q * 3 + 2] += nz; }
      }
      for (let i = 0; i < s.nV; i++) { const o = (base + i) * 3, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
    }
  }
  setHairColor(hex) { this.hairColor.set(hex); this.setHair('hair', this.sel.hair && this.sel.hair.name); }
  setBrowColor(hex) { this.browColor.set(hex); this.setHair('brow', this.sel.brow && this.sel.brow.name); }
  fitHair(tp) {
    const H = this.d.hair, P = this.geo.attributes.position.array, N = this.geo.attributes.normal.array, nn = this.nnPrev;
    if (!nn) return;
    const S = [0, 1, 2].map(k => { const [a, b, den] = H.scale[k]; return Math.abs(tp[a * 3 + k] - tp[b * 3 + k]) / den; });
    for (const k of ['brow', 'lash', 'hair']) {
      const s = this.sel[k]; if (!s) continue;
      for (let i = 0; i < s.nV; i++) {
        const r = (s.vOff + i) * 3, o = (this.slot[k] + i) * 3;
        let nx = 0, ny = 0, nz = 0;
        for (let c = 0; c < 3; c++) {
          P[o + c] = tp[H.refs[r] * 3 + c] * H.wts[r] + tp[H.refs[r + 1] * 3 + c] * H.wts[r + 1] + tp[H.refs[r + 2] * 3 + c] * H.wts[r + 2] + H.offs[r + c] * S[c];
          nx += nn[H.refs[r + c] * 3] * H.wts[r + c]; ny += nn[H.refs[r + c] * 3 + 1] * H.wts[r + c]; nz += nn[H.refs[r + c] * 3 + 2] * H.wts[r + c];
        }
        const l = Math.hypot(nx, ny, nz) || 1; N[o] = nx / l; N[o + 1] = ny / l; N[o + 2] = nz / l;
      }
    }
  }
  // Ağız açıklığı (0..1): çene kemiğini X ekseninde döndürür (hareketlerdeki çene açma ile aynı yön)
  applyJaw() {
    const j = this.rig.byName['jaw'];
    if (!j || !this.mouthOpen) return;
    j.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.mouthOpen * JAW_MAX * Math.PI / 180));
  }
  setMouth(v) {
    this.mouthOpen = v;
    if (!this.cur) { this.rig.reset(); this.applyJaw(); this.draw(); }
  }
  // Göz rengi: iris/göz akı renkleri köşe renginde (GLB'ye de yazılır)
  setEyeColor(key) {
    const C = this.geo.attributes.color, col = eyeColors(this.et, key);
    for (const e of this.eyes) C.array.set(col, e.first * 3);
    C.needsUpdate = true; this.draw();
  }
  // Hareketler: seçili hareketi mevcut vücuda göre yeniden kurar (şekil değişince çağrılır)
  rebuild() {
    this.rig.reset();
    if (this.mixer) { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mesh); this.mixer = null; }
    if (this.cur) {
      this.mixer = new THREE.AnimationMixer(this.mesh);
      this.mixer.clipAction(buildClip(CLIPS.find(c => c.id === this.cur), this.rig)).play();
      this.mixer.update(this._t || 0);
    }
    this.applyJaw();
  }
  play(id) {
    this.cur = id; this._t = 0; this.rebuild(); this.clock.getDelta();
    if (id && !this._loop) { this._loop = true; requestAnimationFrame(() => this.tick()); }
    if (!id) this.draw();
  }
  tick() {
    if (!this.cur) { this._loop = false; return; }
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this._t = (this._t || 0) + dt;
    const jaw = this.rig.byName['jaw']; if (jaw) jaw.quaternion.identity();   // hareket çeneyi sürmüyorsa birikmesin
    this.mixer.update(dt); this.applyJaw();
    this.r.render(this.scene, this.cam);
    requestAnimationFrame(() => this.tick());
  }
  focusFace() {
    const h = Math.max(this.top, 6), fy = -8.2 + h * 0.9;
    const H = this.r.domElement.clientHeight || 1, f = Math.max(0.3, (H - (this.inset || 0)) / H);
    const dist = (h * 0.14) / (f * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)));
    this.ctl.target.set(0, fy, 0);
    this.cam.position.set(0, fy + h * 0.01, dist); this.ctl.update(); this.draw();
  }
  fit() {
    const h = Math.max(this.top, 6), cy = -8.2 + h / 2;
    const H = this.r.domElement.clientHeight || 1, f = Math.max(0.3, (H - (this.inset || 0)) / H);
    const dist = (h * 0.56) / (f * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))) + 3;
    this.ctl.target.set(0, cy, 0);
    this.cam.position.set(0, cy + h * 0.05, dist); this.ctl.update(); this.draw();
  }
  // İsteğe bağlı çizim; bazı WebView/GPU'larda tek kare eksik sunulabildiği için bir kare daha çizilir.
  draw() {
    this.r.render(this.scene, this.cam);
    if (this._again) return;
    this._again = requestAnimationFrame(() => { this._again = 0; this.r.render(this.scene, this.cam); });
  }
}
