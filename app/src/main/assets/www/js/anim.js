import * as THREE from 'three';

// Kodla üretilen hareketler. Her hareket bir "poz fonksiyonu"dur: (faz 0..1, vücut ölçüleri) -> kemik dönüşleri.
// Açılar derece. X ekseni: +X dönüşü bir uzvu GERİYE, -X dönüşü İLERİYE götürür (karakter +Z'ye bakar).
// Z ekseni: sol (+X) taraf için -Z dönüşü kolu gövdeye yaklaştırır.
const D = Math.PI / 180, TAU = Math.PI * 2;
const S = { L: 1, R: -1 };

// Dinlenme duruşunda kollar yana açık (A-poz). Doğal sarkık duruş:
function armsDown(P, amt = 30) {
  for (const k of ['L', 'R']) P['upperarm01_' + k] = [0, 0, -S[k] * amt];
}

// Dinlenme duruşunda bacaklar yana açık (A-poz); ayaklar kalça genişliğine gelsin
function legsIn(P, amt = 8) {
  for (const k of ['L', 'R']) P['upperleg01_' + k] = [0, 0, -S[k] * amt];
}

const swing = (P, bone, fwdDeg) => { const q = P[bone] || (P[bone] = [0, 0, 0]); q[0] -= fwdDeg; };
const bend = (P, bone, deg) => { const q = P[bone] || (P[bone] = [0, 0, 0]); q[0] += deg; };
const add = (P, bone, x = 0, y = 0, z = 0) => { const q = P[bone] || (P[bone] = [0, 0, 0]); q[0] += x; q[1] += y; q[2] += z; };

// Bacak pozu: f = uyluk öne açısı, ph = baldırın öne eğimi (negatif = ayak diz arkasında).
// Diz ve ayak, ayağı yere paralel tutacak şekilde ayarlanır.
const legPose = (P, k, f, ph) => {
  swing(P, 'upperleg01_' + k, f);
  bend(P, 'lowerleg01_' + k, f - ph);
  bend(P, 'foot_' + k, ph);
};

// Kalça yere göre ne kadar alçalıyor (rig ölçüsü cinsinden). Zıplama ile aynı geometri.
const hipDrop = (f, ph, m) => {
  const T = m.thigh, L = m.legLen, a = f * D, c = (f - ph) * D;
  return L - (T * Math.cos(a) + (L - T) * Math.cos(c - a));
};

// ---- hareket tanımları ----
function idle(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);                 // 4 sn'lik nefes döngüsü
  armsDown(P, 30); legsIn(P, 8);
  add(P, 'spine03', 1.2 * b); add(P, 'spine02', 0.8 * b); add(P, 'neck01', -0.6 * b);
  for (const k of ['L', 'R']) {
    add(P, 'clavicle_' + k, 0, 0, -S[k] * 1.2 * b);
    swing(P, 'upperarm01_' + k, 1.5 * Math.sin(a + (k === 'L' ? 0.5 : 0.9)));
    bend(P, 'lowerarm01_' + k, 22); add(P, 'lowerarm01_' + k, 0, -S[k] * 20, -S[k] * 2);   // önkol gövde yanında rahat
  }
  add(P, 'head', 0, 3 * Math.sin(a * 0.5), 0);               // yavaşça etrafa bakınma
  add(P, 'spine05', 0, 0, 1.2 * Math.sin(a * 0.5));          // ağırlık kayması
  return { P, y: -0.002 * m.legLen * b, x: 0.006 * m.legLen * Math.sin(a * 0.5) };
}

