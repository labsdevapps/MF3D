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
  const ir = P(468);
  const eye = eyeColor(avgAt(ctx, ir.x, ir.y));
  const hy = clamp(P(10).y - fh * 0.35, 3, h - 3);
  const hair_color = hairColor(avgAt(ctx, P(10).x, hy));
  return { face, eye, hair_color };
}
