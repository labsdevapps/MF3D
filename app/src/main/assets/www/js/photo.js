// Fotoğraftan yüz oranları, göz ve saç rengi (cihaz içinde MediaPipe FaceLandmarker)
let lmk = null;
async function landmarker() {
  if (lmk) return lmk;
  const { FilesetResolver, FaceLandmarker } = window.MPVision;
  const fs = await FilesetResolver.forVisionTasks('./lib/mediapipe/wasm');
  lmk = await FaceLandmarker.createFromOptions(fs, {
    baseOptions: { modelAssetPath: './lib/mediapipe/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE', numFaces: 1,
  });
  return lmk;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// oran sapmasini -100..100 araliğina cevirir (ref: ortalama oran)
const dev = (r, ref, gain = 300) => Math.round(clamp((r - ref) / ref * gain, -100, 100));
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => rej(new Error('görsel okunamadı'));
    img.src = url;
  });
}
function avgAt(ctx, x, y) {
  const d = ctx.getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return { r: r / n, g: g / n, b: b / n };
}
function eyeColor({ r, g, b }) {
  const L = (r + g + b) / 3;
  if (b > r * 1.1 && b > g) return 'blue';
  if (g > r * 1.05 && g > b) return 'green';
  if (Math.abs(r - g) < 20 && Math.abs(g - b) < 20 && L > 100) return 'gray';
  return 'brown';
}
function hairColor({ r, g, b }) {
  const L = (r + g + b) / 3;
  if (L < 50) return 'black';
  if (L > 150) return 'blond';
  if (r > g * 1.35 && r > b * 1.6) return 'red';
  if (Math.abs(r - g) < 15 && Math.abs(g - b) < 15 && L > 110) return 'gray';
  return L < 85 ? 'darkbrown' : 'brown';
}
const lumOf = c => (c.r + c.g + c.b) / 3;
const satOf = c => { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b); return mx ? (mx - mn) / mx : 0; };
const med = a => { const q = a.slice().sort((x, y) => x - y); return q[Math.floor(q.length / 2)]; };
const medColor = l => ({ r: med(l.map(c => c.r)), g: med(l.map(c => c.g)), b: med(l.map(c => c.b)) });
function patch(ctx, x, y, rad, w, h) {
  const cx = Math.round(x), cy = Math.round(y);
  if (cx - rad < 0 || cy - rad < 0 || cx + rad >= w || cy + rad >= h) return null;
  const d = ctx.getImageData(cx - rad, cy - rad, rad * 2 + 1, rad * 2 + 1).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return { r: r / n, g: g / n, b: b / n };
}
// iris: gözbebeği ile kenar arasındaki alt yarım halka (göz kapağı ve kirpik gölgesinden uzak)
function irisSamples(ctx, c, edges, w, h) {
  const R = edges.reduce((a, e) => a + dist(c, e), 0) / edges.length, out = [];
  for (let a = 25; a <= 155; a += 15) {
    const t = a * Math.PI / 180;
    const p = patch(ctx, c.x + Math.cos(t) * R * 0.62, c.y + Math.sin(t) * R * 0.62, Math.max(1, Math.round(R * 0.12)), w, h);
    if (p && lumOf(p) > 35 && lumOf(p) < 190) out.push(p);
  }
  return out;
}
function eyeFrom(ctx, P, w, h) {
  const l = irisSamples(ctx, P(468), [469, 470, 471, 472].map(P), w, h)
    .concat(irisSamples(ctx, P(473), [474, 475, 476, 477].map(P), w, h));
  if (l.length < 4) return 'brown';
  const c = medColor(l), L = lumOf(c), S = satOf(c);
  if (c.b > c.r * 1.05 && S > 0.12) return 'blue';
  if (c.g > c.r * 1.05 && c.g >= c.b && S > 0.12) return 'green';
  if (S < 0.15 && L > 90) return 'gray';
  return 'brown';
}
function hairFrom(ctx, P, fw, fh, w, h) {
  const sk = [P(50), P(280)].map(q => patch(ctx, q.x, q.y, 4, w, h)).filter(Boolean);
  const skin = sk.length ? medColor(sk) : null;
  const all = [], far = [];
  for (const fy of [0.12, 0.22, 0.32]) for (const fx of [-0.3, -0.15, 0, 0.15, 0.3]) {
    const q = patch(ctx, P(10).x + fx * fw, P(10).y - fy * fh, 4, w, h);
    if (!q) continue;
    all.push(q);
    if (!skin || Math.hypot(q.r - skin.r, q.g - skin.g, q.b - skin.b) > 45) far.push(q);
  }
  const l = far.length >= 3 ? far : all;
  if (!l.length) return 'brown';
  const c = medColor(l), L = lumOf(c), S = satOf(c);
  if (L < 55) return 'black';
  if (S < 0.15 && L > 110) return 'gray';
  if (c.r > c.g * 1.35 && c.r > c.b * 1.6 && L > 70) return 'red';
  if (L > 140) return 'blond';
  return L < 90 ? 'darkbrown' : 'brown';
}
export async function analyzePhoto(file) {
  const img = await loadImage(file);
  const w = img.naturalWidth, h = img.naturalHeight;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0);
  const res = await (await landmarker()).detect(img);
  const pts = res.faceLandmarks && res.faceLandmarks[0];
  if (!pts) throw new Error('yüz bulunamadı');
  const P = i => ({ x: pts[i].x * w, y: pts[i].y * h, z: pts[i].z });
  const fw = dist(P(234), P(454)), fh = dist(P(10), P(152));
  const eyeW = dist(P(33), P(133));
  const tilt = Math.atan2(P(33).y - P(133).y, P(33).x - P(133).x) * 180 / Math.PI;
  const face = {
    eyesize: dev(eyeW / fw, 0.25),
    eyeopen: dev(dist(P(159), P(145)) / eyeW, 0.30),
    eyedist: dev(dist(P(133), P(362)) / fw, 0.30),
    eyetilt: clamp(Math.round(tilt * 5), -100, 100),
    brow: dev(dist(P(105), P(159)) / fh, 0.15),
    nosesize: dev(dist(P(168), P(2)) / fh, 0.25),
    nosewidth: dev(dist(P(98), P(327)) / fw, 0.26),
    nosetip: 0,
    mouthw: dev(dist(P(61), P(291)) / fw, 0.40),
    lips: dev(dist(P(0), P(17)) / fh, 0.15),
    chinw: dev(dist(P(172), P(397)) / fw, 0.68),
    chinfwd: 0,
    cheek: dev(dist(P(205), P(425)) / fw, 0.80),
    ear: 0,
    forehead: dev(dist(P(10), P(168)) / fh, 0.42),
    headw: dev(fw / fh, 0.80),
  };
  // Goz rengi: sol iris merkezi (468); sac: alnin hemen ustu
  const eye = eyeFrom(ctx, P, w, h);
  const hair_color = hairFrom(ctx, P, fw, fh, w, h);
  return { face, eye, hair_color };
}