function gait(t, m, g) {
  const P = {}, a = t * TAU;
  armsDown(P, g.armAdd); legsIn(P, g.legIn);
  for (const k of ['L', 'R']) {
    const th = a + (k === 'L' ? 0 : Math.PI), s = g.thigh * Math.sin(th);
    swing(P, 'upperleg01_' + k, s);
    const kn = g.knee0 + g.knee * Math.pow(Math.max(0, Math.cos(th - 0.3)), 2);
    bend(P, 'lowerleg01_' + k, kn);
    bend(P, 'foot_' + k, 0.8 * (s - kn));                          // ayak yere paralel kalsın
    swing(P, 'upperarm01_' + k, -g.arm * Math.sin(th));            // kol, karşı bacakla
    swing(P, 'lowerarm01_' + k, g.elbow + g.elbowV * (1 + Math.sin(th)) / 2);
    add(P, 'lowerarm01_' + k, 0, S[k] * (g.roll || 0), -S[k] * g.inward);                // önkol gövdeye doğru
  }
  bend(P, 'spine04', g.lean); bend(P, 'spine02', g.lean * 0.5);   // öne eğim
  add(P, 'spine03', 0, g.twist * Math.sin(a), 0); add(P, 'spine01', 0, g.twist * Math.sin(a), 0);
  add(P, 'spine05', 0, -g.twist * Math.sin(a), g.sway * Math.sin(a));
  add(P, 'head', 0, -g.twist * 0.8 * Math.sin(a), 0);
  return { P, y: g.bob * m.legLen * Math.cos(2 * a), x: g.swayX * m.legLen * Math.sin(a) };
}
const walk = (t, m) => gait(t, m, { armAdd: 28, thigh: 28, knee0: 5, knee: 42, arm: 20, elbow: -22, elbowV: 22, inward: 8, roll: -20, legIn: 9,
  lean: 3, twist: 6, sway: 2, bob: -0.02, swayX: 0.012 });
const run = (t, m) => gait(t, m, { armAdd: 42, thigh: 48, knee0: 12, knee: 85, arm: 38, elbow: 50, elbowV: 10, inward: 22, roll: -40, legIn: 10,
  lean: 11, twist: 10, sway: 1.5, bob: -0.04, swayX: 0.006 });

// zıplama: çömel -> havalan -> in -> çömel (1.2 sn)
const bump = (u, c, h) => Math.abs(u - c) < h ? 0.5 * (1 + Math.cos(Math.PI * (u - c) / h)) : 0;
function jump(t, m) {
  const P = {}, u = t % 1;
  const sq = Math.max(bump(u, 0.2, 0.18), bump(u, 0.82, 0.14));
  const air = u > 0.38 && u < 0.68 ? Math.sin(Math.PI * (u - 0.38) / 0.30) : 0;
  const th = 55 * sq + 22 * air, kn = 100 * sq + 45 * air;
  armsDown(P, 30 + 40 * air); legsIn(P, 8);
  for (const k of ['L', 'R']) {
    swing(P, 'upperleg01_' + k, th); bend(P, 'lowerleg01_' + k, kn);
    bend(P, 'foot_' + k, 0.8 * (th - kn) + 25 * air);
    swing(P, 'upperarm01_' + k, -45 * sq + 100 * air);
    bend(P, 'lowerarm01_' + k, -10);
  }
  bend(P, 'spine04', 22 * sq); bend(P, 'spine02', 10 * sq); bend(P, 'neck01', -10 * sq);
  const T = m.thigh, L = m.legLen, a = th * D, c = kn * D;
  const drop = L - (T * Math.cos(a) + (L - T) * Math.cos(c - a));
  return { P, y: -drop + 0.35 * L * air };
}

// emekleme: dört ayak, çapraz el-diz (1.4 sn). Gövde öne yatar.
function crawl(t, m) {
  const P = {}, a = t * TAU, phi = 75;
  armsDown(P, 38);
  for (const k of ['L', 'R']) {
    const th = a + (k === 'L' ? 0 : Math.PI);                       // sol el ile sağ diz birlikte
    const hand = Math.sin(th), knee = Math.sin(th + Math.PI);
    add(P, 'upperarm01_' + k, -phi - 0 - 22 * hand);                // kol yere dik, ileri-geri
    bend(P, 'lowerarm01_' + k, 8 + 14 * Math.max(0, -hand));
    add(P, 'upperleg01_' + k, -phi - 20 * knee);                    // uyluk yere dik
    bend(P, 'lowerleg01_' + k, 85 + 8 * Math.max(0, knee));
  }
  bend(P, 'spine05', 0); bend(P, 'spine02', -14); bend(P, 'neck01', -30); bend(P, 'head', -22);
  add(P, 'spine03', 0, 4 * Math.sin(a), 0);
  // gövde yatışı: kök kemik öne döner; kalçayı diz yüksekliğine indirir
  const rig = m.rig, off = rig.head['upperleg01_L'].clone().sub(rig.rootPos); off.x = 0;
  const ry = off.y * Math.cos(phi * D) - off.z * Math.sin(phi * D);
  const hipY = rig.ground + m.thigh * 0.97 + 0.04 * m.legLen;
  return { P, y: hipY - ry - rig.rootPos.y + 0.01 * m.legLen * Math.cos(2 * a), x: 0.01 * m.legLen * Math.sin(a), rootRot: [phi, 0, 0] };
}

