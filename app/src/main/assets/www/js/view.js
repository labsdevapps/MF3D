import * as THREE from 'three';
import { OrbitControls } from '../lib/OrbitControls.js';
import { ageWeights } from './morph.js';

const SKIN = new THREE.Color('#d9a891'), CLOTH = new THREE.Color('#4f6f9f');

export class View {
  constructor(canvas, data) {
    this.d = data;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1c2128');
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
    this.ctl = new OrbitControls(this.cam, canvas);
    this.ctl.enableDamping = false; this.ctl.enablePan = false;
    this.ctl.minPolarAngle = 0.3; this.ctl.maxPolarAngle = 1.75;
    this.ctl.addEventListener('change', () => this.draw());
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#3a3f48', 1.1));
    const dl = new THREE.DirectionalLight('#ffffff', 1.6); dl.position.set(4, 10, 8); this.scene.add(dl);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#262c35' }));
    floor.position.y = -8.2; this.scene.add(floor);

    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.nExp * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(data.nExp * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(data.nExp * 3), 3));
    g.setIndex(new THREE.BufferAttribute(data.tris, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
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
    // YER TUTUCU GİYSİ: her yaşta vücut kısmı kaplanır (çocuklarda kapatılamaz). Gerçek giysiler sonraki aşamada.
    const aw = ageWeights(age);
    const neckT = 0.74 * aw.baby + 0.80 * aw.child + 0.83 * (aw.young + aw.old);
    const ss = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
    const cw = this.cw;
    for (let i = 0; i < nBody; i++) {
      const t = (pos[i * 3 + 1] - ymin) / H, ax = Math.abs(pos[i * 3]) / H;
      cw[i] = ss(0.31, 0.35, t) * (1 - ss(neckT - 0.025, neckT, t)) * (1 - ss(0.215, 0.255, ax));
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
    for (let e = 0; e < nExp; e++) {
      const k = expPos[e], k3 = k * 3, e3 = e * 3;
      P[e3] = pos[k3]; P[e3 + 1] = pos[k3 + 1]; P[e3 + 2] = pos[k3 + 2];
      const l = Math.hypot(nn[k3], nn[k3 + 1], nn[k3 + 2]) || 1;
      N[e3] = nn[k3] / l; N[e3 + 1] = nn[k3 + 1] / l; N[e3 + 2] = nn[k3 + 2] / l;
      const w = k < nBody ? cw[k] : 0;
      C[e3] = SKIN.r + (CLOTH.r - SKIN.r) * w; C[e3 + 1] = SKIN.g + (CLOTH.g - SKIN.g) * w; C[e3 + 2] = SKIN.b + (CLOTH.b - SKIN.b) * w;
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = this.geo.attributes.color.needsUpdate = true;
    // ayaklar y=-8.2'de kalsın, boy ölçeği ayaklardan
    this.mesh.scale.setScalar(heightScale);
    this.mesh.position.y = -8.2 - ymin * heightScale;
    this.top = (ymax - ymin) * heightScale; this.draw();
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
