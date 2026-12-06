import * as THREE from 'three';

// Göz küresi: kodla üretilir, doku kullanmaz (renkler köşe renginde; GLB'ye de aynen yazılır).
// Küre +Z'ye (karakterin baktığı yön) bakar: kutup = göz bebeği, halkalar = ışık/iris/göz akı.
export const EYE_COLORS = {
  brown: ['Kahverengi', '#6b4226'],
  hazel: ['Ela', '#8a6b2e'],
  amber: ['Kehribar', '#b8802a'],
  green: ['Yeşil', '#4f8f55'],
  blue: ['Mavi', '#4a86c9'],
  gray: ['Gri', '#8d99a6'],
  black: ['Siyah', '#2b1d16'],
};

const SEG = 24;
// [kutuptan açı (derece), bölge kodu]. Aynı açı iki kez yazılırsa sert kenar olur (aralarına üçgen çizilmez).
// kod: 0 gözbebeği, 1 iris iç, 2 iris orta, 3 iris dış, 4 iris çevresi (koyu halka), 5 göz akı
const RINGS = [[0, 0], [12, 0], [12, 1], [19, 2], [26, 3], [29, 4], [29, 5],
  [40, 5], [55, 5], [70, 5], [85, 5], [100, 5], [115, 5], [130, 5], [145, 5], [160, 5], [175, 5], [180, 5]];

export function eyeTemplate() {
  const n = RINGS.length * SEG;
  const pos = new Float32Array(n * 3), code = new Uint8Array(n), par = new Uint8Array(n), idx = [];
  RINGS.forEach(([deg, c], r) => {
    const th = deg * Math.PI / 180;
    for (let j = 0; j < SEG; j++) {
      const ph = j / SEG * Math.PI * 2, v = r * SEG + j;
      pos[v * 3] = Math.sin(th) * Math.cos(ph); pos[v * 3 + 1] = Math.sin(th) * Math.sin(ph); pos[v * 3 + 2] = Math.cos(th);
      code[v] = c; par[v] = j & 1;
    }
    if (r + 1 < RINGS.length && RINGS[r + 1][0] !== deg) {
      for (let j = 0; j < SEG; j++) {
        const a = r * SEG + j, b = r * SEG + (j + 1) % SEG, c2 = (r + 1) * SEG + j, d = (r + 1) * SEG + (j + 1) % SEG;
        idx.push(a, c2, b, b, c2, d);        // dışa bakan yüzler
      }
    }
  });
  return { n, pos, code, par, idx: Uint16Array.from(idx) };
}

// Seçilen iris rengine göre her köşenin rengi (r,g,b dizisi, doğrusal renk uzayı)
export function eyeColors(t, key) {
  const base = new THREE.Color((EYE_COLORS[key] || EYE_COLORS.brown)[1]);
  const tone = [
    new THREE.Color('#060606'),
    base.clone().lerp(new THREE.Color('#ffffff'), 0.18),
    base.clone(),
    base.clone().multiplyScalar(0.65),
    base.clone().multiplyScalar(0.28),
    new THREE.Color('#ece7e2'),
  ];
  const out = new Float32Array(t.n * 3);
  for (let v = 0; v < t.n; v++) {
    const c = tone[t.code[v]], k = t.code[v] >= 1 && t.code[v] <= 3 ? (t.par[v] ? 1.08 : 0.92) : 1;   // iris ışınları
    out[v * 3] = c.r * k; out[v * 3 + 1] = c.g * k; out[v * 3 + 2] = c.b * k;
  }
  return out;
}