// oturma: uyluklar yatay, ayaklar yerde, kollar dizlerde (4 sn, nefes alır)
function sit(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    legPose(P, k, 90, 0);
    swing(P, 'upperarm01_' + k, 30);                                // kollar dizlerde
    add(P, 'upperarm01_' + k, 0, 0, -S[k] * 12);
    bend(P, 'lowerarm01_' + k, 50);
  }
  add(P, 'spine03', 1.0 * b); add(P, 'spine02', 0.6 * b);           // nefes
  add(P, 'head', 0, 3 * Math.sin(a * 0.5), 0);
  return { P, y: -hipDrop(90, 0, m) };
}

// çömelme (3,2 sn): iniş (eksantrik) -> alt pozisyonda kısa duruş (statik) -> kalkış (konsantrik).
// Eklem açıları yan profil çizimine göre: uyluk ~102° öne, baldır ~39° öne eğik (ayak bileği dorsifleksiyonda),
// gövde ~27° öne (baldırla yaklaşık paralel), kollar öne uzanmış ve dirsek bükülü, sırt düz.
const ease01 = x => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
function squat(t, m) {
  const P = {}, u = t % 1;
  // inme: 0..0.4, duruş: 0.4..0.6 (en çömük), kalkış: 0.6..1.0
  const s = ease01(u / 0.4) - ease01((u - 0.6) / 0.4);            // 0: ayakta, 1: en çömük
  const f = 102 * s, ph = -39 * s;
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    legPose(P, k, f, ph);
    P['upperarm01_' + k] = [0, 0, -S[k] * (30 + 40 * s)];           // kollar yanlardan içeri: eller birbirine yakın
    swing(P, 'upperarm01_' + k, 48 * s);                            // kollar öne
    bend(P, 'lowerarm01_' + k, -37 * s);                            // dirsek bükülü, önkol öne
  }
  bend(P, 'spine04', 18 * s); bend(P, 'spine02', 9 * s);           // gövde öne eğik, omurga düz
  bend(P, 'neck01', -8 * s);                                        // baş gövdeyle hizada
  return { P, y: -hipDrop(f, ph, m) };
}

// Kolu, kemiğin GERÇEK dinlenme yönüne göre "dünyada verilen yöne" çevirir.
// Böylece iskelet kolunun hangi yöne baktığına bakılmadan kol istenen yere iner.
const _qa = new THREE.Quaternion(), _dr = new THREE.Vector3(), _tr = new THREE.Vector3();
function armToWorldDir(P, k, rig, worldDir, qRootInv) {
  const up = rig.head['upperarm01_' + k], lo = rig.head['lowerarm01_' + k];
  _dr.copy(lo).sub(up).normalize();                                 // dinlenmede kolun yönü
  _tr.copy(worldDir).normalize().applyQuaternion(qRootInv);         // kök dönüşü geri alınmış hedef yön
  _qa.setFromUnitVectors(_dr, _tr);
  const e = new THREE.Euler().setFromQuaternion(_qa, 'XYZ');
  P['upperarm01_' + k] = [e.x / D, e.y / D, e.z / D];
}

// uzanma: sırt üstü, eller gövde yanında zemine yakın, bacaklar düz (4 sn, nefes alır).
// Kök kemik -90° döner; vücudun en arka noktası (minZ) zemine oturtulur.
const LIE_ROOT = [-90, 0, 0];
function lie(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);
  legsIn(P, 4);
  const qRoot = new THREE.Quaternion().setFromEuler(new THREE.Euler(LIE_ROOT[0] * D, LIE_ROOT[1] * D, LIE_ROOT[2] * D, 'XYZ'));
  const qInv = qRoot.clone().invert();
  const rig = m.rig;
  for (const k of ['L', 'R']) {
    // dünyada: kol gövde yanında, neredeyse düz, vücut boyunca ayaklara doğru
    armToWorldDir(P, k, rig, new THREE.Vector3(S[k] * 0.12, -0.22, 1), qInv);
  }
  add(P, 'spine03', 0.8 * b); add(P, 'spine02', 0.5 * b);           // nefes
  add(P, 'head', 0, 2 * Math.sin(a * 0.5), 0);
  const y = rig.ground - rig.rootPos.y - (rig.minZ - rig.rootPos.z) + 0.003 * m.legLen * b;
  return { P, y, rootRot: LIE_ROOT };
}

export const CATEGORIES = [
  { id: 'temel', name: '1. Temel hareketler' },
  { id: 'durus', name: '2. Duruşlar' },
  { id: 'elkol', name: '3. El ve kol' },
  { id: 'govde', name: '4. Gövde ve nesne' },
  { id: 'ifade', name: '5. İfade ve aktivite' },
];
// dur: döngü süresi (sn)
export const CLIPS = [
  { id: 'bekleme', name: 'Bekleme', cat: 'temel', dur: 4, fn: idle },
  { id: 'yurume', name: 'Yürüme', cat: 'temel', dur: 1.1, fn: walk },
  { id: 'kosma', name: 'Koşma', cat: 'temel', dur: 0.62, fn: run },
  { id: 'zipla', name: 'Zıplama', cat: 'temel', dur: 1.2, fn: jump },
  { id: 'emekle', name: 'Emekleme', cat: 'temel', dur: 1.4, fn: crawl },
  { id: 'oturma', name: 'Oturma', cat: 'durus', dur: 4, fn: sit },
  { id: 'comelme', name: 'Çömelme', cat: 'durus', dur: 3.2, fn: squat },
  { id: 'uzanma', name: 'Uzanma', cat: 'durus', dur: 4, fn: lie },
];

const E = new THREE.Euler(), Q = new THREE.Quaternion();
// Mevcut vücut ölçülerine göre dönen bir AnimationClip üretir.
export function buildClip(def, rig) {
  const N = 30, times = [], rot = {}, pos = [], rr = [];
  const m = { legLen: rig.legLen, thigh: rig.thigh, rig };
  for (let i = 0; i <= N; i++) {
    const t = i / N, { P, y, x, rootRot } = def.fn(t % 1, m);
    if (rootRot) { E.set(rootRot[0] * D, rootRot[1] * D, rootRot[2] * D, 'XYZ'); Q.setFromEuler(E); rr.push(Q.x, Q.y, Q.z, Q.w); }
    times.push(t * def.dur);
    pos.push(rig.rootPos.x + (x || 0), rig.rootPos.y + (y || 0), rig.rootPos.z);
    for (const name of Object.keys(P)) {
      if (!rig.byName[name]) continue;
      const [rx, ry, rz] = P[name];
      E.set(rx * D, ry * D, rz * D, 'XYZ'); Q.setFromEuler(E);
      (rot[name] || (rot[name] = [])).push(Q.x, Q.y, Q.z, Q.w);
    }
  }
  const tracks = [new THREE.VectorKeyframeTrack(rig.root.name + '.position', times, pos)];
  if (rr.length) tracks.push(new THREE.QuaternionKeyframeTrack(rig.root.name + '.quaternion', times, rr));
  for (const [n, v] of Object.entries(rot)) {
    if (v.length !== (N + 1) * 4) continue;              // her karede olmayan kemiği atla
    tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, v));
  }
  const clip = new THREE.AnimationClip(def.id, def.dur, tracks);
  return clip;
}
