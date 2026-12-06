import * as THREE from 'three';
import { Rig } from './rig.js';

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
  legsIn(P, 8);
  add(P, 'spine03', 1.2 * b); add(P, 'spine02', 0.8 * b); add(P, 'neck01', -0.6 * b);
  for (const k of ['L', 'R']) {
    add(P, 'clavicle_' + k, 0, 0, -S[k] * 1.2 * b);
    armChain(P, k, m.rig, new THREE.Vector3(S[k] * 0.15, -1, 0.05 + 0.02 * Math.sin(a)),
      new THREE.Vector3(S[k] * 0.1, -1, 0.1), IDQ);                    // kol ve ön kol gövde yanında, dik aşağı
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
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    swing(P, 'upperleg01_' + k, th); bend(P, 'lowerleg01_' + k, kn);
    bend(P, 'foot_' + k, 0.8 * (th - kn) + 25 * air);
    // kollar yanlara açılır (air): öne/yukarı savrulmaz, eller birbirine yaklaşmaz
    const ang = (10 + 60 * air) * D;
    armChain(P, k, m.rig, new THREE.Vector3(S[k] * Math.sin(ang), -Math.cos(ang), -0.4 * sq), new THREE.Vector3(S[k] * Math.sin(ang), -Math.cos(ang), -0.4 * sq), IDQ);
  }
  bend(P, 'spine04', 22 * sq); bend(P, 'spine02', 10 * sq); bend(P, 'neck01', -10 * sq);
  const T = m.thigh, L = m.legLen, a = th * D, c = kn * D;
  const drop = L - (T * Math.cos(a) + (L - T) * Math.cos(c - a));
  return { P, y: -drop + 0.35 * L * air };
}

const CRAWL_LIFT = 0.5;
const CRAWL_FOOT = 90;
// emekleme: dört ayak, çapraz el-diz (1.4 sn). Gövde öne yatar.
function crawl(t, m) {
  const P = {}, a = t * TAU, phi = 95;
  for (const k of ['L', 'R']) {
    const th = a + (k === 'L' ? 0 : Math.PI);                       // sol el ile sağ diz birlikte
    const hand = Math.sin(th), knee = Math.sin(th + Math.PI);
    armHand(P, k, m.rig, new THREE.Vector3(S[k] * 0.12, -1, 0.1 + 0.25 * hand),
      new THREE.Vector3(S[k] * 0.1, -1, 0.05 + 0.25 * hand), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, S[k], 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(phi * D, 0, 0, 'XYZ')));
    add(P, 'upperleg01_' + k, -phi - 20 * knee);                    // uyluk yere dik
    bend(P, 'lowerleg01_' + k, 85 + 8 * Math.max(0, knee));
    bend(P, 'foot_' + k, CRAWL_FOOT);                               // ayak bileği: parmaklar zemine yatık
  }
  bend(P, 'spine05', 0); bend(P, 'spine02', -14); bend(P, 'neck01', -30); bend(P, 'head', -22);
  add(P, 'spine03', 0, 4 * Math.sin(a), 0);
  // gövde yatışı: kök kemik öne döner; kalçayı diz yüksekliğine indirir
  const rig = m.rig, off = rig.head['upperleg01_L'].clone().sub(rig.rootPos); off.x = 0;
  const ry = off.y * Math.cos(phi * D) - off.z * Math.sin(phi * D);
  const hipY = rig.ground + m.thigh * 0.97 + 0.04 * m.legLen;
  return { P, y: hipY - ry - rig.rootPos.y + 0.01 * m.legLen * Math.cos(2 * a) + CRAWL_LIFT, x: 0.01 * m.legLen * Math.sin(a), rootRot: [phi, 0, 0] };
}

// oturma: uyluklar yatay, ayaklar yerde, kollar dizlerde (4 sn, nefes alır)
function sit(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    legPose(P, k, 90, 0);
    armChain(P, k, m.rig, new THREE.Vector3(S[k] * 0.15, -1, 0.05), new THREE.Vector3(S[k] * 0.1, -0.85, 0.5), IDQ);  // kollar gövde yanında, önkol kucağa doğru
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

const eulerQ = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0] * D, e[1] * D, e[2] * D, 'XYZ'));
const IDQ = new THREE.Quaternion();

// Kolu, kemiğin GERÇEK dinlenme yönüne göre "dünyada verilen yöne" çevirir.
// Böylece iskelet kolunun hangi yöne baktığına bakılmadan kol istenen yere iner.
const _qa = new THREE.Quaternion(), _dr = new THREE.Vector3(), _tr = new THREE.Vector3();
// Kol zincirini (üst kol + ön kol) gerçek kemik yönlerine göre dünyadaki hedef yönlere döndürür.
// Dünya yönü = qRoot * qUst * qÖnkol * (dinlenme yönü). Her iki kol da ayrı hedef alır.
function armChain(P, k, rig, dirU, dirF, qRoot) {
  const up = rig.head['upperarm01_' + k], lo = rig.head['lowerarm01_' + k], wr = rig.head['wrist_' + k];
  const uR = lo.clone().sub(up).normalize(), fR = wr.clone().sub(lo).normalize();
  const qRi = qRoot.clone().invert();
  const qU = new THREE.Quaternion().setFromUnitVectors(uR, dirU.clone().normalize().applyQuaternion(qRi));
  const eU = new THREE.Euler().setFromQuaternion(qU, 'XYZ');
  P['upperarm01_' + k] = [eU.x / D, eU.y / D, eU.z / D];
  const tF = dirF.clone().normalize().applyQuaternion(qRi).applyQuaternion(qU.clone().invert());
  const qL = new THREE.Quaternion().setFromUnitVectors(fR, tF);
  const eL = new THREE.Euler().setFromQuaternion(qL, 'XYZ');
  P['lowerarm01_' + k] = [eL.x / D, eL.y / D, eL.z / D];
}

// El: önkolla birlikte, avuç içi hedef normale (N) ve parmaklar hedef yöne (H) bakacak şekilde döner.
// Avuç normali ve el yönü gerçek el kemikleri (wrist, metacarpal) ile ölçülür.
function armHand(P, k, rig, dirU, dirF, H, N, qRoot, aim = 'metacarpal2') {
  armChain(P, k, rig, dirU, dirF, qRoot);
  const Wp = qRoot.clone().multiply(eulerQ(P['upperarm01_' + k])).multiply(eulerQ(P['lowerarm01_' + k]));
  const w = rig.head['wrist_' + k];
  const hR = rig.head[aim + '_' + k].clone().sub(w).normalize();
  const nR = rig.head['metacarpal1_' + k].clone().sub(w).cross(rig.head['metacarpal4_' + k].clone().sub(w)).normalize();
  nR.sub(hR.clone().multiplyScalar(nR.dot(hR))).normalize();
  const Ht = H.clone().normalize();
  const Nt = N.clone().normalize(); Nt.sub(Ht.clone().multiplyScalar(Nt.dot(Ht))).normalize();
  const Mrest = new THREE.Matrix4().makeBasis(hR, nR, hR.clone().cross(nR));
  const Mt = new THREE.Matrix4().makeBasis(Ht, Nt, Ht.clone().cross(Nt));
  const Rdes = new THREE.Quaternion().setFromRotationMatrix(Mt.multiply(Mrest.clone().invert()));
  const qW = Wp.clone().invert().multiply(Rdes);
  const e = new THREE.Euler().setFromQuaternion(qW, 'XYZ');
  P['wrist_' + k] = [e.x / D, e.y / D, e.z / D];
}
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
    // dünyada: üst kol ve ön kol gövde yanında, yere doğru, vücut boyunca ayaklara doğru
    armChain(P, k, rig, new THREE.Vector3(S[k] * 0.12, -0.15, 1), new THREE.Vector3(S[k] * 0.12, -0.18, 1), qRoot);
  }
  add(P, 'spine03', 0.8 * b); add(P, 'spine02', 0.5 * b);           // nefes
  add(P, 'head', 0, 2 * Math.sin(a * 0.5), 0);
  const y = rig.ground - rig.rootPos.y - (rig.minZ - rig.rootPos.z) + 0.003 * m.legLen * b;
  return { P, y, rootRot: LIE_ROOT };
}


// ---- Kategori 3: el ve kol ----
// alkış: iki el önde birbirine vurur (avuçlar birbirine bakar). İki alkış/döngü, 1,6 sn.
function clap(t, m) {
  const P = {}, u = t % 1;
  legsIn(P, 8);
  const c = 0.5 + 0.5 * Math.cos(TAU * 2 * u);                     // 1: açık, 0: kapalı (alkış anı)
  for (const k of ['L', 'R']) {
    const sx = S[k];
    armHand(P, k, m.rig,
      new THREE.Vector3(sx * (0.4 * c - 0.02), -0.2, 1),               // kollar öne (açılıp kapanır)
      new THREE.Vector3(sx * (0.2 * c - 0.6), -0.05, 1),              // önkol orta hatta doğru
      new THREE.Vector3(0, 0.4, 1),                                    // parmaklar yukarı-öne
      new THREE.Vector3(k === 'R' ? -sx : sx, 0, 0),                   // sağ el bilekten 180° döndürüldü
      IDQ);
  }
  return { P, y: 0 };
}

// el sallama: sağ kol yukarıda, önkol sağa-sola sallanır (1,4 sn)
function wave(t, m) {
  const P = {}, a = t * TAU, sw = Math.sin(2 * a);
  legsIn(P, 8);
  armChain(P, 'L', m.rig, new THREE.Vector3(0.15, -1, 0.05), new THREE.Vector3(0.1, -1, 0.1), IDQ);
  const sx = S.R;
  armHand(P, 'R', m.rig,
    new THREE.Vector3(sx * 0.5, 0.6, 0.3),
    new THREE.Vector3(sx * 0.3 + 0.2 * sw, 1, 0.05),
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), IDQ);     // sağ el bilekten 180° döndürüldü
  return { P, y: 0 };
}

// parmak kıvırma: f. parmağın üç kemiği avuç içine doğru kapanır (angs: kemik başına derece)
function curl(P, k, rig, f, angs, spread = 0) {
  const H = rig.head, w = H['wrist_' + k], nm = 'finger' + f + '-';
  const nR = H['metacarpal1_' + k].clone().sub(w).cross(H['metacarpal4_' + k].clone().sub(w)).normalize();   // avuç içi normali
  const d = H[nm + '2_' + k].clone().sub(H[nm + '1_' + k]).normalize();
  const ax = nR.clone().cross(d).normalize();                            // kıvırma ekseni (parmak genişliği yönü)
  const sg = k === 'L' ? -1 : 1;                                         // sol el sağın aynası: kıvırma yönü ters
  angs.forEach((a, j) => {
    const q = new THREE.Quaternion().setFromAxisAngle(ax, -a * sg * D);
    if (j === 0 && spread) q.premultiply(new THREE.Quaternion().setFromAxisAngle(nR, spread * sg * D));   // başparmak: kıvrık parmakların yanına yatar
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
    P[nm + (j + 1) + '_' + k] = [e.x / D, e.y / D, e.z / D];
  });
}

// işaret etme: sağ kol öne uzanır, avuç aşağı, parmaklar öne (4 sn, nefes alır)
function point(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);
  legsIn(P, 8);
  armChain(P, 'L', m.rig, new THREE.Vector3(0.15, -1, 0.05), new THREE.Vector3(0.1, -1, 0.1), IDQ);
  const sx = S.R;
  armHand(P, 'R', m.rig,
    new THREE.Vector3(sx * 0.2, -0.05, 1), new THREE.Vector3(sx * 0.15, -0.05, 1),
    new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, sx, 0), IDQ, 'finger2-3');   // işaret parmağı ucu hedef yöne bakar
  curl(P, 'R', m.rig, 3, [80, 90, 60]); curl(P, 'R', m.rig, 4, [80, 90, 60]); curl(P, 'R', m.rig, 5, [85, 95, 65]);   // işaret dışındaki parmaklar kıvrık
  curl(P, 'R', m.rig, 1, [-25, 0, 0], 50);                               // başparmak işaret parmağının yanına yatar, yumruktan sarkmaz
  add(P, 'spine03', 0.8 * b);
  return { P, y: -0.002 * m.legLen * b };
}

// iki kemikli ters kinematik: sağ kol, verilen dünya hedefine (el) ulaşır; dirsek bukleme yönüne bakar
function reachDirs(rig, k, target, bendDir, S0o) {
  const S0r = rig.head['upperarm01_' + k], S0 = S0o || S0r, E0 = rig.head['lowerarm01_' + k], W0 = rig.head['wrist_' + k];
  const uL = S0r.distanceTo(E0), fL = E0.distanceTo(W0);
  const d = target.clone().sub(S0), dist = Math.min(d.length(), (uL + fL) * 0.999);
  const dn = d.clone().normalize();
  const x = (uL * uL - fL * fL + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, uL * uL - x * x));
  const pb = bendDir.clone().normalize(); pb.sub(dn.clone().multiplyScalar(pb.dot(dn))).normalize();
  const elbow = S0.clone().add(dn.clone().multiplyScalar(x)).add(pb.multiplyScalar(h));
  return { dirU: elbow.clone().sub(S0), dirF: target.clone().sub(elbow) };
}

// selam: sağ el alına, avuç öne-aşağı (4 sn, nefes alır)
function salute(t, m) {
  const P = {}, a = t * TAU, b = Math.sin(a);
  legsIn(P, 8);
  armChain(P, 'L', m.rig, new THREE.Vector3(0.15, -1, 0.05), new THREE.Vector3(0.1, -1, 0.1), IDQ);
  const sx = S.R, rig = m.rig;
  const Hd = rig.head, u = Hd['head'].distanceTo(Hd['eye_R']) / 1.16;   // baş ölçüsü (yetişkin = 1)
  // orta parmak ucu sağ kaşın dış ucuna değer; el kafanın DIŞINDA kalır
  const tip = Hd['eye_R'].clone().add(new THREE.Vector3(sx * 0.5 * u, 0.4 * u, 0.1 * u));
  const hl = Hd['wrist_R'].distanceTo(Hd['finger3-3_R']) + 0.2 * Hd['finger3-2_R'].distanceTo(Hd['finger3-3_R']);
  const dirH = new THREE.Vector3(-sx * 0.8, 0.6, 0.1).normalize();   // parmaklar içe-yukarı, ön koldan devam eder
  const { dirU, dirF } = reachDirs(rig, 'R', tip.clone().sub(dirH.clone().multiplyScalar(hl)), new THREE.Vector3(sx, -0.2, 0.3));  // dirsek omuz hizasında yana
  armHand(P, 'R', rig, dirU, dirF, dirH, new THREE.Vector3(0, -1, 0.3), IDQ, 'finger3-3');  // avuç aşağı-öne
  // parmaklar birbirine yakın: işaret ve serçe ters yönde kapanır (yelpaze açısı azalır)
  const FC = [1, 0.33, -0.33, -1];
  ['finger2-1_R', 'finger3-1_R', 'finger4-1_R', 'finger5-1_R'].forEach((f, j) => { P[f] = [12 * FC[j], 0, 0]; });
  add(P, 'spine03', 0.8 * b);
  return { P, y: -0.002 * m.legLen * b };
}

// ---- Kategori 4: gövde ve nesne ----
// Gövde eğimi: toplam derece (+ öne, - arkaya) omurgaya paylaştırılır; kolların dünya yönü için kök dönüşünü döndürür.
const SPINE_W = [['spine01', 0.15], ['spine02', 0.25], ['spine03', 0.25], ['spine04', 0.2], ['spine05', 0.15]];
function lean(P, deg) {
  for (const [n, w] of SPINE_W) bend(P, n, deg * w);
  return eulerQ([deg, 0, 0]);
}
const armLen = (rig, k) => rig.head['upperarm01_' + k].distanceTo(rig.head['lowerarm01_' + k]) + rig.head['lowerarm01_' + k].distanceTo(rig.head['wrist_' + k]);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// parmakları avuç içine kapat (g: 0 açık .. 1 tam yumruk); başparmak dokunulmaz
const grip = (P, k, rig, g) => { for (const f of [2, 3, 4, 5]) curl(P, k, rig, f, [75 * g, 85 * g, 60 * g]); };

// eğilme (3,2 sn): bacaklar hafif bükülü, gövde öne ~75° eğilir, kollar yere doğru sarkar, sonra doğrulur
function bendOver(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01(u / 0.4) - ease01((u - 0.6) / 0.4);
  const f = 14 * s, ph = -8 * s;
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, f, ph);
  const T = 75 * s, qR = lean(P, T);
  bend(P, 'neck01', -0.2 * T); bend(P, 'head', -0.1 * T);   // baş tamamen yere dönmez
  for (const k of ['L', 'R'])
    armChain(P, k, rig, V3(S[k] * 0.12, -1, 0.05), V3(S[k] * 0.1, -1, 0.1), qR);   // kollar dünyada dik aşağı sarkar
  return { P, y: -hipDrop(f, ph, m) };
}

// uzanıp alma (3,6 sn): sağ kol öne-yukarı uzanır, el kapanır (kavrama), nesne göğüs önüne çekilir, bırakılır
function reachGrab(t, m) {
  const P = {}, u = t % 1, rig = m.rig, k = 'R', sx = S.R;
  legsIn(P, 8);
  const e = (a, b) => ease01((u - a) / (b - a));
  const wReach = e(0, 0.3) - e(0.45, 0.75) * 1;       // 1: tam uzanmış
  const wCarry = e(0.45, 0.75) - e(0.8, 1);           // 1: göğüs önünde
  const g = e(0.3, 0.42) - e(0.82, 0.95);             // kavrama
  const qR = lean(P, 14 * Math.max(0, wReach) + 4 * Math.max(0, wCarry));
  armChain(P, 'L', rig, V3(0.15, -1, 0.05), V3(0.1, -1, 0.1), qR);
  const Lh = armLen(rig, k), S0 = rig.head['upperarm01_' + k];
  const reachT = S0.clone().add(V3(-sx * 0.02 * Lh, 0.22 * Lh, 0.95 * Lh));
  const carryT = S0.clone().add(V3(-sx * 0.30 * Lh, -0.30 * Lh, 0.50 * Lh));
  const restT = S0.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
  const tgt = restT.clone().lerp(reachT, Math.max(0, wReach)).lerp(carryT, Math.max(0, wCarry));
  const { dirU, dirF } = reachDirs(rig, k, tgt, V3(sx * 0.4, -0.8, 0));
  const H = V3(-sx * 0.2, -1, 0.1).lerp(V3(0, 0.15, 1), Math.max(0, wReach)).lerp(V3(-sx * 0.6, 0.5, 0.7), Math.max(0, wCarry));
  const N = V3(-sx, 0, 0).lerp(V3(0, -1, 0), Math.max(0, wReach)).lerp(V3(-sx * 0.8, 0.6, 0), Math.max(0, wCarry));
  armHand(P, k, rig, dirU, dirF, H, N, qR, 'finger3-3');
  grip(P, k, rig, 0.75 * Math.max(0, g));
  return { P, y: 0 };
}

// itme (2,4 sn): iki el önde dirsekten açılır, avuçlar ileri; gövde öne yaslanır, sol bacak önde, sağ bacak arkada
function push(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01(u / 0.45) - ease01((u - 0.6) / 0.4);
  const fF = 25 * s, phF = -10 * s;
  legsIn(P, 8);
  legPose(P, 'L', fF, phF);                                 // ön bacak dizden bükülü
  legPose(P, 'R', -18 * s, -18 * s);                        // arka bacak düz, geriye gerilir
  const qR = lean(P, 12 * s);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = rig.head['upperarm01_' + k];
    const bent = S0.clone().add(V3(-sx * 0.12 * Lh, -0.30 * Lh, 0.55 * Lh));
    const ext = S0.clone().add(V3(-sx * 0.04 * Lh, 0.0, 0.97 * Lh));
    const { dirU, dirF } = reachDirs(rig, k, bent.lerp(ext, s), V3(sx * 0.4, -0.8, 0));
    armHand(P, k, rig, dirU, dirF, V3(-sx * 0.1, 1, 0.25), V3(0, 0, k === 'L' ? -1 : 1), qR);   // parmaklar yukarı, avuç ileri
  }
  return { P, y: -hipDrop(fF, phF, m) };
}

// çekme (2,4 sn): iki el önde ipi/nesneyi kavrar, gövde geriye yaslanarak dirsekler bükülür ve çeker, sonra bırakıp uzanır
function pull(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01((u - 0.05) / 0.5) - ease01((u - 0.65) / 0.35);
  const f = 16 + 6 * s, ph = -10 - 4 * s;
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, f, ph);
  const qR = lean(P, -14 * s);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = rig.head['upperarm01_' + k];
    const ext = S0.clone().add(V3(-sx * 0.08 * Lh, -0.05 * Lh, 0.95 * Lh));
    const bent = S0.clone().add(V3(-sx * 0.10 * Lh, -0.40 * Lh, 0.40 * Lh));
    const { dirU, dirF } = reachDirs(rig, k, ext.lerp(bent, s), V3(sx * 0.4, -0.8, 0));
    armHand(P, k, rig, dirU, dirF, V3(0, 0.1, 1), V3(1, 0, 0), qR);                 // avuçlar birbirine bakar
    grip(P, k, rig, 0.85);
  }
  return { P, y: -hipDrop(f, ph, m) };
}

// ---- Kategori 5: ifade ----
// sevinç (1,2 sn): iki kol V şeklinde havada, yumruklar sıkılı, iki zıplama/döngü, baş yukarıda
function joy(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, hop = Math.abs(Math.sin(a));
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, 12 * hop, -30 * hop);       // havadayken dizler toplanır
  const qR = lean(P, -6 * hop);
  bend(P, 'neck01', -8);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    armChain(P, k, rig, V3(sx * (0.5 + 0.1 * Math.sin(a)), 1, 0.1), V3(sx * 0.3, 1, 0.15 + 0.1 * Math.sin(a)), qR);   // kollar V
    grip(P, k, rig, 0.8);
  }
  return { P, y: 0.03 * m.legLen * hop };
}

// üzüntü (4 sn): omuzlar düşük, gövde öne çökük, baş eğik, kollar gevşek sarkık, yavaş iç çekme
function sad(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, b = Math.sin(a);
  legsIn(P, 6);
  const qR = lean(P, 16 + 2 * b);
  bend(P, 'neck01', 12 + 2 * b); bend(P, 'head', 8);
  add(P, 'head', 0, 5 * Math.sin(a * 0.5), 0);                   // yavaşça iki yana
  for (const k of ['L', 'R'])
    armChain(P, k, rig, V3(S[k] * 0.08, -1, 0.18), V3(S[k] * 0.05, -0.9, 0.4), qR);   // eller önde gevşek sallanır
  return { P, y: -0.004 * m.legLen * b };
}

// düşünme duruşu (4 sn): sağ el çenede, sol kol karnın önünde sağ dirseği taşır, baş hafif yana eğik
function think(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, b = Math.sin(a), Hd = rig.head, sx = S.R;
  legsIn(P, 8);
  legPose(P, 'L', 6, -2);                                         // ağırlık sağ bacakta, sol diz hafif önde
  const qR = lean(P, 4);
  const us = Hd['head'].distanceTo(Hd['eye_R']) / 1.16;           // baş ölçüsü
  const chin = V3(0, Hd['eye_R'].y - 0.85 * us, Hd['eye_R'].z + 0.1 * us);
  const dirH = V3(-sx * 0.35, 1, 0.15).normalize();                // el yukarı-içe
  const hl = 0.75 * Hd['wrist_R'].distanceTo(Hd['finger3-3_R']);
  const wr = chin.clone().sub(dirH.clone().multiplyScalar(hl));
  const R = reachDirs(rig, 'R', wr, V3(sx * 0.6, -1, -0.1));     // dirsek aşağı-dışa
  armHand(P, 'R', rig, R.dirU, R.dirF, dirH, V3(-sx * 0.3, 0, 1), qR, 'finger3-3');
  for (const f of [3, 4, 5]) curl(P, 'R', rig, f, [60, 70, 50]);
  curl(P, 'R', rig, 2, [20 + 12 * Math.sin(a * 4), 25, 15]);      // işaret parmağı yanağa hafifçe vurur
  const elbow = Hd['upperarm01_R'].clone().add(R.dirU.clone().normalize().multiplyScalar(Hd['upperarm01_R'].distanceTo(Hd['lowerarm01_R'])));
  const LT = elbow.clone().add(V3(0.1, -0.35, 0));                 // sol el sağ dirseğin altında
  const Lr = reachDirs(rig, 'L', LT, V3(0.3, -1, 0.1));
  armHand(P, 'L', rig, Lr.dirU, Lr.dirF, V3(-0.9, 0.1, 0.3), V3(0, 1, 0), qR);
  add(P, 'head', 0, -6, 0); add(P, 'head', 0, 0, -6);              // baş hafif yana-aşağı
  bend(P, 'neck01', 3 * b);
  return { P, y: -0.002 * m.legLen * b };
}

// ---- Kategori 5 (devam): yüz ifadeleri ----
// Yüz kemikleri dönmez, KONUM kaydırılır: P['kemik@'] = [dx, dy, dz] (baş ölçüsü us ile çarpılır).
const posAdd = (P, bone, x, y, z) => { const q = P[bone + '@'] || (P[bone + '@'] = [0, 0, 0]); q[0] += x; q[1] += y; q[2] += z; };
// jaw: çene açıklığı (derece); smile: +1 gülümseme / -1 somurtma; brow: +1 kaş ve üst göz kapağı yukarı (şaşkın göz) / -1 aşağı; lid: 0..1 göz kapanır
function face(P, rig, o) {
  const us = rig.head['head'].distanceTo(rig.head['eye_R']) / 1.16;
  const { jaw = 0, smile = 0, brow = 0, lid = 0 } = o;
  add(P, 'jaw', jaw);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    for (const b of ['oris03', 'oris07', 'levator05', 'risorius03'])
      posAdd(P, b + '_' + k, sx * (smile >= 0 ? 0.10 : 0.03) * us * smile, (smile >= 0 ? 0.14 : 0.23) * us * smile, 0);
    posAdd(P, 'oculi01_' + k, 0, 0.3 * us * (brow - lid), 0);
  }
}
// göz kırpma: döngüde n kez, yarım genişlik h
const blink = (u, n, h = 0.025) => { let b = 0; for (let i = 0; i < n; i++) b = Math.max(b, bump(u, (i + 0.5) / n, h)); return b; };
// verilen poz P uygulanınca kemiklerin dünya konumları (kafa/omuz eğilince yüz ve omuz nereye gider)
function fk(rig, P, names) {
  const saved = rig.bones.map(b => b.quaternion.clone());
  for (const [n, e] of Object.entries(P)) {
    const b = rig.byName[n];
    if (b && !n.includes('@')) b.quaternion.setFromEuler(new THREE.Euler(e[0] * D, e[1] * D, e[2] * D, 'XYZ'));
  }
  rig.root.updateMatrixWorld(true);
  const out = names.map(n => rig.byName[n].getWorldPosition(new THREE.Vector3()));
  rig.bones.forEach((b, i) => b.quaternion.copy(saved[i]));
  rig.root.updateMatrixWorld(true);
  return out;
}
const handN = (k, v) => k === 'L' ? v.clone().negate() : v;   // sol elin avuç normali sağın aynası: ters verilir

// konuşma (4 sn): 3 cümle; her cümlede çene hecelerle açılıp kapanır, baş vurgu yapar, sağ el anlatır
function talk(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, sx = S.R;
  const env = Math.min(1, Math.max(0, Math.sin(a * 3) * 2));
  const syl = Math.pow(Math.abs(Math.sin(a * 18)), 0.8);
  legsIn(P, 8);
  face(P, rig, { jaw: env * (2 + 10 * syl), smile: 0.15, brow: 0.5 * env * Math.max(0, Math.sin(a * 9)), lid: blink(u, 2) });
  add(P, 'head', 2 * env * syl, 4 * Math.sin(a), 2 * Math.sin(a * 2));
  add(P, 'spine03', 1.0 * Math.sin(a));
  armChain(P, 'L', rig, V3(0.15, -1, 0.05), V3(0.1, -1, 0.1), IDQ);
  const [S0] = fk(rig, P, ['upperarm01_R']), Lh = armLen(rig, 'R');
  const g = env;
  const restT = S0.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
  const gestT = S0.clone().add(V3(-sx * 0.15 * Lh, -0.45 * Lh + 0.06 * Lh * Math.sin(a * 9), 0.70 * Lh + 0.05 * Lh * Math.sin(a * 6)));
  const { dirU, dirF } = reachDirs(rig, 'R', restT.lerp(gestT, g), V3(sx * 0.4, -1, 0), S0);
  armHand(P, 'R', rig, dirU, dirF, V3(-sx * 0.2, -1, 0.1).lerp(V3(0, 0.2, 1), g), V3(-sx, 0, 0).lerp(V3(0, 1, 0.2), g), IDQ, 'finger3-3');   // avuç yukarı, açık el
  return { P, y: -0.002 * m.legLen * Math.sin(a) };
}

// gülme (1,6 sn): baş geride, ağız açık, gözler kısık, omuzlar sarsılır, sol el karına
function laugh(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, sh = Math.sin(a * 5);
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, 8, -6);
  face(P, rig, { jaw: 12 + 8 * (0.5 + 0.5 * sh), smile: 1, brow: 0.1, lid: 0.45 });
  const qR = lean(P, -10);
  bend(P, 'neck01', -14); bend(P, 'head', -6);
  add(P, 'spine03', 2.5 * sh); add(P, 'spine02', 1.5 * sh);
  for (const k of ['L', 'R']) add(P, 'clavicle_' + k, 0, 0, -S[k] * 3 * sh);
  armChain(P, 'R', rig, V3(-0.15, -1, 0.05 + 0.05 * sh), V3(-0.1, -1, 0.1), qR);
  const [S0] = fk(rig, P, ['upperarm01_L']), Lh = armLen(rig, 'L');
  const { dirU, dirF } = reachDirs(rig, 'L', S0.clone().add(V3(-0.30 * Lh, -0.62 * Lh, 0.45 * Lh)), V3(0.4, -1, -0.1), S0);
  armHand(P, 'L', rig, dirU, dirF, V3(-0.8, -0.3, 0.5), handN('L', V3(0, 0.3, -1)), qR);   // sol el karnın üstünde, avuç gövdeye
  return { P, y: -hipDrop(8, -6, m) + 0.006 * m.legLen * sh };
}

// ağlama (3,2 sn): baş eğik, gözler kapalı, ağız köşeleri aşağıda, omuzlar hıçkırıkla sarsılır, sağ el gözü siler
function cry(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, sob = Math.sin(a * 4), sp = Math.max(0, sob);
  legsIn(P, 8);
  face(P, rig, { jaw: 5 + 4 * sp, smile: -1, brow: 0, lid: 0.85 });
  const qR = lean(P, 14 + 4 * sp);
  bend(P, 'neck01', 18 + 4 * sob); bend(P, 'head', 8);
  for (const k of ['L', 'R']) add(P, 'clavicle_' + k, 0, 0, S[k] * 3 * sp);
  armChain(P, 'L', rig, V3(0.1, -1, 0.15), V3(0.05, -0.9, 0.4), qR);
  const sx = S.R, [S0, eye] = fk(rig, P, ['upperarm01_R', 'eye_R']);
  const us = rig.head['head'].distanceTo(rig.head['eye_R']) / 1.16;
  const dirH = V3(-sx * 0.2, 1, 0.1).normalize();
  const hl = 0.75 * rig.head['wrist_R'].distanceTo(rig.head['finger3-3_R']);
  const tip = eye.clone().add(V3(-sx * 0.05 * us + 0.15 * us * Math.sin(a * 2), 0.05 * us, 0.55 * us));   // el yüzün önünde, hafifçe silme
  const { dirU, dirF } = reachDirs(rig, 'R', tip.sub(dirH.clone().multiplyScalar(hl)), V3(sx * 0.6, -1, -0.1), S0);
  armHand(P, 'R', rig, dirU, dirF, dirH, V3(0, 0, -1), qR, 'finger3-3');   // avuç yüze bakar
  for (const f of [2, 3, 4, 5]) curl(P, 'R', rig, f, [30, 35, 25]);
  return { P, y: -0.006 * m.legLen * sp };
}

// şaşırma (2,4 sn): ani geri çekilme, ağız ve gözler açık, sağ el ağza, sol kol yana kalkar
function surprise(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01(u / 0.12) - ease01((u - 0.75) / 0.25), hw = ease01((u - 0.1) / 0.2) - ease01((u - 0.75) / 0.25);
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, 8 * s, -6 * s);
  face(P, rig, { jaw: 22 * s, brow: s });
  const qR = lean(P, -10 * s);
  bend(P, 'neck01', -4 * s);
  armChain(P, 'L', rig, V3(0.15 + 0.35 * s, -1 + 0.6 * s, 0.05 + 0.15 * s), V3(0.1 + 0.3 * s, -1 + 0.8 * s, 0.1 + 0.5 * s), qR);
  const sx = S.R, [S0, mouth] = fk(rig, P, ['upperarm01_R', 'oris05']), Lh = armLen(rig, 'R');
  const us = rig.head['head'].distanceTo(rig.head['eye_R']) / 1.16;
  const dirH = V3(-sx * 0.6, 0.8, 0).normalize();
  const hl = 0.75 * rig.head['wrist_R'].distanceTo(rig.head['finger3-3_R']);
  const wr = mouth.clone().add(V3(-sx * 0.05 * us, 0.12 * us, 0.5 * us)).sub(dirH.clone().multiplyScalar(hl));
  const restT = S0.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
  const { dirU, dirF } = reachDirs(rig, 'R', restT.lerp(wr, hw), V3(sx * 0.6, -1, -0.1), S0);
  armHand(P, 'R', rig, dirU, dirF, V3(-sx * 0.2, -1, 0.1).lerp(dirH, hw), V3(-sx, 0, 0).lerp(V3(0, 0, -1), hw), qR, 'finger3-3');
  return { P, y: -hipDrop(8 * s, -6 * s, m) };
}

// korkma (3 sn): diz bükük, gövde büzülür, iki el yüz önünde savunma, tüm vücut titrer
function fear(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, tr = Math.sin(a * 18);
  const s = ease01(u / 0.25) - ease01((u - 0.85) / 0.15);
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, 28 * s, -18 * s);
  face(P, rig, { jaw: s * (8 + 3 * tr), smile: -0.25 * s, brow: s });
  const qR = lean(P, 8 * s + 1.2 * s * tr);
  bend(P, 'neck01', -12 * s);
  add(P, 'spine03', 1.2 * s * tr);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), [S0] = fk(rig, P, ['upperarm01_' + k]);
    const restT = S0.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
    const upT = S0.clone().add(V3(-sx * 0.25 * Lh, 0.15 * Lh + 0.02 * Lh * tr, 0.55 * Lh));
    const { dirU, dirF } = reachDirs(rig, k, restT.lerp(upT, s), V3(sx * 0.5, -1, -0.1), S0);
    armHand(P, k, rig, dirU, dirF, V3(-sx * 0.2, -1, 0.1).lerp(V3(-sx * 0.3, 1, 0.2), s), handN(k, V3(-sx, 0, 0).lerp(V3(0, 0, 1), s)), qR, 'finger3-3');   // avuçlar dışa
  }
  return { P, y: -hipDrop(28 * s, -18 * s, m) };
}

// ---- Kategori 6: dans ----
// Dans hareketleri yerinde yapılır. Kalça dönüşü/yatışı kök kemikle (rootRot), omuzlar ters yönde karşılanır.
// bacak: f = uyluk öne (derece), kn = diz bükümü, ab = yana açma; kalça düşüşünü döndürür
function dleg(P, k, f, kn, m, ab = 0) {
  swing(P, 'upperleg01_' + k, f); bend(P, 'lowerleg01_' + k, kn); bend(P, 'foot_' + k, 0.8 * (f - kn));
  if (ab) add(P, 'upperleg01_' + k, 0, 0, S[k] * ab);
  return hipDrop(f, f - kn, m);
}
// kalça yaw/roll dönüşünü omurgaya ters paylaştırır (omuzlar sabit kalsın)
function hipTwist(P, yaw, roll, w = 0.7) {
  add(P, 'spine05', 0, -yaw * w * 0.5, -roll * w * 0.5);
  add(P, 'spine03', 0, -yaw * w * 0.5, -roll * w * 0.5);
}

// salsa (2 sn): kısa ileri-geri adımlar, kalça sekiz çizer, sol el belde, sağ el havada daire çizer
function salsa(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, dr = [];
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const ph = a * 2 + (k === 'L' ? 0 : Math.PI), s = Math.sin(ph);
    dr.push(dleg(P, k, 18 * s, 20 + 16 * Math.max(0, Math.cos(ph)), m));
  }
  const hy = 9 * Math.sin(a * 2 + 1.2), hr = 6 * Math.sin(a * 2);
  hipTwist(P, hy, hr);
  add(P, 'head', 0, -hy * 0.2, 0);
  const qY = eulerQ([0, hy * 0.3, 0]);
  armChain(P, 'L', rig, V3(0.55, -0.8, 0.1), V3(-0.2, 0.1 + 0.1 * Math.sin(a * 2), 1), qY);
  armChain(P, 'R', rig, V3(-0.5, 0.5, 0.1), V3(0.4 * Math.sin(a * 2), 0.8, 0.4 * Math.cos(a * 2)), qY);
  return { P, y: -Math.min(...dr), rootRot: [0, hy, hr] };
}

// vals (3,6 sn): iki ölçü, 3 vuruş; öncü adım-yan-kapa, iniş-çıkış, 360° dönüş, kollar kapalı tutuşta
function waltz(t, m) {
  const P = {}, u = t % 1, rig = m.rig, dr = [], bar = Math.floor(u * 2) % 2, mu = (u * 2) % 1;
  const lead = bar === 0 ? 'L' : 'R', trail = bar === 0 ? 'R' : 'L';
  const yaw = 360 * u, qY = lean(P, -3);   // kollar gövdeye göre verilir; dönüşü kök kemik taşır
  legsIn(P, 8);
  const rise = bump(mu, 0.75, 0.25);
  dr.push(dleg(P, lead, 24 * bump(mu, 0.17, 0.2), 12 + 8 * bump(mu, 0.17, 0.2), m));
  dr.push(dleg(P, trail, -4 * bump(mu, 0.5, 0.2), 12, m, 14 * bump(mu, 0.5, 0.2)));
  for (const k of ['L', 'R']) bend(P, 'foot_' + k, 12 * rise);
  add(P, 'head', 0, -8, 0);
  add(P, 'spine05', 0, 0, 3 * Math.sin(TAU * u * 2));
  armChain(P, 'L', rig, V3(0.9, 0.1, 0.2), V3(0.1, 0.75, 0.5), qY);
  armChain(P, 'R', rig, V3(S.R * 0.7, -0.2, 0.5), V3(-S.R * 0.7, 0.15, 0.7), qY);
  return { P, y: -Math.min(...dr) + 0.035 * m.legLen * rise, rootRot: [0, yaw, 0] };
}

// hip-hop (1,6 sn): geniş duruş, 4 diz sekmesi, gövde öne, baş vuruşla sallanır, sağ yumruk pompalar, sol kol savrulur
function hiphop(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, s2 = Math.sin(a * 2), dr = [];
  const q = 0.5 - 0.5 * Math.cos(a * 4);
  legsIn(P, 8);
  for (const k of ['L', 'R']) dr.push(dleg(P, k, 22 * q, 36 * q, m, 14));
  const qR = lean(P, 8 + 6 * q);
  bend(P, 'neck01', -6 + 8 * q); bend(P, 'head', 4 * q);
  const yaw = 8 * s2, roll = 3 * s2;
  hipTwist(P, yaw, roll, 0.5);
  for (const k of ['L', 'R']) add(P, 'clavicle_' + k, 0, 0, S[k] * 4 * q);
  const qY = eulerQ([0, yaw * 0.5, 0]).multiply(qR);
  armChain(P, 'R', rig, V3(-0.5, -0.4 + 0.5 * q, 0.5), V3(0.3, 0.5 + 0.5 * q, 0.8), qY);
  grip(P, 'R', rig, 1);
  armChain(P, 'L', rig, V3(0.6, -0.7, 0.1), V3(0.5, -0.5 + 0.8 * Math.sin(a * 2), 0.6), qY);
  return { P, y: -Math.min(...dr), x: 0.02 * m.legLen * s2, rootRot: [0, yaw, roll] };
}

// tango (4 sn): dizler bükük, kesik ağır adımlar, sert baş dönüşleri, sonda gancho tekmesi, kapalı tutuş
function tango(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, dr = [];
  legsIn(P, 8);
  const sL = Math.max(bump(u, 0.07, 0.1), bump(u, 0.57, 0.1)), sR = Math.max(bump(u, 0.32, 0.1), bump(u, 0.82, 0.1));
  const gan = bump(u, 0.95, 0.06);
  dr.push(dleg(P, 'L', 30 * sL, 14 + 20 * sL, m));
  dr.push(dleg(P, 'R', 30 * sR - 35 * gan, 14 + 20 * sR + 40 * gan, m));
  const qL = lean(P, 5);
  const sn = 40 * (ease01((u - 0.18) / 0.04) - ease01((u - 0.43) / 0.04)) - 40 * (ease01((u - 0.68) / 0.04) - ease01((u - 0.93) / 0.04));
  add(P, 'neck01', 0, sn * 0.4, 0); add(P, 'head', -6, sn * 0.6, 0);
  const yaw = 4 * Math.sin(a * 2);
  hipTwist(P, yaw, 0, 0.5);
  const qY = eulerQ([0, yaw * 0.5, 0]).multiply(qL);
  armChain(P, 'L', rig, V3(0.8, 0.05, 0.3), V3(0.1, 0.7, 0.6), qY);
  armChain(P, 'R', rig, V3(S.R * 0.7, -0.2, 0.5), V3(-S.R * 0.8, 0.1, 0.6), qY);
  return { P, y: -Math.min(...dr), rootRot: [0, yaw, 0] };
}

// çarliston (1,2 sn): dönüşümlü ileri tekme ve geri tepme, kalça kıvrılır, kollar zıt yönde geniş sallanır, hafif sekme
function charleston(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, dr = [];
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const s = Math.sin(a + (k === 'L' ? 0 : Math.PI));
    if (s > 0) dr.push(dleg(P, k, 42 * Math.pow(s, 1.3), 12 + 30 * (1 - s), m));
    else dr.push(dleg(P, k, 14 * s, 24 - 30 * s, m));
  }
  const yaw = 12 * Math.sin(a * 2);
  hipTwist(P, yaw, 0, 0.6);
  lean(P, 4);
  add(P, 'head', 0, -yaw * 0.3, 0);
  const qY = eulerQ([0, yaw * 0.4, 0]);
  for (const k of ['L', 'R']) {
    const sx = S[k], th = 65 * D * Math.sin(a + (k === 'R' ? 0 : Math.PI));
    armChain(P, k, rig, V3(sx * 0.5, -0.8 * Math.cos(th), 0.8 * Math.sin(th)), V3(sx * 0.4, 0.3, 0.8 * Math.sin(th) + 0.3), qY);
  }
  return { P, y: -Math.min(...dr) + 0.01 * m.legLen * (0.5 - 0.5 * Math.cos(a * 2)), rootRot: [0, yaw, 0] };
}

// halay - DELİLO (3,2 sn, 4/4, 8 vuruş): 4 vuruş öne sağ-sol-sağ adım + sol topuk vuruşu, 4 vuruş geri;
// küçük parmaklardan tutuşulur, kollar yere paralel, içe-dışa yaylanır; dizler bükük, gövde hafif öne
function halay(t, m) {
  const P = {}, u = t % 1, rig = m.rig, b = u * 8, p = b < 4 ? b : 8 - b, dr = [];
  const th0 = Math.PI * p, sw = Math.sin(Math.PI * b), dip = 0.5 - 0.5 * Math.cos(TAU * b);
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const th = th0 + (k === 'R' ? 0 : Math.PI), hs = k === 'L' ? bump(b, 3.75, 0.25) : 0;
    const f = 18 * Math.sin(th) + 14 * hs;
    const kn = 14 + 34 * Math.pow(Math.max(0, Math.cos(th - 0.3)), 2) * (1 - hs);
    dr.push(dleg(P, k, f, kn, m));
    bend(P, 'foot_' + k, -22 * hs);
  }
  const qL = lean(P, 7 + 2 * dip);
  bend(P, 'neck01', -4); add(P, 'spine03', 0, 3 * sw, 0);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    armChain(P, k, rig, V3(sx * 0.85, -0.45, 0.2 + 0.3 * sw), V3(sx * 0.9, -0.15, 0.25 + 0.45 * sw), qL);
  }
  return { P, y: -Math.min(...dr) - 0.01 * m.legLen * dip, rootRot: [0, 3 * sw, 0] };
}

// horon - Doğu Karadeniz (1,6 sn, 8 vuruş): sağ-sol-sağ üç ayak vuruşu + serbest bacak savurma, sonra aynası;
// tüm vücut titrer, omuzlar silkilir, eller aşağıda ve yarım yukarıda tutuşta pompalanır, gövde öne
function horon(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, b = u * 8, dr = [];
  const j = Math.floor(b) % 4, fr = b - Math.floor(b), grp = Math.floor(b / 4) % 2;
  const lead = grp === 0 ? 'R' : 'L';
  const lift = Math.sin(Math.PI * Math.min(1, fr / 0.7)), tr = Math.sin(a * 8);
  const dipv = 0.5 + 0.5 * Math.cos(TAU * (b - 0.7));
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const isLead = k === lead;
    let f = 0, kn = 18 + 4 * tr, ab = 0;
    if (isLead && (j === 0 || j === 2)) { f = 12 * lift; kn = 18 + 40 * lift; ab = 6 * lift; }
    else if (!isLead && j === 1) { f = 12 * lift; kn = 18 + 40 * lift; ab = -4 * lift; }
    else if (!isLead && j === 3) { f = 36 * lift; kn = 14 + 16 * lift; }
    dr.push(dleg(P, k, f, kn, m, ab));
  }
  const qL = lean(P, 8 + 3 * dipv);
  bend(P, 'neck01', -6);
  add(P, 'spine03', 0, 2 * Math.sin(a * 2), 1.5 * tr);
  add(P, 'spine02', 0, 0, Math.sin(a * 10));
  add(P, 'head', 1.5 * Math.sin(a * 10), 0, 0);
  const pump = Math.sin(a * 4);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    add(P, 'clavicle_' + k, 0, 0, S[k] * 3 * Math.sin(a * 10 + (k === 'L' ? 0 : 1)));
    armChain(P, k, rig, V3(sx * 0.55, -0.85, 0.1), V3(sx * 0.45, -0.55 + 0.35 * pump, 0.7), qL);
  }
  return { P, y: -Math.min(...dr) - 0.012 * m.legLen * dipv, x: 0.008 * m.legLen * Math.sin(a * 2) };
}

// şevko halayı (2,4 sn, 4 sayılık adım, 8 vuruş): sağa yan adım - kapama - yan adım - öne vuruş, sonra aynası sola;
// eller aşağıda tutuşta içe-dışa sallanır, omuzlar titrer, dizler her vuruşta yaylanır
function sevko(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, b = u * 8, dr = [];
  const j = Math.floor(b) % 4, fr = b - Math.floor(b), grp = Math.floor(b / 4) % 2;
  const lead = grp === 0 ? 'R' : 'L';
  const lift = Math.sin(Math.PI * Math.min(1, fr / 0.7)), bounce = 0.5 + 0.5 * Math.cos(TAU * (b - 0.6));
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const isLead = k === lead;
    let f = 0, kn = 20 + 6 * bounce, ab = 0;
    if (isLead && (j === 0 || j === 2)) { f = 6 * lift; kn = 20 + 30 * lift; ab = 14 * lift; }
    else if (!isLead && j === 1) { f = 10 * lift; kn = 20 + 34 * lift; ab = -8 * lift; }
    else if (!isLead && j === 3) { f = 30 * lift; kn = 14 + 14 * lift; }
    dr.push(dleg(P, k, f, kn, m, ab));
  }
  const qL = lean(P, 5 + 2 * bounce);
  bend(P, 'neck01', -3);
  add(P, 'spine03', 0, 5 * Math.sin(a * 8), 0);
  add(P, 'head', 1.5 * Math.sin(a * 10), 0, 0);
  const sw = Math.sin(a * 4);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    add(P, 'clavicle_' + k, 0, 0, S[k] * 4 * Math.sin(a * 10 + (k === 'L' ? 0 : 1)));
    armChain(P, k, rig, V3(sx * 0.6, -0.8, 0.1 + 0.25 * sw), V3(sx * 0.6, -0.5, 0.5 + 0.35 * sw), qL);
  }
  return { P, y: -Math.min(...dr) - 0.012 * m.legLen * bounce, x: -0.12 * m.legLen * Math.sin(Math.PI * b / 8) };
}

// ---- Kategori 7: aksiyon ve dövüş ----
// omurga zincirinin toplam dönüşü (kolların kök dönüşü olarak kullanılır)
const spineQ = P => { const q = new THREE.Quaternion(); for (let i = 1; i <= 5; i++) q.multiply(eulerQ(P['spine0' + i] || [0, 0, 0])); return q; };

// yumruk - boks (2 sn): guard duruşu, sol jab, sağ cross (kalça-omuz dönüşüyle), guard'a dönüş + yaylanma;
// sol ayak önde (orthodox), yumruklar çene hizasında, vuruşta avuç aşağı döner, çene içe
function punch(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, dr = [];
  const sj = ease01((u - 0.05) / 0.06) - ease01((u - 0.17) / 0.12);
  const sc = ease01((u - 0.38) / 0.07) - ease01((u - 0.52) / 0.14);
  const bounce = 0.5 - 0.5 * Math.cos(a * 3);
  legsIn(P, 8);
  dr.push(dleg(P, 'L', 22 + 4 * sj, 34 + 6 * sj + 4 * bounce, m, 6));
  dr.push(dleg(P, 'R', -12 - 2 * sc, 24 + 6 * sc + 4 * bounce, m, 6));
  const yaw = -20 - 8 * sj + 32 * sc;
  for (const [n, w] of SPINE_W) { bend(P, n, (10 + 2 * bounce + 3 * sc) * w); add(P, n, 0, yaw * w, 0); }
  bend(P, 'neck01', -6); add(P, 'head', 0, -0.7 * yaw, 0);
  const qR = spineQ(P);
  const [SL, SR] = fk(rig, P, ['upperarm01_L', 'upperarm01_R']);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = k === 'L' ? SL : SR, e = k === 'L' ? sj : sc;
    const guard = S0.clone().add(V3(-sx * (k === 'L' ? 0.30 : 0.35) * Lh, 0.18 * Lh, (k === 'L' ? 0.50 : 0.40) * Lh));
    const ext = S0.clone().add(V3(-sx * 0.10 * Lh, 0.02 * Lh, 0.98 * Lh));
    const { dirU, dirF } = reachDirs(rig, k, guard.lerp(ext, e), V3(sx * 0.5, -1, -0.1), S0);
    const H = V3(-sx * 0.15, 0.6, 0.8).lerp(V3(0, 0.02, 1), e);
    const N = V3(-sx, 0.2, 0.1).lerp(V3(0, -1, 0), e);                 // guard'da avuç yüze, vuruşta aşağı
    armHand(P, k, rig, dirU, dirF, H, handN(k, N), qR);
    grip(P, k, rig, 1); curl(P, k, rig, 1, [-25, 0, 0], 50);            // sıkı yumruk, başparmak yumruğun üstünde
  }
  return { P, y: -Math.min(...dr) };
}

// ---- Kategori 7 devamı: tekme, blok, kaçınma, düşme/kalkma, nişan ----
const cl01 = x => Math.min(1, Math.max(0, x));
const mix = (a, b, w) => a + (b - a) * w;
// gövdeye eğim/yaw/roll paylaştırır
const torso = (P, ln, yw, rl = 0) => { for (const [n, w] of SPINE_W) { bend(P, n, ln * w); add(P, n, 0, yw * w, rl * w); } };
// kök dönüşü (theta: X ekseni, derece) altında vücudu zemine oturtur: bacak/gövde/baş noktalarının en alçağı zemine değer
const GROUND_PTS = ['foot_L', 'foot_R', 'lowerleg01_L', 'lowerleg01_R', 'upperleg01_L', 'upperleg01_R', 'spine01', 'spine03', 'spine05', 'neck01', 'head'];
let ALL_BONES = null;
function groundY(P, theta, rig, limbs = false) {
  if (!ALL_BONES || ALL_BONES.length !== rig.bones.length) ALL_BONES = rig.bones.map(b => b.name);
  const H = rig.head, rp = rig.rootPos, th = theta * D, c = Math.cos(th), sn = Math.sin(th);
  const pts = fk(rig, P, GROUND_PTS);
  let lo = Infinity;
  for (const p of pts) lo = Math.min(lo, (p.y - rp.y) * c - (p.z - rp.z) * sn);
  let mz = Infinity;
  for (const n of GROUND_PTS) mz = Math.min(mz, H[n].z - rp.z);
  const c0 = Math.min(H['foot_L'].y, H['foot_R'].y) - rig.ground, c90 = mz - (rig.minZ - rp.z);
  let y = rig.ground - rp.y - (lo - (c0 * c * c + c90 * sn * sn));
  // limbs=true: eller, parmaklar, ayak parmakları ve diğer tüm kemikler de zeminin altına inmesin (yere yatış pozlarında parmaklar giriyordu)
  if (!limbs) return y;
  const all = fk(rig, P, ALL_BONES);
  let lo2 = Infinity;
  for (const p of all) lo2 = Math.min(lo2, (p.y - rp.y) * c - (p.z - rp.z) * sn);
  return Math.max(y, rig.ground - rp.y - (lo2 - 0.01));
}
// yumruk/el pozu: yön vektörleri dünya eksenlerinde (sx: sol +1, sağ -1)
const GUARD = sx => ({ U: V3(sx * 0.2, -0.75, 0.45), F: V3(-sx * 0.35, 0.9, 0.4), H: V3(-sx * 0.15, 0.6, 0.8), N: V3(-sx, 0.2, 0.1) });
const BLOCK = sx => ({ U: V3(sx * 0.15, -0.6, 0.7), F: V3(-sx * 0.25, 1, 0.2), H: V3(-sx * 0.1, 1, 0.2), N: V3(-sx * 0.2, 0.1, -1) });
const lerpD = (a, b, w) => ({ U: a.U.clone().lerp(b.U, w), F: a.F.clone().lerp(b.F, w), H: a.H.clone().lerp(b.H, w), N: a.N.clone().lerp(b.N, w) });
function fistPose(P, k, rig, qR, d, g = 1) {
  armHand(P, k, rig, d.U, d.F, d.H, handN(k, d.N), qR);
  grip(P, k, rig, g); curl(P, k, rig, 1, [-25, 0, 0], 50);
}

// tekme - ön tekme (2,2 sn): guard, sağ diz yukarı çekilir, bacak öne fırlar (ayak topuğu hedefe), geri toplanır;
// destek (sol) bacak hafif bükük, gövde geriye yaslanır, kalça öne dönerek vurur, eller guard'da
function kick(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u;
  const c = ease01((u - 0.10) / 0.12) - ease01((u - 0.55) / 0.20);
  const x = ease01((u - 0.30) / 0.08) - ease01((u - 0.42) / 0.12);
  const bounce = (0.5 - 0.5 * Math.cos(a * 3)) * (1 - c);
  legsIn(P, 8);
  dleg(P, 'L', mix(22, 8, c), 34 + 6 * c + 4 * bounce, m, 6);
  const fR = -12 + 97 * c, kR = 24 + 76 * c - 86 * x + 4 * bounce;
  dleg(P, 'R', fR, kR, m, mix(6, 0, c));
  bend(P, 'foot_R', -0.8 * (fR - kR) * c);                 // vuruşta ayak bileği dik: tabanın önü hedefe
  const yaw = -20 + 18 * x;
  torso(P, 10 - 16 * x + 2 * bounce, yaw);
  bend(P, 'neck01', -6); add(P, 'head', 0, -0.7 * yaw, 0);
  const qR = spineQ(P);
  for (const k of ['L', 'R']) fistPose(P, k, rig, qR, GUARD(S[k]));
  return { P, y: groundY(P, 0, rig), x: 0.03 * m.legLen * c };
}

// blok / savunma (2,4 sn): eller yüz hizasında, dirsekler önde kapalı, gövde kıvrık; üç darbe anında geri sarsıntı ve diz çökmesi
function block(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const bl = ease01(u / 0.12) - ease01((u - 0.85) / 0.15);
  const hit = bump(u, 0.40, 0.07) + 0.6 * bump(u, 0.62, 0.06) + 0.4 * bump(u, 0.78, 0.05);
  legsIn(P, 8);
  dleg(P, 'L', 14 + 4 * bl, 30 + 8 * bl + 12 * hit, m, 6);
  dleg(P, 'R', -8, 26 + 6 * bl + 12 * hit, m, 6);
  const yaw = -20 + 4 * hit;
  torso(P, 10 + 10 * bl - 14 * hit, yaw);
  bend(P, 'neck01', -2 + 6 * bl - 8 * hit); add(P, 'head', 0, -0.7 * yaw + 3 * hit, 0);
  const qR = spineQ(P);
  for (const k of ['L', 'R']) fistPose(P, k, rig, qR, lerpD(GUARD(S[k]), BLOCK(S[k]), bl), 0.9);
  return { P, y: groundY(P, 0, rig), z: -0.04 * m.legLen * hit };
}

// kaçınma - bob & weave (2 sn): önce sağa yan eğilerek kayma, sonra çömelip öne eğilerek altından geçme; guard hep yüksekte
function dodge(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const a1 = bump(u, 0.25, 0.18), a2 = bump(u, 0.70, 0.20);
  const roll = 22 * a1;
  legsIn(P, 8);
  dleg(P, 'L', 22 + 30 * a2, 34 + 50 * a2, m, 6);
  dleg(P, 'R', -12 + 25 * a2, 24 + 50 * a2, m, 6);
  torso(P, 10 + 22 * a2, -20, roll);
  bend(P, 'neck01', -6 - 10 * a2); add(P, 'head', 0, 14, -0.6 * roll);
  const qR = spineQ(P);
  for (const k of ['L', 'R']) fistPose(P, k, rig, qR, GUARD(S[k]));
  return { P, y: groundY(P, 0, rig), x: -0.05 * m.legLen * a1 };
}

// yere düşme / kalkma (6 sn): darbe alır, kollar savrulur, geriye devrilip sırt üstü yere düşer, yatar;
// oturur, ayaklarını toplayıp çömelir, ayağa kalkıp guard'a döner. Kök kemik X ekseninde döner (0 -> -90 -> 0)
function fall(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const wF = Math.pow(cl01((u - 0.22) / 0.22), 2);
  const wR = ease01((u - 0.58) / 0.16), wT = ease01((u - 0.74) / 0.14), wS = ease01((u - 0.88) / 0.12);
  const hit = bump(u, 0.14, 0.06), th = -90 * wF * (1 - wR), g0 = 1 - wF + wS;
  legsIn(P, 8);
  const ST = { L: [22, 34], R: [-12, 24] };
  for (const k of ['L', 'R']) {
    const [fs, ks] = ST[k];
    let fl = mix(fs, 0, wF), kn = mix(ks, 0, wF) + 25 * bump(u, 0.33, 0.10);   // düşerken dizler bükülür
    fl = mix(fl, 90, wR); kn = mix(kn, 0, wR);                                  // otururken bacaklar yere paralel
    fl = mix(fl, 102, wT); kn = mix(kn, 141, wT);                               // ayaklar toplanır, çömelme
    fl = mix(fl, fs, wS); kn = mix(kn, ks, wS);                                 // ayağa kalkış
    dleg(P, k, fl, kn, m, 6 * g0);
  }
  const lean = 10 * g0 - 18 * hit - 10 * bump(u, 0.34, 0.10) + 14 * wR * (1 - wT) + 22 * wT * (1 - wS);
  const yaw = -20 * g0;
  torso(P, lean, yaw);
  bend(P, 'neck01', -6 * g0 - 10 * hit); add(P, 'head', 0, -0.7 * yaw, 0);
  const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(th * D, 0, 0, 'XYZ')).multiply(spineQ(P));
  const w1 = ease01((u - 0.10) / 0.08), w2 = ease01((u - 0.38) / 0.10), w3 = ease01((u - 0.58) / 0.10),
    w4 = ease01((u - 0.76) / 0.10), w5 = ease01((u - 0.90) / 0.10);
  for (const k of ['L', 'R']) {
    const sx = S[k], gd = GUARD(sx);
    const U = gd.U.clone(), F = gd.F.clone();
    const st = [[w1, V3(sx * 0.9, 0.45, -0.25), V3(sx * 0.8, 0.55, -0.2)],       // savrulan kollar
      [w2, V3(sx * 0.12, -0.15, 1), V3(sx * 0.12, -0.18, 1)],                      // yerde, gövde yanında
      [w3, V3(sx * 0.2, -1, -0.15), V3(sx * 0.15, -1, -0.1)],                      // yere basarak doğrulma
      [w4, V3(sx * 0.15, -0.3, 0.95), V3(sx * 0.1, -0.2, 1)],                      // denge için öne
      [w5, gd.U, gd.F]];
    for (const [w, tu, tf] of st) { U.lerp(tu, w); F.lerp(tf, w); }
    armChain(P, k, rig, U, F, qA);
    grip(P, k, rig, cl01(0.8 * (1 - w1 + w5)));
  }
  return { P, y: groundY(P, th, rig, true), z: -0.30 * m.legLen * wF * (1 - wT), rootRot: [th, 0, 0] };
}

// silah tutma / nişan alma (4 sn): iki el kenetli (hayali tabanca), önce göğüs hizasında hazır, kollar öne gerilip göz hizasına çıkar,
// nişanda nefesle hafif salınır, sonra indirir; ayaklar omuz genişliğinde, gövde hafif öne, baş nişana yaslanır
function aim(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u;
  const g = ease01(u / 0.15) - ease01((u - 0.85) / 0.15);
  legsIn(P, 8);
  dleg(P, 'L', 10, 24, m, 5); dleg(P, 'R', -10, 20, m, 5);
  torso(P, 4 + 3 * g, -6 * g);
  bend(P, 'neck01', -4 * g); add(P, 'head', 0, 0, 3 * g);
  const qR = spineQ(P);
  const [SL, SR, eye] = fk(rig, P, ['upperarm01_L', 'upperarm01_R', 'eye_R']);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = k === 'L' ? SL : SR;
    const tx = sx * 0.03, ty = eye.y - 0.14 * Lh + 0.012 * Lh * Math.sin(a * 2) * g;
    const dx = tx - S0.x, dy = ty - S0.y, rc = 0.95 * Lh;
    const hi = V3(tx, ty, S0.z + Math.sqrt(Math.max(0.0025, rc * rc - dx * dx - dy * dy)));
    const lo = V3(sx * 0.04, S0.y - 0.45 * Lh, S0.z + 0.35 * Lh);
    const { dirU, dirF } = reachDirs(rig, k, lo.lerp(hi, g), V3(sx * 0.3, -1, 0), S0);
    armHand(P, k, rig, dirU, dirF, V3(0, 0.1, 1), handN(k, V3(-sx, 0, 0)), qR);   // avuçlar birbirine bakar
    grip(P, k, rig, 0.6);
  }
  return { P, y: groundY(P, 0, rig) };
}

// ---- Kategori 8: tepki ve hasar ----
// serbest sarkık kol yönleri (dünya eksenleri, sx: sol +1 / sağ -1)
const HANG = sx => ({ U: V3(sx * 0.15, -1, 0.05), F: V3(sx * 0.1, -1, 0.1) });

// darbe alma (1,8 sn): yüze yumruk yer; baş ve gövde ani geri/yana savrulur, kollar yana fırlar, bir adım geri tökezler, toparlanır
function hitReact(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const snap = ease01((u - 0.08) / 0.04) - ease01((u - 0.18) / 0.40);
  const st = ease01((u - 0.10) / 0.15) - ease01((u - 0.50) / 0.30);
  const rec = bump(u, 0.55, 0.25);
  legsIn(P, 8);
  dleg(P, 'L', 6, 14 + 10 * snap, m, 6);
  dleg(P, 'R', -18 * st, 12 + 30 * st, m, 6);
  const yaw = 18 * snap;
  torso(P, 4 - 18 * snap + 8 * rec, yaw, 8 * snap);
  bend(P, 'neck01', -14 * snap); add(P, 'head', -8 * snap, -30 * snap, 8 * snap);
  face(P, rig, { jaw: 8 * snap, brow: 0.6 * snap, lid: 0.7 * snap });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx);
    armChain(P, k, rig, h.U.clone().lerp(V3(sx * 0.8, -0.3, -0.3), snap), h.F.clone().lerp(V3(sx * 0.7, -0.5, 0.1), snap), qR);
    grip(P, k, rig, 0.5 * snap);
  }
  return { P, y: groundY(P, 0, rig), z: -0.10 * m.legLen * st };
}

// sersemleme (4 sn): ayakta sendeler, ağırlık bacaktan bacağa kayar, gövde ve baş daire çizer, kollar gevşek sallanır, gözler yarı kapalı
function stagger(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, sw = Math.sin(a), cr = Math.cos(a), ph = a * 2;
  legsIn(P, 8);
  dleg(P, 'L', 6 + 8 * Math.sin(ph), 16 + 12 * Math.max(0, Math.sin(ph)), m, 8);
  dleg(P, 'R', -4 - 8 * Math.sin(ph), 14 + 12 * Math.max(0, -Math.sin(ph)), m, 8);
  torso(P, 5 + 6 * cr, 8 * sw, 9 * sw);
  bend(P, 'neck01', 4 * cr); add(P, 'head', 10 * cr, 6 * sw, -5 * sw);
  face(P, rig, { jaw: 6, brow: 0.3, lid: 0.4 + 0.3 * Math.sin(ph) });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k], p = a + (k === 'L' ? 0 : 1.5);
    armChain(P, k, rig, V3(sx * (0.35 + 0.2 * Math.sin(p)), -1, 0.15 * cr), V3(sx * (0.3 + 0.15 * Math.sin(p)), -1, 0.2), qR);
  }
  return { P, y: groundY(P, 0, rig), x: 0.03 * m.legLen * sw, z: 0.02 * m.legLen * cr };
}

// tökezleme (2 sn): ayak takılır, gövde öne kapılır, kollar ileri savrulur, üç hızlı adımla dengeyi toparlar
function stumble(t, m) {
  const P = {}, u = t % 1, rig = m.rig, th = TAU * 3 * u;
  const s = bump(u, 0.38, 0.34);
  legsIn(P, 8);
  for (const k of ['L', 'R']) {
    const ph = th + (k === 'L' ? 0 : Math.PI);
    dleg(P, k, 4 + 26 * s * Math.sin(ph), 16 + 8 * s + 45 * s * Math.pow(Math.max(0, Math.cos(ph - 0.3)), 2), m, 6);
  }
  torso(P, 8 + 28 * s, 0, 0);
  add(P, 'spine03', 0, 6 * s * Math.sin(th), 0);
  bend(P, 'neck01', -20 * s);
  face(P, rig, { jaw: 14 * s, brow: s });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx), ang = th + (k === 'L' ? 0 : Math.PI);
    armChain(P, k, rig, h.U.clone().lerp(V3(sx * 0.4, 0.4 * Math.sin(ang), 0.8), s), h.F.clone().lerp(V3(sx * 0.3, 0.4 * Math.sin(ang), 0.9), s), qR);
    grip(P, k, rig, 0.4 * s);
  }
  return { P, y: groundY(P, 0, rig), z: 0.12 * m.legLen * s };
}

// irkilme - korku sıçraması (1,6 sn): ani sıçrama, omuzlar kalkar, kollar yüzü korumaya fırlar, gövde geri çekilir, ağız ve kaşlar açık, sonra titreyerek gevşer
function startle(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01((u - 0.05) / 0.03) - ease01((u - 0.18) / 0.50);
  const hop = bump(u, 0.12, 0.07), tr = Math.sin(TAU * u * 12) * bump(u, 0.3, 0.25);
  legsIn(P, 8);
  for (const k of ['L', 'R']) dleg(P, k, 6 + 10 * hop, 14 + 30 * hop, m, 6);
  torso(P, 4 - 16 * s, 0, 3 * tr);
  bend(P, 'neck01', -12 * s); add(P, 'head', 0, -20 * s, 0);
  face(P, rig, { jaw: 16 * s, brow: s });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx);
    add(P, 'clavicle_' + k, 0, 0, -S[k] * 8 * s);
    armChain(P, k, rig, h.U.clone().lerp(V3(sx * 0.35, 0.1, 0.8), s), h.F.clone().lerp(V3(-sx * 0.2, 0.9, 0.5), s), qR);
    add(P, 'lowerarm01_' + k, 2 * tr, 0, 0);
    grip(P, k, rig, 0.5 * s);
  }
  return { P, y: groundY(P, 0, rig) + 0.05 * m.legLen * hop };
}

// bayılma / yıkılma (7 sn): sendeler, dizler çözülüp çöker, gevşek kollarla geriye devrilir, baygın yatar;
// sonra yavaşça kendine gelip oturur, çömelir ve ayağa kalkar. Kök kemik X ekseninde döner (0 -> -90 -> 0)
function faint(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const wF = Math.pow(cl01((u - 0.30) / 0.20), 2);
  const sk = ease01((u - 0.12) / 0.18) * (1 - wF);
  const wR = ease01((u - 0.68) / 0.14), wT = ease01((u - 0.82) / 0.10), wS = ease01((u - 0.92) / 0.08);
  const th = -90 * wF * (1 - wR), g0 = 1 - wF + wS;
  legsIn(P, 8);
  const ST = { L: [6, 10], R: [-4, 8] };
  for (const k of ['L', 'R']) {
    const [fs, ks] = ST[k];
    let fl = mix(fs + 38 * sk, 0, wF), kn = mix(ks + 75 * sk, 0, wF);          // dizler çözülür, sonra gövdeyle devrilir
    fl = mix(fl, 90, wR); kn = mix(kn, 0, wR);                                  // otururken bacaklar yere paralel
    fl = mix(fl, 102, wT); kn = mix(kn, 141, wT);                               // ayaklar toplanır
    fl = mix(fl, fs, wS); kn = mix(kn, ks, wS);                                 // kalkış
    dleg(P, k, fl, kn, m, 6 * g0);
  }
  const wob = 6 * Math.sin(TAU * u * 5) * (1 - wF) * cl01(u * 8);
  const lean = 4 + 16 * sk - 14 * bump(u, 0.36, 0.08) + 14 * wR * (1 - wT) + 22 * wT * (1 - wS);
  torso(P, lean, 0, wob);
  bend(P, 'neck01', -14 * sk); add(P, 'head', 0, 0, 8 * Math.sin(TAU * u * 3) * sk);
  face(P, rig, { jaw: 4 * sk, lid: 0.9 * (sk + wF * (1 - wR)) });
  const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(th * D, 0, 0, 'XYZ')).multiply(spineQ(P));
  const w1 = ease01((u - 0.30) / 0.10), w2 = ease01((u - 0.46) / 0.08), w3 = ease01((u - 0.68) / 0.10),
    w4 = ease01((u - 0.82) / 0.08), w5 = ease01((u - 0.92) / 0.08);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx);
    const U = h.U.clone(), F = h.F.clone();
    const st = [[w1, V3(sx * 0.6, -0.5, -0.4), V3(sx * 0.5, -0.6, -0.3)],        // gevşek kollar savrulur
      [w2, V3(sx * 0.12, -0.15, 1), V3(sx * 0.12, -0.18, 1)],                      // yerde, gövde yanında
      [w3, V3(sx * 0.2, -1, -0.15), V3(sx * 0.15, -1, -0.1)],                      // yere basarak doğrulma
      [w4, V3(sx * 0.15, -0.3, 0.95), V3(sx * 0.1, -0.2, 1)],                      // denge için öne
      [w5, h.U, h.F]];
    for (const [w, tu, tf] of st) { U.lerp(tu, w); F.lerp(tf, w); }
    armChain(P, k, rig, U, F, qA);
  }
  return { P, y: groundY(P, th, rig, true), z: -0.20 * m.legLen * wF * (1 - wT), rootRot: [th, 0, 0] };
}

// ---- Kategori 9: günlük ve sosyal etkileşim ----
// rahat duruş bacakları
const standLegs = (P, m) => { legsIn(P, 8); dleg(P, 'L', 4, 8, m, 0); dleg(P, 'R', -2, 6, m, 0); };

// kapı açma / kapama (4 sn): sağ el kolu tutar, çekerek açar (bir adım geri, gövde geriye); sonra elini kapıya koyup itip kapatır
function door(t, m) {
  const P = {}, u = t % 1, rig = m.rig, k = 'R', sx = S.R;
  const vA = (u - 0.04) / 0.44, vB = (u - 0.52) / 0.44;
  const env = v => ease01(v / 0.2) - ease01((v - 0.85) / 0.15);
  const rA = env(vA), rB = env(vB);
  const pull = ease01((vA - 0.25) / 0.35) * (1 - ease01((vA - 0.8) / 0.15));
  const push = ease01((vB - 0.25) / 0.35) * (1 - ease01((vB - 0.8) / 0.15));
  const gr = ease01((vA - 0.05) / 0.10) - ease01((vA - 0.70) / 0.10) + ease01((vB - 0.05) / 0.10) - ease01((vB - 0.70) / 0.10);
  const zb = ease01((u - 0.18) / 0.20) - ease01((u - 0.62) / 0.25);
  legsIn(P, 8);
  dleg(P, 'L', 4, 10 + 8 * zb, m, 0);
  dleg(P, 'R', -2 - 10 * zb, 8 + 14 * zb, m, 0);
  torso(P, 3 + 6 * rA + 6 * rB - 14 * pull, 0, 0);
  bend(P, 'neck01', 6 * Math.max(rA, rB));
  const qR = spineQ(P);
  const [S0] = fk(rig, P, ['upperarm01_R']), Lh = armLen(rig, k);
  const restT = S0.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
  const posA = S0.clone().add(V3(sx * 0.25 * pull * Lh, -0.55 * Lh, (0.65 - 0.35 * pull) * Lh));
  const posB = S0.clone().add(V3(sx * 0.20 * (1 - push) * Lh, -0.50 * Lh, (0.30 + 0.40 * push) * Lh));
  const T = restT.lerp(posA, rA).lerp(posB, rB), r = Math.max(rA, rB);
  const H = V3(-sx * 0.2, -1, 0.1).lerp(V3(-sx * 0.2, 0, 1), r), N = V3(-sx, 0, 0).lerp(V3(0, -1, 0), r);
  const { dirU, dirF } = reachDirs(rig, k, T, V3(sx * 0.5, -1, -0.1), S0);
  armHand(P, k, rig, dirU, dirF, H, handN(k, N), qR);
  grip(P, k, rig, 0.9 * cl01(gr));
  const hl = HANG(1);
  armChain(P, 'L', rig, hl.U, hl.F, qR);
  return { P, y: groundY(P, 0, rig), z: -0.10 * m.legLen * zb };
}

// telefon / tablet kullanma (5 sn): iki el göğüs önünde cihazı tutar, baş eğik ekrana bakar, başparmaklar kaydırır; ara sıra cihazı kaldırıp bakar
function phone(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, b = Math.sin(a), lift = bump(u, 0.58, 0.12);
  standLegs(P, m);
  torso(P, 6 - 4 * lift + 0.6 * b, 0);
  bend(P, 'neck01', 18 - 16 * lift); bend(P, 'head', 8 - 6 * lift); add(P, 'head', 0, 3 * Math.sin(a * 2), 0);
  face(P, rig, { smile: 0.2 });
  const qR = spineQ(P);
  const [SL, SR] = fk(rig, P, ['upperarm01_L', 'upperarm01_R']);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = k === 'L' ? SL : SR;
    const T = V3(sx * 0.07, S0.y - 0.38 * Lh + 0.16 * Lh * lift + 0.004 * Lh * b, S0.z + 0.55 * Lh * (1 + 0.15 * lift));
    const { dirU, dirF } = reachDirs(rig, k, T, V3(sx * 0.4, -1, 0), S0);
    armHand(P, k, rig, dirU, dirF, V3(-sx * 0.15, 0.5, 0.85), handN(k, V3(-sx * 0.3, 0.9, 0.3)), qR);
    grip(P, k, rig, 0.35);
    curl(P, k, rig, 1, [10 + 18 * (0.5 + 0.5 * Math.sin(a * 5 + (k === 'L' ? 0 : 1.5))), 0, 0]);   // başparmak ekranda kayar
  }
  return { P, y: groundY(P, 0, rig) };
}

// eşya taşıma (1,2 sn): yürürken iki elle göğüs-karın önünde kutu taşır; gövde hafif geriye yaslanır, adımlar kısa, eller kutunun iki yanında
function carry(t, m) {
  const rig = m.rig, a = TAU * (t % 1);
  const r = gait(t, m, { armAdd: 28, thigh: 24, knee0: 5, knee: 36, arm: 0, elbow: 0, elbowV: 0, inward: 0, roll: 0, legIn: 9,
    lean: -6, twist: 3, sway: 1, bob: -0.016, swayX: 0.008 });
  const P = r.P, qR = spineQ(P);
  const [SL, SR] = fk(rig, P, ['upperarm01_L', 'upperarm01_R']);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = k === 'L' ? SL : SR;
    const T = V3(sx * 0.16, S0.y - 0.62 * Lh + 0.01 * Lh * Math.cos(2 * a), S0.z + 0.62 * Lh);
    const { dirU, dirF } = reachDirs(rig, k, T, V3(sx * 0.8, -0.6, -0.2), S0);
    armHand(P, k, rig, dirU, dirF, V3(0, -0.1, 1), handN(k, V3(-sx, 0.1, 0)), qR);
    grip(P, k, rig, 0.25);
  }
  return { P, y: r.y, x: r.x };
}

// baş sallama (4 sn): önce "evet" (üç kez yukarı-aşağı, hafif gülümseme), sonra "hayır" (üç kez yana)
function nodHead(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const v1 = u / 0.5, v2 = (u - 0.5) / 0.5;
  const yes = u < 0.5 ? Math.sin(TAU * 3 * v1) * Math.sin(Math.PI * v1) : 0;
  const no = u >= 0.5 ? Math.sin(TAU * 3 * v2) * Math.sin(Math.PI * v2) : 0;
  const yEnv = u < 0.5 ? Math.sin(Math.PI * v1) : 0;
  standLegs(P, m);
  torso(P, 3 + 1.2 * yes, 0, 0);
  bend(P, 'neck01', 9 * yes); bend(P, 'head', 7 * yes);
  add(P, 'neck01', 0, 12 * no, 0); add(P, 'head', 0, 10 * no, 0);
  face(P, rig, { smile: 0.35 * yEnv });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) { const h = HANG(S[k]); armChain(P, k, rig, h.U, h.F, qR); }
  return { P, y: groundY(P, 0, rig) };
}

// omuz silkme (2,4 sn): omuzlar kalkar, dirsekler yana açılır, avuçlar yukarı, baş hafif yana, ağız köşeleri aşağı, sonra gevşer
function shrug(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s = ease01((u - 0.15) / 0.12) - ease01((u - 0.60) / 0.20);
  standLegs(P, m);
  torso(P, 3 - 2 * s, 0, 0);
  bend(P, 'neck01', 4 * s); add(P, 'head', 0, 0, 6 * s);
  face(P, rig, { smile: -0.6 * s, brow: 0.3 * s });
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx);
    add(P, 'clavicle_' + k, 0, 0, -S[k] * 10 * s);
    armHand(P, k, rig, h.U.clone().lerp(V3(sx * 0.35, -0.85, 0.15), s), h.F.clone().lerp(V3(sx * 0.7, -0.2, 0.6), s),
      V3(-sx * 0.2, -1, 0.1).lerp(V3(sx * 0.3, 0, 1), s), handN(k, V3(-sx, 0, 0).lerp(V3(0, 1, 0), s)), qR);
    grip(P, k, rig, 0.1 * s);
  }
  return { P, y: groundY(P, 0, rig) };
}

// saat bakma / esneme (5 sn): sol bileği göğüs önüne kaldırıp saate bakar; sonra kollar yukarı gerilir, baş geriye, ağız geniş açılır, gözler kapanır
function watchYawn(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const w = ease01((u - 0.03) / 0.12) - ease01((u - 0.40) / 0.10);
  const ys = ease01((u - 0.52) / 0.15) - ease01((u - 0.80) / 0.12);
  standLegs(P, m);
  torso(P, 3 + 4 * w - 10 * ys, 0, 0);
  bend(P, 'neck01', 14 * w - 12 * ys); bend(P, 'head', 6 * w - 8 * ys);
  face(P, rig, { jaw: 28 * ys, brow: 0.4 * ys, lid: 0.8 * ys });
  const qR = spineQ(P);
  const [SL] = fk(rig, P, ['upperarm01_L']);
  const hR = HANG(S.R);
  armChain(P, 'R', rig, hR.U.clone().lerp(V3(S.R * 0.5, 1, 0.1), ys), hR.F.clone().lerp(V3(S.R * 0.3, 1, 0.15), ys), qR);
  grip(P, 'R', rig, 0.8 * ys);
  const sx = S.L, Lh = armLen(rig, 'L');
  const restT = SL.clone().add(V3(sx * 0.10 * Lh, -0.98 * Lh, 0.10 * Lh));
  const watchT = SL.clone().add(V3(-sx * 0.35 * Lh, -0.30 * Lh, 0.55 * Lh));
  const { dirU, dirF } = reachDirs(rig, 'L', restT.lerp(watchT, w), V3(sx * 0.5, -1, 0), SL);
  const U = dirU.clone().normalize().lerp(V3(sx * 0.5, 1, 0.1).normalize(), ys), F = dirF.clone().normalize().lerp(V3(sx * 0.3, 1, 0.15).normalize(), ys);
  const H = V3(-sx * 0.2, -1, 0.1).lerp(V3(-sx * 0.9, 0.1, 0.3), w).lerp(V3(sx * 0.3, 1, 0.2), ys);
  const N = V3(-sx, 0, 0).lerp(V3(0, -1, -0.1), w).lerp(V3(0, 0, 1), ys);
  armHand(P, 'L', rig, U, F, H, handN('L', N), qR);
  grip(P, 'L', rig, 0.8 * ys);
  return { P, y: groundY(P, 0, rig) };
}

// ---- Kategori 10: spor ve kondisyon ----
// değerleri sırayla bir sonrakine geçirir: chain(a, [[w1, b1], [w2, b2], ...])
const chain = (a, steps) => { let v = a; for (const [w, b] of steps) v = mix(v, b, w); return v; };

// yüzü yere dönük yatay duruşta (şınav) kök açısı: el ile ayak ucu aynı zemine değsin
function proneTh(rig, S0, A, U, F, Lu, Lf, fl) {
  const rp = rig.rootPos;
  const g = th => {
    const c = Math.cos(th * D), sn = Math.sin(th * D);
    const Y = p => rp.y + (p.y - rp.y) * c - (p.z - rp.z) * sn;
    return (Y(S0) + Lu * U.y + Lf * F.y) - (Y(A) - fl * sn);
  };
  let lo = 40, hi = 89.5;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (g(mid) > 0) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// esneme / ısınma (7 sn): kollar yukarı, yana eğilme (sağ-sol); öne eğilip parmak uçlarına uzanma; kollar yanda gövde dönüşü
function warmup(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const up = ease01((u - 0.02) / 0.08) - ease01((u - 0.34) / 0.06);
  const side = up * Math.sin(TAU * cl01((u - 0.10) / 0.22));
  const fold = ease01((u - 0.38) / 0.12) - ease01((u - 0.54) / 0.10);
  const tw = ease01((u - 0.64) / 0.05) - ease01((u - 0.94) / 0.05);
  const twS = tw * Math.sin(TAU * cl01((u - 0.68) / 0.24));
  standLegs(P, m);
  torso(P, 70 * fold + 2, 36 * twS, 22 * side);
  bend(P, 'neck01', 22 * fold); add(P, 'head', 0, -14 * twS, 0);
  const qR = spineQ(P);
  const ZA = V3(0, 0, 1), YA = V3(0, 1, 0);
  for (const k of ['L', 'R']) {
    const sx = S[k], h = HANG(sx);
    const upU = V3(sx * 0.12, 1, 0).applyAxisAngle(ZA, 22 * side * D);
    const upF = V3(sx * 0.05, 1, 0).applyAxisAngle(ZA, 22 * side * D);
    const twV = V3(sx, 0.05, 0.12).applyAxisAngle(YA, -36 * twS * D * 0.8);
    const U = h.U.clone().lerp(upU, up).lerp(V3(sx * 0.05, -1, 0.35), fold).lerp(twV, tw);
    const F = h.F.clone().lerp(upF, up).lerp(V3(sx * 0.05, -1, 0.35), fold).lerp(twV, tw);
    armChain(P, k, rig, U, F, qR);
  }
  return { P, y: groundY(P, 0, rig) };
}

// şınav (3,2 sn, 2 tekrar): yüz aşağı, eller omuz altında, ayak parmak uçlarında; dirsekler bükülüp gövde iner, itip yükselir
function pushup(t, m) {
  const P = {}, u = t % 1, rig = m.rig, rp = rig.rootPos;
  const dip = 0.5 - 0.5 * Math.cos(TAU * 2 * u);
  legsIn(P, 3);
  bend(P, 'neck01', -20); bend(P, 'head', -10);
  const Lu = rig.head['upperarm01_L'].distanceTo(rig.head['lowerarm01_L']), Lf = rig.head['lowerarm01_L'].distanceTo(rig.head['wrist_L']);
  const fl = 0.2 * m.legLen;
  const [S0, A] = fk(rig, P, ['upperarm01_L', 'foot_L']);
  const dirs = d => {
    const b = 64 * D * d, g = Math.asin(Math.min(0.95, (Lu / Lf) * Math.sin(b)));
    return { U: V3(0, -Math.cos(b), -Math.sin(b)), F: V3(0, -Math.cos(g), Math.sin(g)) };
  };
  const d0 = dirs(0), d1 = dirs(dip);
  const th0 = proneTh(rig, S0, A, d0.U, d0.F, Lu, Lf, fl), th = proneTh(rig, S0, A, d1.U, d1.F, Lu, Lf, fl);
  const sn = Math.sin(th * D), c = Math.cos(th * D), sn0 = Math.sin(th0 * D), c0 = Math.cos(th0 * D);
  const toeZ = (sv, cv) => (A.y - rp.y) * sv + (A.z + fl - rp.z) * cv;
  const y = rig.ground - (rp.y + (A.y - rp.y) * c - (A.z - rp.z) * sn - fl * sn);
  const z = toeZ(sn0, c0) - toeZ(sn, c);                       // ayak uçları yerinde kalır, gövde pivot yapar
  const qA = eulerQ([th, 0, 0]).multiply(spineQ(P));
  for (const k of ['L', 'R']) {
    const sx = S[k];
    const U = d1.U.clone(); U.x = sx * 0.15 * dip;
    const F = d1.F.clone(); F.x = -sx * 0.05 * dip;
    armHand(P, k, rig, U, F, V3(0, 0, 1), handN(k, V3(0, -1, 0)), qA);
    grip(P, k, rig, 0.1);
  }
  return { P, y, z, rootRot: [th, 0, 0] };
}

// mekik (4,4 sn, 2 tekrar): sırt üstü, dizler bükülü ayaklar yerde, kollar dizlere uzanır, gövde yukarı kalkar
function situp(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const r = 0.5 - 0.5 * Math.cos(TAU * 2 * u);
  legsIn(P, 4);
  dleg(P, 'L', 62, 105, m, 3); dleg(P, 'R', 62, 105, m, 3);
  torso(P, 62 * r, 0, 0);
  bend(P, 'neck01', 18 * r); bend(P, 'head', 0);
  const qA = eulerQ([-90, 0, 0]).multiply(spineQ(P));
  for (const k of ['L', 'R']) {
    const sx = S[k];
    const U = V3(sx * 0.12, -0.15 + 0.45 * r, 1), F = V3(sx * 0.10, -0.12 + 0.40 * r, 1);
    armChain(P, k, rig, U, F, qA);
  }
  return { P, y: groundY(P, -90, rig), rootRot: [-90, 0, 0] };
}

// fırlatma / yakalama (4 sn): sağ kol geri çekilip fırlatır, adım atılır; sonra iki el öne uzanıp topu yakalar, göğse çeker
function throwCatch(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const s1 = ease01((u - 0.04) / 0.14), s2 = ease01((u - 0.18) / 0.07), s3 = ease01((u - 0.25) / 0.09), s4 = ease01((u - 0.40) / 0.12);
  const c1 = ease01((u - 0.52) / 0.10), c2 = ease01((u - 0.66) / 0.08), c3 = ease01((u - 0.74) / 0.10), c4 = ease01((u - 0.88) / 0.10);
  const stp = ease01((u - 0.12) / 0.10) - ease01((u - 0.46) / 0.12);
  legsIn(P, 8);
  dleg(P, 'L', 4 + 22 * stp, 8 + 14 * stp, m, 0);
  dleg(P, 'R', -2 - 10 * stp, 6 + 20 * stp, m, 0);
  const yaw = chain(0, [[s1, -24], [s2, 22], [s3, 6], [s4, 0]]);
  const ln = chain(3, [[s1, 2], [s2, 12], [s3, 16], [s4, 3], [c2, 8], [c3, 5], [c4, 3]]);
  torso(P, ln, yaw, 0);
  add(P, 'head', 0, -0.6 * yaw, 0);
  const qR = spineQ(P);
  const [SL, SR] = fk(rig, P, ['upperarm01_L', 'upperarm01_R']);
  for (const k of ['L', 'R']) {
    const sx = S[k], Lh = armLen(rig, k), S0 = k === 'L' ? SL : SR;
    const at = (a, b, c) => S0.clone().add(V3(a * Lh, b * Lh, c * Lh));
    const rest = at(sx * 0.10, -0.98, 0.10);
    const ready = at(-sx * 0.15, -0.30, 0.55), ext = at(-sx * 0.10, 0.0, 0.95), chest = at(-sx * 0.25, -0.50, 0.40);
    let T, g;
    if (k === 'R') {
      const wind = at(sx * 0.50, 0.55, -0.55), rel = at(sx * 0.10, 0.85, 0.75), fol = at(-sx * 0.35, -0.55, 0.55);
      T = rest.clone().lerp(wind, s1).lerp(rel, s2).lerp(fol, s3).lerp(rest, s4);
      g = 0.6 * cl01(1 - s3 + c3);                                   // top elde, bırakılır, tekrar yakalanır
    } else {
      const fwd = at(-sx * 0.05, 0.15, 0.90);
      T = rest.clone().lerp(fwd, s1).lerp(rest, s3);
      g = 0.5 * cl01(c3 * (1 - c4));
    }
    T.lerp(ready, c1).lerp(ext, c2).lerp(chest, c3).lerp(rest, c4);
    const { dirU, dirF } = reachDirs(rig, k, T, V3(sx * 0.5, -1, -0.1), S0);
    armHand(P, k, rig, dirU, dirF, dirF.clone().normalize(), handN(k, V3(-sx, 0, 0)), qR);
    grip(P, k, rig, g);
  }
  return { P, y: groundY(P, 0, rig) };
}

// yüzme - kulaç (2,4 sn): yüz aşağı yatay, kollar sırayla daire çizer, ayaklar çırpar, gövde yana yatar, baş nefes için döner
function swim(t, m) {
  const P = {}, u = t % 1, rig = m.rig, a = TAU * u, th = 86;
  legsIn(P, 3);
  for (const k of ['L', 'R']) {
    const s = Math.sin(3 * a + (k === 'L' ? 0 : Math.PI));
    dleg(P, k, 12 * s, 14 + 12 * s, m, 0);
  }
  torso(P, 0, 28 * Math.sin(a), 0);
  bend(P, 'neck01', -24); bend(P, 'head', -8);
  add(P, 'head', 0, -14 * Math.sin(a) + 38 * bump(u, 0.62, 0.14), 0);
  const qA = eulerQ([th, 0, 0]).multiply(spineQ(P));
  for (const k of ['L', 'R']) {
    const sx = S[k], psi = a + (k === 'L' ? 0 : Math.PI);
    const rec = Math.max(0, -Math.sin(psi));                         // kol su üstünde ileri taşınırken
    const dd = V3(sx * 0.10, -Math.sin(psi), Math.cos(psi));
    const U = dd.clone().add(V3(sx * 0.4 * rec, 0, 0));
    const F = dd.clone().add(V3(0, -0.6 * rec, 0));
    armChain(P, k, rig, U, F, qA);
  }
  return { P, y: groundY(P, th, rig) + 0.5 * m.legLen + 0.01 * m.legLen * Math.sin(2 * a), rootRot: [th, 0, 0] };
}

// depar (0,5 sn): koşudan geniş adım, yüksek diz, güçlü kol sallama, gövde öne yatık
function sprint(t, m) {
  const r = gait(t, m, { armAdd: 48, thigh: 62, knee0: 14, knee: 105, arm: 52, elbow: 85, elbowV: 8, inward: 24, roll: -45, legIn: 9,
    lean: 20, twist: 12, sway: 1.5, bob: 0, swayX: 0.006 });
  return { P: r.P, y: groundY(r.P, 0, m.rig), x: r.x };
}

// gizli yürüme (1,8 sn): dizler bükülü alçak duruş, gövde öne eğik, yavaş adımlar, baş etrafı kollar
function sneak(t, m) {
  const a = TAU * (t % 1);
  const r = gait(t, m, { armAdd: 30, thigh: 18, knee0: 38, knee: 20, arm: 8, elbow: 60, elbowV: 8, inward: 14, roll: -25, legIn: 8,
    lean: 14, twist: 5, sway: 1, bob: 0, swayX: 0.006 });
  const P = r.P;
  for (const k of ['L', 'R']) { swing(P, 'upperleg01_' + k, 18); bend(P, 'foot_' + k, 0.8 * 18); }   // uyluklar öne, ayak yere paralel
  bend(P, 'neck01', -6); add(P, 'head', 0, 18 * Math.sin(a), 0);
  return { P, y: groundY(P, 0, m.rig), x: r.x };
}

// ---- Kategori 11: geçiş ve dönüş ----
// yürümeye başlama / durma (5 sn): ayakta bekler, ağırlık öne verilip adımlar hızlanır, yürür, adımlar yavaşlayıp durur
function startStop(t, m) {
  const u = t % 1, rig = m.rig;
  const w = ease01((u - 0.10) / 0.28) - ease01((u - 0.62) / 0.28);
  const r = gait(3 * u, m, {
    armAdd: mix(10, 28, w), thigh: 28 * w, knee0: 5 * w, knee: 42 * w, arm: 20 * w, elbow: -22 * w, elbowV: 22 * w,
    inward: 8 * w, roll: -20 * w, legIn: 9, lean: 3 * w, twist: 6 * w, sway: 2 * w, bob: -0.02 * w, swayX: 0.012 * w });
  const P = r.P;
  bend(P, 'spine04', 5 * bump(u, 0.20, 0.10) + 3 * bump(u, 0.78, 0.10) * -1);   // başlarken öne, dururken hafif geriye
  return { P, y: groundY(P, 0, rig) + r.y, x: r.x };
}

// oturmaya geçiş / ayağa kalkma (6 sn): gövde öne eğilir, kalça geriye-aşağı iner, oturur; bir süre bekler; kollar destek verip ayağa kalkar
function sitStand(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const sv = ease01((u - 0.10) / 0.25) - ease01((u - 0.60) / 0.25);          // 0: ayakta, 1: oturmuş
  const tr = 4 * sv * (1 - sv);                                             // geçişin ortasında 1
  const fa = 90 * sv;
  legsIn(P, 8);
  for (const k of ['L', 'R']) legPose(P, k, fa, 0);
  torso(P, 22 * tr + 8 * sv, 0, 0);
  bend(P, 'neck01', -8 * tr);
  const qR = spineQ(P);
  for (const k of ['L', 'R']) {
    const sx = S[k];
    const U = V3(sx * 0.15, -1, 0.05).lerp(V3(sx * 0.15, -0.6, 0.8), tr);
    const F = V3(sx * 0.10, -1, 0.10).lerp(V3(sx * 0.10, -0.85, 0.5), sv).lerp(V3(sx * 0.10, -0.2, 1), tr);
    armChain(P, k, rig, U, F, qR);
  }
  // ayaklar yerinde kalır: kalça geriye gider
  return { P, y: groundY(P, 0, rig), z: -m.thigh * Math.sin(fa * D) };
}

// 90° / 180° dönme (6 sn): önce 90° sağa, sonra 180° sola, sonra 90° sağa dönüp başa gelir; baş dönüşe önden başlar, ayaklar küçük adımlarla döner
function turnAround(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const phi = x => chain(0, [[ease01((x - 0.04) / 0.16), 90], [ease01((x - 0.30) / 0.28), -90], [ease01((x - 0.70) / 0.16), 0]]);
  const ph = phi(u), hv = phi(u + 0.04) - ph;
  const sp = cl01(Math.abs(hv) / 12), c = 0.1 * ph;
  legsIn(P, 8);
  dleg(P, 'L', 4 + 14 * sp * Math.sin(c), 8 + 20 * sp * Math.max(0, Math.sin(c)), m, 0);
  dleg(P, 'R', -2 - 14 * sp * Math.sin(c), 6 + 20 * sp * Math.max(0, -Math.sin(c)), m, 0);
  const lead = Math.max(-40, Math.min(40, 0.9 * hv));
  torso(P, 3, 0.35 * lead, 0);
  add(P, 'head', 0, 0.6 * lead, 0);
  const qR = spineQ(P);
  for (const k of ['L', 'R']) { const h = HANG(S[k]); armChain(P, k, rig, h.U, h.F, qR); }
  return { P, y: groundY(P, 0, rig), rootRot: [0, ph, 0] };
}

export const CATEGORIES = [
  { id: 'temel', name: '1. Temel hareketler' },
  { id: 'durus', name: '2. Duruşlar' },
  { id: 'elkol', name: '3. El ve kol' },
  { id: 'govde', name: '4. Gövde ve nesne' },
  { id: 'ifade', name: '5. İfade' },
  { id: 'dans', name: '6. Dans' },
  { id: 'dovus', name: '7. Aksiyon ve dövüş' },
  { id: 'tepki', name: '8. Tepki ve hasar' },
  { id: 'gunluk', name: '9. Günlük ve sosyal etkileşim' },
  { id: 'spor', name: '10. Spor ve kondisyon' },
  { id: 'gecis', name: '11. Geçiş ve dönüş' },
  { id: 'cift', name: '12. Çift hareketler' },
  { id: 'yetiskin', name: '13. +18 Yetişkin (çift)' },
];
// dur: döngü süresi (sn)
// ---- Sosyal etkileşim hareketleri (tek karakter; karşıdaki kişi kameranın önünde varsayılır) ----
// k koluyla, omuza göre kol boyu katı olarak verilen (yana, yukarı, öne) bilek hedefine uzanır. Yana: sx yönü dışarıdır.
function reachTo(P, rig, k, qR, S0, off, bendDir, H, N, aim) {
  const Lh = armLen(rig, k), tgt = S0.clone().add(V3(off[0] * Lh, off[1] * Lh, off[2] * Lh));
  const R = reachDirs(rig, k, tgt, bendDir);
  armHand(P, k, rig, R.dirU, R.dirF, H, N, qR, aim);
}
const socialBase = (P, m, ln, smile, u, env) => {
  standLegs(P, m); torso(P, 3 + ln * env, 0, 0);
  face(P, m.rig, { smile: smile * env, lid: blink(u, 2) });
  return spineQ(P);
};
const handR = (rig, sx, P) => fk(rig, P, ['upperarm01_R'])[0];

// el sıkışma (4 sn): sağ el öne uzanır, 3 kez sallanır, geri iner
function handshake(t, m) {
  const P = {}, u = t % 1, rig = m.rig, sx = S.R;
  const e = ease01(u / 0.25) - ease01((u - 0.75) / 0.25);
  const qR = socialBase(P, m, 2, 0.45, u, e);
  const sh = e * Math.sin(TAU * 3 * Math.min(1, Math.max(0, (u - 0.28) / 0.44))) * (u > 0.28 && u < 0.72 ? 1 : 0);
  const S0 = handR(rig, sx, P);
  const H = V3(0, 0.12, 1), Nn = V3(-sx, 0, 0);
  const rest = V3(sx * 0.10, -0.98, 0.10), hold = V3(-sx * 0.12, -0.50 + 0.07 * sh, 0.86);
  const o = rest.clone().lerp(hold, e);
  reachTo(P, rig, 'R', qR, S0, [o.x, o.y, o.z], V3(sx * 0.3, -1, -0.1), V3(0, 0, 1).lerp(H, e), V3(-sx, 0, 0).lerp(Nn, e), 'finger3-3');
  armChain(P, 'L', rig, HANG(S.L).U, HANG(S.L).F, qR);
  return { P, y: groundY(P, 0, rig) };
}

// high five (2,4 sn): sağ el baş hizasına kalkar, öne çarpar, iner
function highFive(t, m) {
  const P = {}, u = t % 1, rig = m.rig, sx = S.R;
  const e = ease01(u / 0.3) - ease01((u - 0.72) / 0.28);
  const hit = Math.exp(-Math.pow((u - 0.42) / 0.05, 2));
  const qR = socialBase(P, m, 3, 0.6, u, e);
  const S0 = handR(rig, sx, P);
  const rest = V3(sx * 0.10, -0.98, 0.10), up = V3(-sx * 0.05, 0.36 + 0.04 * hit, 0.55 + 0.20 * hit);
  const o = rest.clone().lerp(up, e);
  reachTo(P, rig, 'R', qR, S0, [o.x, o.y, o.z], V3(sx * 0.6, -1, -0.2), V3(0, 1, 0.1), V3(0, 0.1, 1), 'finger3-3');
  armChain(P, 'L', rig, HANG(S.L).U, HANG(S.L).F, qR);
  add(P, 'head', -2 * e, 0, 0);
  return { P, y: groundY(P, 0, rig) };
}

// kucak açma (4 sn): iki kol yana-öne açılır, bir süre bekler, kapanır
function openArms(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const e = ease01(u / 0.3) - ease01((u - 0.78) / 0.22);
  const br = Math.sin(TAU * 2 * u) * e;
  const qR = socialBase(P, m, 3, 0.7, u, e);
  for (const k of ['L', 'R']) {
    const sx = S[k], S0 = fk(rig, P, ['upperarm01_' + k])[0];
    const rest = V3(sx * 0.10, -0.98, 0.10), open = V3(sx * 0.95, -0.12 + 0.02 * br, 0.50);
    const o = rest.clone().lerp(open, e);
    reachTo(P, rig, k, qR, S0, [o.x, o.y, o.z], V3(sx * 0.2, -1, -0.3), V3(sx * 0.4, 0.2, 1).lerp(V3(-sx * 0.1, -1, 0.1), 1 - e), handN(k, V3(-sx * 0.3, 0, 1).lerp(V3(-sx, -0.6, 0), 1 - e)), 'finger3-3');
  }
  add(P, 'head', -3 * e, 0, 0);
  return { P, y: groundY(P, 0, rig) };
}

// öpücük gönderme (3,2 sn): el dudaklara, sonra öne-yukarı savrulur
function blowKiss(t, m) {
  const P = {}, u = t % 1, rig = m.rig, sx = S.R;
  const toLip = ease01(u / 0.22) - ease01((u - 0.30) / 0.14);
  const thr = ease01((u - 0.34) / 0.16) - ease01((u - 0.72) / 0.24);
  const e = Math.max(toLip, thr);
  const qR = socialBase(P, m, 1, 0.5, u, e);
  const S0 = handR(rig, sx, P);
  const rest = V3(sx * 0.10, -0.98, 0.10);
  const lip = V3(-sx * 0.22, 0.02, 0.30), out = V3(-sx * 0.30, 0.30, 0.85);
  const o = rest.clone().lerp(lip, toLip).lerp(out, thr);
  const H = V3(-sx * 0.5, 0.8, -0.2).lerp(V3(0, 0.3, 1), thr);
  reachTo(P, rig, 'R', qR, S0, [o.x, o.y, o.z], V3(sx * 0.5, -1, -0.2), H, V3(-sx * 0.4, 0.3, -0.8).lerp(V3(0, 0.8, 0.4), thr), 'finger3-3');
  add(P, 'head', 3 * (toLip + thr), 4 * thr, 3 * thr);
  armChain(P, 'L', rig, HANG(S.L).U, HANG(S.L).F, qR);
  return { P, y: groundY(P, 0, rig) };
}

// kalp işareti (4 sn): iki el göğüs önünde, parmak uçları ve başparmaklar birleşir
function heartSign(t, m) {
  const P = {}, u = t % 1, rig = m.rig;
  const e = ease01(u / 0.25) - ease01((u - 0.78) / 0.22);
  const pulse = 1 + 0.04 * Math.sin(TAU * 3 * u) * e;
  const qR = socialBase(P, m, 1, 0.6, u, e);
  for (const k of ['L', 'R']) {
    const sx = S[k], S0 = fk(rig, P, ['upperarm01_' + k])[0];
    const rest = V3(sx * 0.10, -0.98, 0.10), up = V3(-sx * 0.20 * pulse, -0.15, 0.62);
    const o = rest.clone().lerp(up, e);
    reachTo(P, rig, k, qR, S0, [o.x, o.y, o.z], V3(sx * 0.5, -1, -0.2), V3(-sx * 0.6, 0.8, 0.15).lerp(V3(sx * 0.1, -1, 0.1), 1 - e), handN(k, V3(-sx * 0.5, 0, -0.8).lerp(V3(-sx, -0.6, 0), 1 - e)), 'finger3-3');
  }
  return { P, y: groundY(P, 0, rig) };
}

// kol bükük yürüme (1,1 sn): sol kol dirsekten bükülü ve öne açık (kol kola girmek için); sağ kol normal sallanır
function walkArmCrook(t, m) {
  const r = walk(t, m), P = r.P, rig = m.rig, qR = spineQ(P);
  const sx = S.L, S0 = fk(rig, P, ['upperarm01_L'])[0];
  reachTo(P, rig, 'L', qR, S0, [sx * 0.42, -0.50, 0.55], V3(sx * 0.5, -1, -0.2), V3(-sx * 0.2, -0.4, 1), handN('L', V3(-sx, 0.3, 0)), 'finger3-3');
  for (const f of [2, 3, 4, 5]) curl(P, 'L', rig, f, [25, 35, 25]);
  return r;
}

// ================= Kategori 12: çift hareketler =================
// Her hareket iki kliptir: erkek rolü ve kadın rolü. İkisi aynı dünya düzleminde (merkez = ikisinin ortası) üretilir;
// iki GLB sahnede aynı orijine konunca bedenler birbirine temas eder. Eşin ölçüsü kendi iskeletinden
// PAIR_RATIO (kadın boyu / erkek boyu) ile ölçeklenmiş sanal iskeletle hesaplanır.
const PAIR_RATIO = 0.93;
const _pairRig = new WeakMap();
function scaledRig(rig, s) {
  const H = rig.head;
  const sig = [H['head'].y, H['wrist_L'].x, H['foot_L'].y, H['upperarm01_L'].x, H['spine03'].z, rig.ground, rig.chestF, s].map(v => v.toFixed(5)).join('|');
  const c = _pairRig.get(rig); if (c && c.sig === sig) return c.r;
  const r = new Rig(rig.defs);
  for (const n in H) r.head[n] = H[n].clone().multiplyScalar(s);
  r.reset(); r.root.updateMatrixWorld(true);
  r.legLen = rig.legLen * s; r.thigh = rig.thigh * s; r.rootPos = r.root.position.clone();
  r.ground = rig.ground * s; r.minZ = rig.minZ * s; r.chestF = rig.chestF * s; r.chestB = rig.chestB * s;
  _pairRig.set(rig, { sig, r }); return r;
}
const _Y = new THREE.Vector3(0, 1, 0);
// Çift düzleminde bir beden: kök konumu (wx, wz) ve dönüşü (yaw) ile dünyaya yerleşir.
class Body {
  constructor(rig) {
    this.rig = rig; this.P = {}; this.wx = 0; this.wz = 0; this.yaw = 0; this.y = 0; this.dy = 0;
    this.m = { legLen: rig.legLen, thigh: rig.thigh, rig }; this.q = new THREE.Quaternion(); this.qi = new THREE.Quaternion();
  }
  place(wx, wz, yaw) { this.wx = wx; this.wz = wz; this.yaw = yaw; this.q.setFromAxisAngle(_Y, yaw * D); this.qi.copy(this.q).invert(); }
  settle() { this.y = groundY(this.P, 0, this.rig); }
  rootW() { const r = this.rig.rootPos; return V3(this.wx, r.y + this.y + this.dy, this.wz); }
  toWorld(p) { const r = this.rig.rootPos; return p.clone().sub(r).applyQuaternion(this.q).add(this.rootW()); }
  toLocal(w) { return w.clone().sub(this.rootW()).applyQuaternion(this.qi).add(this.rig.rootPos); }
  dirL(v) { return v.clone().applyQuaternion(this.qi); }
  fwd() { return V3(0, 0, 1).applyQuaternion(this.q); }
  left() { return V3(1, 0, 0).applyQuaternion(this.q); }
  fkW(names) { return fk(this.rig, this.P, names).map(p => this.toWorld(p)); }
  torsoQ() { return spineQ(this.P); }
  // gövde ekseninden (kemik) göğüs yüzeyine / sırta kök-yerel z uzaklığı
  front(bone) { return this.rig.rootPos.z + this.rig.chestF - this.rig.head[bone].z; }
  back(bone) { return this.rig.head[bone].z - (this.rig.rootPos.z - this.rig.chestB); }
  // gövde yerel ofseti (x sol, y yukarı, z ileri; gövde eğimiyle döner) -> dünya noktası
  onTorso(bone, off) {
    const p = fk(this.rig, this.P, [bone])[0];
    return this.toWorld(p.add(V3(off[0], off[1], off[2]).applyQuaternion(this.torsoQ())));
  }
  handLen(k) { return this.rig.head['wrist_' + k].distanceTo(this.rig.head['finger3-3_' + k]); }
  hang(k) { armChain(this.P, k, this.rig, HANG(S[k]).U, HANG(S[k]).F, this.torsoQ()); }
  // k eli: avuç merkezi cW dünya noktasına, parmaklar Hw, avuç dışa normali Nw, dirsek bendW yönüne
  reach(k, cW, bendW, Hw, Nw, aim = 'finger3-3') {
    const rig = this.rig, qR = this.torsoQ(), Hn = Hw.clone().normalize();
    const wristW = cW.clone().sub(Hn.clone().multiplyScalar(0.5 * this.handLen(k)));
    const S0 = fk(rig, this.P, ['upperarm01_' + k])[0];
    const R = reachDirs(rig, k, this.toLocal(wristW), this.dirL(bendW), S0);
    armHand(this.P, k, rig, R.dirU, R.dirF, this.dirL(Hw), handN(k, this.dirL(Nw)), qR, aim);
  }
  out() { const r = this.rig.rootPos; return { P: this.P, y: this.y, x: this.wx - r.x, z: this.wz - r.z, rootRot: [0, this.yaw, 0] }; }
}
const palm = (b, k) => b.fkW(['wrist_' + k, 'finger3-3_' + k]);
// İki bedeni yüzleştirir: A +X'e, B -X'e bakar; gövde yüzeyleri (bone seviyesinde) arasında gap kalır, merkez x=0.
// Kökleri x ekseninde yerleştirir; yanal kaymalar (dz) kök z'sine eklenir.
function faceOff(A, B, bone, gap, dzA = 0, dzB = 0) {
  A.place(0, dzA, 90); B.place(0, dzB, -90);
  const ax = A.fkW([bone])[0].x + A.front(bone), bx = B.fkW([bone])[0].x - B.front(bone);
  const d = (gap - bx + ax) / 2;                      // B - A kök farkı = 2d, merkez x=0
  A.place(-d, dzA, 90); B.place(d, dzB, -90);
}
const stand = (b, ln, smile, u, e) => {
  standLegs(b.P, b.m); torso(b.P, ln, 0, 0);
  face(b.P, b.rig, { smile: smile * e, lid: blink(u, 2) });
};
const hands = (b, ks, flat = 1) => { for (const k of ks) for (const f of [2, 3, 4, 5]) curl(b.P, k, b.rig, f, [8 * flat, 12 * flat, 8 * flat]); };

// sarılma (4 sn): yüz yüze yaklaşır, kollar sırta dolanır, hafif sıkar, bırakır
function pairHug(u, A, B) {
  const e = ease01(u / 0.28) - ease01((u - 0.76) / 0.24), sq = e * (0.5 - 0.5 * Math.cos(TAU * 2 * u));
  for (const b of [A, B]) { stand(b, 4 + 7 * e + 1.5 * sq, 0.6, u, e); add(b.P, 'head', 2 * e, -28 * e, 4 * e); }
  faceOff(A, B, 'spine02', 0.25 - 0.08 * sq);
  A.settle(); B.settle();
  hugArms(A, B, e);
}
// iki kol karşı bedenin sırtına dolanır (e: 0 kollar iner, 1 sırtta)
function hugArms(A, B, e) {
  const w = 2 * A.rig.head['upperarm01_L'].x;
  const arms = (X, Y) => {
    for (const [k, lvl, lx] of [['R', 'spine01', 0.30], ['L', 'spine03', -0.22]]) {
      const sx = S[k], back = Y.onTorso(lvl, [lx * w, 0, -Y.back(lvl) - 0.05]);
      const bend = X.left().multiplyScalar(-sx * 0.8).add(V3(0, -0.6, 0)).add(X.fwd().multiplyScalar(-0.2));
      const rest = X.fkW(['wrist_' + k])[0];
      const H = Y.left().multiplyScalar(-Math.sign(lx) * 0.8).add(V3(0, 0.4, 0));
      X.reach(k, rest.clone().lerp(back, e), bend, H, Y.fwd());
    }
  };
  arms(A, B); arms(B, A);
}
const armL = b => b.rig.head['upperarm01_R'].distanceTo(b.rig.head['lowerarm01_R']) + b.rig.head['lowerarm01_R'].distanceTo(b.rig.head['wrist_R']);

// el sıkışma (4 sn): sağ eller ortada buluşur, 3 kez sallanır, bırakır
function pairShake(u, A, B) {
  const e = ease01(u / 0.25) - ease01((u - 0.75) / 0.25);
  const sh = e * Math.sin(TAU * 3 * cl01((u - 0.28) / 0.44)) * (u > 0.28 && u < 0.72 ? 1 : 0);
  for (const b of [A, B]) stand(b, 2, 0.45, u, e);
  const Lh = armL(A), w = 2 * A.rig.head['upperarm01_L'].x;
  faceOff(A, B, 'spine02', 0.95 * Lh, -0.25 * w, 0.25 * w);
  A.settle(); B.settle();
  const sy = (A.fkW(['upperarm01_R'])[0].y + B.fkW(['upperarm01_R'])[0].y) / 2;
  const my = sy - 0.5 * Lh + 0.07 * sh;
  for (const [X, sgn] of [[A, 1], [B, -1]]) {
    const rest = X.fkW(['wrist_R'])[0], M = V3(0, my, sgn * 0.04 * Lh);
    X.reach('R', rest.clone().lerp(M, e), X.left().multiplyScalar(-0.3).add(V3(0, -1, -0.1)), X.fwd().add(V3(0, 0.12, 0)), X.left());
    hands(X, ['R'], 2 * e);
    X.hang('L');
  }
}

// high five (3 sn): sağ eller baş hizasında ortada çarpışır
function pairHighFive(u, A, B) {
  const e = ease01(u / 0.3) - ease01((u - 0.72) / 0.28), hit = Math.exp(-Math.pow((u - 0.42) / 0.05, 2));
  for (const b of [A, B]) { stand(b, 3, 0.6, u, e); add(b.P, 'head', -2 * e, 0, 0); }
  const Lh = armL(A), w = 2 * A.rig.head['upperarm01_L'].x;
  faceOff(A, B, 'spine02', 1.0 * Lh, -0.25 * w, 0.25 * w);
  A.settle(); B.settle();
  const sy = (A.fkW(['upperarm01_R'])[0].y + B.fkW(['upperarm01_R'])[0].y) / 2;
  for (const [X, sgn] of [[A, 1], [B, -1]]) {
    const rest = X.fkW(['wrist_R'])[0], M = V3(-sgn * 0.03 * hit, sy + 0.25 * Lh, 0);
    X.reach('R', rest.clone().lerp(M, e), X.left().multiplyScalar(-0.6).add(V3(0, -1, -0.2)), V3(0, 1, 0).add(X.fwd().multiplyScalar(0.2)), X.fwd());
    X.hang('L');
  }
}

// uzun dudak öpücüğü (6 sn, yalnızca yetişkin): yüz yüze, kollar sırtta, başlar karşıt yöne eğik, dudaklar buluşur ve bir süre kalır
const setKissPose = (b, ln, hp, yaw, roll) => {
  b.P = {}; standLegs(b.P, b.m); torso(b.P, ln, 0, 0);
  bend(b.P, 'neck01', hp * 0.5); bend(b.P, 'head', hp * 0.5); add(b.P, 'head', 0, yaw, roll);
};
const mouthW = b => { const [a, c] = b.fkW(['oris01', 'oris02']); return a.add(c).multiplyScalar(0.5); };
// gövde eğimi ve baş eğimini, ağız hedefe değene kadar ayarlar (koordinat inişi)
function kissSolve(b, T, yaw, roll) {
  let ln = 12, hp = 0, c = Infinity; const st = [8, 8];
  const cost = (l, h) => { setKissPose(b, l, h, yaw, roll); const d = mouthW(b).sub(T); d.z = 0; return d.length(); };
  c = cost(ln, hp);
  for (let it = 0; it < 16; it++) {
    for (let p = 0; p < 2; p++) for (const sg of [1, -1]) {
      const l = Math.min(30, Math.max(0, ln + (p === 0 ? sg * st[0] : 0))), h = Math.min(40, Math.max(-40, hp + (p === 1 ? sg * st[1] : 0)));
      const cc = cost(l, h); if (cc < c) { c = cc; ln = l; hp = h; }
    }
    st[0] *= 0.7; st[1] *= 0.7;
  }
  setKissPose(b, ln, hp, yaw, roll);
  return { ln, hp, dz: T.z - mouthW(b).z };   // başı çevirmek ağızları yana kaydırır: gövde yanal kayarak telafi eder
}
function pairKiss(u, A, B) {
  const e = ease01(u / 0.3) - ease01((u - 0.8) / 0.2), yaw = -14, roll = -4;
  for (const b of [A, B]) setKissPose(b, 14, 0, 0, 0);
  faceOff(A, B, 'spine02', 0.25);
  A.settle(); B.settle();
  const T = mouthW(A).add(mouthW(B)).multiplyScalar(0.5);
  const sA = kissSolve(A, T.clone().add(V3(-0.06, 0, 0)), yaw, roll), sB = kissSolve(B, T.clone().add(V3(0.06, 0, 0)), yaw, roll);
  const mv = 1.5 * Math.sin(TAU * 3 * u) * e;
  for (const [b, s] of [[A, sA], [B, sB]]) {
    b.place(b.wx, b.wz + e * s.dz, b.yaw);
    setKissPose(b, 3 + e * (s.ln - 3), e * s.hp, e * yaw, e * roll + mv);
    face(b.P, b.rig, { smile: 0, lid: 0.9 * e });
  }
  hugArms(A, B, e);
}

// ---- Kategori 13: +18 (yetişkin) çift hareketleri ----
// el beline (4 sn): yüz yüze yakın; erkek sağ eliyle kadının beline, kadın sol eliyle erkeğin omzuna dokunur
function pairWaist(u, A, B) {
  const e = ease01(u / 0.3) - ease01((u - 0.78) / 0.22), w = 2 * A.rig.head['upperarm01_L'].x;
  for (const b of [A, B]) { stand(b, 3 + 3 * e, 0.7, u, e); add(b.P, 'head', 0, -8 * e, -3 * e); }
  faceOff(A, B, 'spine02', 0.45);
  A.settle(); B.settle();
  const reachOn = (X, Y, k, bone, lx, ly, side) => {
    const sx = S[k], rest = X.fkW(['wrist_' + k])[0], tgt = Y.onTorso(bone, [lx, ly, 0]);
    X.reach(k, rest.clone().lerp(tgt, e), X.left().multiplyScalar(-sx * 0.7).add(V3(0, -0.8, -0.1)), side ? Y.fwd().multiplyScalar(-0.6).add(V3(0, -0.3, 0)) : V3(0, 0.9, 0).add(X.fwd().multiplyScalar(0.2)), side ? Y.left().multiplyScalar(-sx * 1) : X.fwd().multiplyScalar(1));
  };
  // erkek sağı = +Z = kadının sol yanı; kadın sol eli erkeğin sağ omzuna
  reachOn(A, B, 'R', 'spine03', 0.30 * w, 0, true);
  reachOn(B, A, 'L', 'spine01', -0.40 * w, 0.2, false);
  A.hang('L'); B.hang('R');
}

// el ele tutuşma (5 sn): yan yana, aynı yöne bakar; erkek sağ eli kadının sol eliyle birleşir
function pairHoldHands(u, A, B) {
  const e = ease01(u / 0.25) - ease01((u - 0.8) / 0.2), w = 2 * A.rig.head['upperarm01_L'].x;
  for (const b of [A, B]) { stand(b, 2, 0.6, u, e); b.place(0, 0, 0); }
  A.place(0.65 * w, 0, 0); B.place(-0.65 * w, 0, 0);
  add(A.P, 'head', 0, -10 * e, 0); add(B.P, 'head', 0, 10 * e, 0);
  A.settle(); B.settle();
  for (const b of [A, B]) b.hang(b === A ? 'R' : 'L');
  const ra = A.fkW(['wrist_R'])[0], rb = B.fkW(['wrist_L'])[0], sw = 0.03 * Math.sin(TAU * 2 * u) * e;
  const M = ra.clone().add(rb).multiplyScalar(0.5); M.y += 0.15; M.z += 0.2;
  A.reach('R', ra.clone().lerp(M.clone().add(V3(0.05, sw, 0)), e), V3(0, -0.5, -1), V3(0, -1, 0.4), V3(-1, 0, 0));
  B.reach('L', rb.clone().lerp(M.clone().add(V3(-0.05, sw, 0)), e), V3(0, -0.5, -1), V3(0, -1, 0.4), V3(1, 0, 0));
  hands(A, ['R'], 1.5 * e); hands(B, ['L'], 1.5 * e);
  A.hang('L'); B.hang('R');
}

// omuz masajı (6 sn): erkek arkada, kadının omuzlarını yoğurur; kadın başı hafif öne, gözler kapalı
function pairMassage(u, A, B) {
  const e = ease01(u / 0.2) - ease01((u - 0.85) / 0.15), w = 2 * A.rig.head['upperarm01_L'].x, Lh = armL(A);
  stand(A, 6 * e, 0.4, u, e); stand(B, 3 * e, 0.5, u, e);
  add(B.P, 'head', 6 * e, 0, 0); face(B.P, B.rig, { smile: 0.4 * e, lid: 0.9 * e });
  A.place(0, 0, 0); B.place(0, 0, 0);
  const az = A.fkW(['spine02'])[0].z + A.front('spine02'), bz = B.fkW(['spine02'])[0].z - B.back('spine02');
  B.place(0, (az + 0.1 * Lh) - bz, 0);
  A.settle(); B.settle();
  const ph = TAU * 3 * u;
  for (const k of ['L', 'R']) {
    const sx = S[k], sh = B.fkW(['shoulder01_' + k])[0];
    const tgt = sh.clone().add(V3(-sx * 0.25, 0.1 + 0.05 * Math.sin(ph + (k === 'L' ? 0 : Math.PI)), -0.1 + 0.12 * Math.cos(ph + (k === 'L' ? 0 : Math.PI))));
    const rest = A.fkW(['wrist_' + k])[0];
    A.reach(k, rest.clone().lerp(tgt, e), V3(sx * 0.7, -1, -0.2), V3(-sx * 0.5, -0.3, 0.8), V3(0, -1, 0));
    B.hang(k);
  }
}

// ---- Kategori 13 (devam): gelin kucağı ----
// Bedene tam yönelim (yatış) desteği: orient(q) ile kök dönüşü bir quaternion olur
Body.prototype.orient = function (q) { this.q.copy(q); this.qi.copy(q).invert(); this.full = true; };
{
  const _place = Body.prototype.place, _out = Body.prototype.out;
  Body.prototype.place = function (a, b, c) { this.full = false; return _place.call(this, a, b, c); };
  Body.prototype.out = function () {
    const o = _out.call(this);
    if (this.full) { const e = new THREE.Euler().setFromQuaternion(this.q, 'XYZ'); o.rootRot = [e.x / D, e.y / D, e.z / D]; }
    return o;
  };
}
// kök dünya yüksekliğini (Yw) doğrudan ayarlar
const setRootY = (b, Yw) => { b.y = Yw - b.rig.rootPos.y - b.dy; };

// gelin kucağı (6 sn): yüz yüze; erkek eğilip sol kolunu sırtının, sağ kolunu dizlerinin altına alır, kadını kucaklayıp kaldırır;
// kadın yatay uzanır, sağ kolu erkeğin boynuna dolanır, sol eli karnında; bir süre taşır, sonra indirir
function pairCarry(u, A, B) {
  const ec = ease01((u - 0.14) / 0.26) - ease01((u - 0.66) / 0.26);     // 0: ayakta, 1: kucakta
  const eh = ease01((u - 0.04) / 0.12) - ease01((u - 0.90) / 0.08);     // eller bedene yaklaşır
  const w = 2 * A.rig.head['upperarm01_L'].x, L = A.m.legLen;
  stand(A, 3 - 7 * ec, 0.7, u, 1); stand(B, 3, 0.8, u, 1);
  for (const k of ['L', 'R']) { dleg(A.P, k, 12 * ec, 22 * ec, A.m); bend(B.P, 'lowerleg01_' + k, 55 * ec); }
  bend(A.P, 'neck01', 8 * ec);
  faceOff(A, B, 'spine02', 0.45);
  A.settle(); B.settle();
  const W0 = B.rootW(), qS = B.q.clone(), f = A.fwd(), l = A.left();
  // kadının kucaktaki kökü: erkeğin önünde, başı erkeğin soluna, yüzü yukarı
  const hY = A.fkW(['spine01'])[0].y + 0.02 * L;
  const Wc = V3(A.wx, 0, A.wz).add(f.clone().multiplyScalar(A.front('spine02') + 0.42 * w)).add(l.clone().multiplyScalar(-0.18 * L));
  Wc.y = hY + B.back('spine02');
  const Xl = new THREE.Vector3().crossVectors(l, V3(0, 1, 0));
  const qL = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xl, l, V3(0, 1, 0)));
  const Wt = W0.clone().lerp(Wc, ec);
  B.wx = Wt.x; B.wz = Wt.z; setRootY(B, Wt.y);
  B.orient(qS.clone().slerp(qL, ec));
  for (const b of [A, B]) for (const k of ['L', 'R']) b.hang(k);
  // erkek: sol el sırtın altına, sağ el dizlerin altına
  const s4 = B.fkW(['spine04'])[0];
  const tBack = s4.sub(B.fwd().multiplyScalar(B.back('spine04') + 0.03 * L));
  const th = B.fkW(['upperleg01_L', 'upperleg01_R', 'lowerleg01_L', 'lowerleg01_R']);
  const tThigh = th[0].add(th[1]).add(th[2]).add(th[3]).multiplyScalar(0.25).sub(B.fwd().multiplyScalar(0.09 * L));
  const sideR = B.onTorso('spine02', [-0.5 * w, 0, 0]), sideL = B.onTorso('spine01', [0.5 * w, 0, 0]);
  for (const [k, ts, tu] of [['L', sideR, tBack], ['R', sideL, tThigh]]) {
    const sx = S[k], rest = A.fkW(['wrist_' + k])[0];
    const T = rest.clone().lerp(ts, eh).lerp(tu, ec);
    const Nw = l.clone().multiplyScalar(-sx).lerp(V3(0, 1, 0), ec);
    A.reach(k, T, l.clone().multiplyScalar(sx * 0.4).add(V3(0, -1, 0)), f.clone().add(V3(0, 0.1, 0)), Nw);
  }
  hands(A, ['L', 'R'], 0.5);
  // kadın: sağ kol erkeğin boynuna, sol el karnına
  const neck = A.fkW(['neck01'])[0].add(l.clone().multiplyScalar(-0.35 * w)).sub(f.clone().multiplyScalar(0.05 * w));
  const restR = B.fkW(['wrist_R'])[0];
  B.reach('R', restR.clone().lerp(neck, ec), V3(0, -1, 0).add(B.left().multiplyScalar(-0.3)), l.clone().multiplyScalar(-1).add(V3(0, -0.3, 0)), V3(0, -1, 0));
  const restL = B.fkW(['wrist_L'])[0], belly = B.onTorso('spine01', [0, 0, B.front('spine01') + 0.03 * L]);
  B.reach('L', restL.clone().lerp(belly, ec), B.left().multiplyScalar(0.6).add(V3(0, -0.5, 0)), B.left().multiplyScalar(-1), B.fwd().multiplyScalar(-1));
  hands(B, ['L', 'R'], 0.4);
}

// ---- Kategori 13 (devam): yatak kenarında öpüşme ----
// Oturma pozu: bacaklar öne yere paralel, gövde p = [öne eğim, yaw, baş eğimi] ile karşıya döner
const seatPose = (b, p) => {
  b.P = {}; legsIn(b.P, 8);
  for (const k of ['L', 'R']) legPose(b.P, k, 90, 0);
  torso(b.P, p[0], p[1]);
  bend(b.P, 'neck01', p[2] * 0.5); bend(b.P, 'head', p[2] * 0.5);
  add(b.P, 'head', 0, 0.12 * p[1], -5 * cl01(Math.abs(p[1]) / 85));
  b.y = -hipDrop(90, 0, b.m);
};
// ağzı hedefe (T) götüren gövde parametrelerini bulur
function seatFit(b, T, yawSign) {
  const lo = [0, yawSign < 0 ? -95 : 0, -25], hi = [40, yawSign < 0 ? 0 : 95, 25];
  let p = [8, yawSign * 20, 0], st = [10, 25, 8];
  const cost = q => { seatPose(b, q); return mouthW(b).sub(T).length(); };
  let c = cost(p);
  for (let it = 0; it < 22; it++) {
    for (let i = 0; i < 3; i++) for (const sg of [1, -1]) {
      const q = p.slice(); q[i] = Math.min(hi[i], Math.max(lo[i], q[i] + sg * st[i]));
      const cc = cost(q); if (cc < c) { c = cc; p = q; }
    }
    st = st.map(v => v * 0.75);
  }
  return p;
}
const _seatCache = new WeakMap();
function seatSolution(A, B) {
  const hA = A.rig.head, hB = B.rig.head;
  const sig = [hA['head'].y, hB['head'].y, hA['upperarm01_L'].x, hB['upperarm01_L'].x, hA['foot_L'].y, hB['foot_L'].y, A.rig.chestF, B.rig.chestF].map(v => v.toFixed(4)).join('|');
  let m1 = _seatCache.get(A.rig); if (!m1) { m1 = new WeakMap(); _seatCache.set(A.rig, m1); }
  const c = m1.get(B.rig); if (c && c.sig === sig) return c;
  seatPose(A, [3, 0, 0]); seatPose(B, [3, 0, 0]);
  const T = mouthW(A).add(mouthW(B)).multiplyScalar(0.5), dx = Math.sign(A.wx - B.wx) * 0.03;
  const r = { sig, A: seatFit(A, T.clone().add(V3(dx, 0, 0)), -1), B: seatFit(B, T.clone().sub(V3(dx, 0, 0)), 1) };
  m1.set(B.rig, r); return r;
}

// yatak kenarında öpüşme (6 sn): yan yana otururlar, gövdeler birbirine döner, erkek sağ eliyle kadının belini tutar,
// kadın sol elini erkeğin omzuna koyar, dudaklar buluşur ve kalır; diğer eller dizlerde
function pairBedKiss(u, A, B) {
  const e = ease01(u / 0.3) - ease01((u - 0.8) / 0.2), w = 2 * A.rig.head['upperarm01_L'].x, L = A.m.legLen;
  A.place(0.5 * w, 0, 0); B.place(-0.5 * w, 0, 0);
  const sol = seatSolution(A, B), rest = [3, 0, 0], mv = 1.2 * Math.sin(TAU * 3 * u) * e;
  for (const [b, p] of [[A, sol.A], [B, sol.B]]) {
    seatPose(b, rest.map((r, i) => r + e * (p[i] - r)));
    face(b.P, b.rig, { smile: 0, lid: 0.9 * e });
    add(b.P, 'head', 0, 0, mv);
  }
  for (const b of [A, B]) for (const k of ['L', 'R']) b.hang(k);
  const thighTop = (X, k) => { const t = X.fkW(['upperleg01_' + k, 'lowerleg01_' + k]); return t[0].add(t[1]).multiplyScalar(0.5).add(V3(0, 0.07 * L, 0)); };
  // erkek: sağ el kadının sol belinde, sol el kendi dizinde
  const restAR = A.fkW(['wrist_R'])[0], tAR = B.onTorso('spine01', [0.45 * w, 0, 0]);
  A.reach('R', restAR.clone().lerp(tAR, e), V3(0, -1, -0.5), V3(-1, 0.15, 0), V3(0, 0, 1));
  const restAL = A.fkW(['wrist_L'])[0];
  A.reach('L', restAL.clone().lerp(thighTop(A, 'L'), e), V3(0, -0.3, 1), V3(0, 0, 1), V3(0, -1, 0));
  // kadın: sol el erkeğin omzunda, sağ el kendi dizinde
  const restBL = B.fkW(['wrist_L'])[0], tBL = A.fkW(['shoulder01_R'])[0].add(V3(0, 0.03 * L, 0));
  B.reach('L', restBL.clone().lerp(tBL, e), V3(0, -1, -0.6), V3(1, 0.2, 0), V3(0, -1, 0));
  const restBR = B.fkW(['wrist_R'])[0];
  B.reach('R', restBR.clone().lerp(thighTop(B, 'R'), e), V3(0, -0.3, 1), V3(0, 0, 1), V3(0, -1, 0));
  hands(A, ['L', 'R'], 0.5); hands(B, ['L', 'R'], 0.4);
}

// ---- Kategori 13 (devam): iyi geceler öpücüğü ----
// ayakta duran, öne eğilen beden: p = [gövde eğimi, diz bükümü, baş eğimi, yataktan uzaklık]
const stPose = (b, p) => {
  b.P = {}; standLegs(b.P, b.m);
  for (const k of ['L', 'R']) dleg(b.P, k, 0.35 * p[1], p[1], b.m);
  torso(b.P, p[0], 0);
  bend(b.P, 'neck01', p[2] * 0.5); bend(b.P, 'head', p[2] * 0.5);
};
// ağzı alına (T) götüren eğim/diz/uzaklık parametrelerini bulur; erkek yatağın +Z yanında, yatağa (-Z) bakar
function goodnightFit(A, T) {
  const L = A.m.legLen, lo = [0, 0, -30, 0.1 * L], hi = [75, 60, 30, 1.0 * L];
  let p = [35, 10, 10, 0.5 * L], st = [15, 12, 10, 0.15 * L];
  const cost = q => { stPose(A, q); A.place(T.x, T.z + q[3], 180); A.settle(); return mouthW(A).sub(T).length(); };
  let c = cost(p);
  for (let it = 0; it < 22; it++) {
    for (let i = 0; i < 4; i++) for (const sg of [1, -1]) {
      const q = p.slice(); q[i] = Math.min(hi[i], Math.max(lo[i], q[i] + sg * st[i]));
      const cc = cost(q); if (cc < c) { c = cc; p = q; }
    }
    st = st.map(v => v * 0.75);
  }
  return p;
}
const _gnCache = new WeakMap();
function goodnightSolution(A, B, bedY) {
  const hA = A.rig.head, hB = B.rig.head;
  const sig = [hA['head'].y, hB['head'].y, hA['foot_L'].y, hB['foot_L'].y, A.rig.chestF, B.rig.chestF, bedY].map(v => v.toFixed(4)).join('|');
  let m1 = _gnCache.get(A.rig); if (!m1) { m1 = new WeakMap(); _gnCache.set(A.rig, m1); }
  const c = m1.get(B.rig); if (c && c.sig === sig) return c;
  const e = B.fkW(['eye_L', 'eye_R']), us = B.rig.head['head'].distanceTo(B.rig.head['eye_R']) / 1.16;
  const T = e[0].add(e[1]).multiplyScalar(0.5).add(V3(-0.45 * us, 0.1 * us, 0));   // alın: gözlerin saç çizgisine doğru üstü
  const r = { sig, T, p: goodnightFit(A, T) };
  m1.set(B.rig, r); return r;
}

// iyi geceler öpücüğü (6 sn): kadın yatakta sırtüstü uyumaya hazır, elleri karnında, gözleri kapalı; erkek yatağın yanında
// eğilir, sol eliyle yatağa yaslanıp sağ eliyle omzuna dokunur, alnından öper, kalkar; kadın gülümser
function pairGoodnight(u, A, B) {
  const e = ease01(u / 0.3) - ease01((u - 0.75) / 0.25), L = A.m.legLen, w = 2 * A.rig.head['upperarm01_L'].x;
  const bedY = A.rig.ground + A.dy + 0.5 * L, br = Math.sin(TAU * 2 * u);
  // kadın: yatağa sırtüstü (başı -X'e, yüzü yukarı)
  B.P = {}; legsIn(B.P, 4); torso(B.P, 0, 0);
  add(B.P, 'spine03', 0.8 * br); add(B.P, 'spine02', 0.5 * br);
  face(B.P, B.rig, { smile: 0.6 * e, lid: 0.9 });
  B.place(0, 0, 0); setRootY(B, bedY + B.back('spine02'));
  const Yl = V3(-1, 0, 0), Zl = V3(0, 1, 0), Xl = new THREE.Vector3().crossVectors(Yl, Zl);
  B.orient(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xl, Yl, Zl)));
  // erkek: alına eğilir
  const sol = goodnightSolution(A, B, bedY), rest = [3, 0, 0, 0.9 * L];
  const p = rest.map((r, i) => r + e * (sol.p[i] - r));
  stPose(A, p); face(A.P, A.rig, { smile: 0, lid: 0.9 * e });
  A.place(sol.T.x, sol.T.z + p[3], 180); A.settle();
  for (const b of [A, B]) for (const k of ['L', 'R']) b.hang(k);
  const hd = B.fkW(['head'])[0], sh = B.fkW(['shoulder01_R'])[0];
  const tAL = V3(hd.x, bedY + 0.03 * L, hd.z + 0.25 * L), tAR = sh.add(V3(0, 0.05 * L, 0));
  A.reach('L', A.fkW(['wrist_L'])[0].lerp(tAL, e), V3(-0.3, 0.3, 0.8), V3(0, 0, -1), V3(0, -1, 0));
  A.reach('R', A.fkW(['wrist_R'])[0].lerp(tAR, e), V3(0.4, -0.5, 0.8), V3(0, 0, -1), V3(0, -1, 0));
  // kadın: eller karnında
  const fr = B.front('spine01') + 0.03 * L;
  B.reach('R', B.onTorso('spine01', [-0.05 * w, 0, fr]), B.left().multiplyScalar(-0.6).add(V3(0, -0.4, 0)), B.left(), B.fwd().multiplyScalar(-1));
  B.reach('L', B.onTorso('spine01', [0.05 * w, 0, fr]), B.left().multiplyScalar(0.6).add(V3(0, -0.4, 0)), B.left().multiplyScalar(-1), B.fwd().multiplyScalar(-1));
  hands(A, ['L', 'R'], 0.5); hands(B, ['L', 'R'], 0.4);
}

// ---- Kategori 13 (devam): uyuyan çift ----
// uyuyan çift (6 sn, nefes alır): yatakta yan yana, yüz yüze yatarlar; kafalar aynı yastıkta, bacaklar hafif kıvrık;
// erkek sol kolunu kadının boynunun altına koyar, sağ kolunu beline sarar; kadın sol kolunu erkeğin sırtına dolar, sağ elini göğsüne koyar
function pairSleep(u, A, B) {
  const L = A.m.legLen, br = Math.sin(TAU * 2 * u), bedY = A.rig.ground + A.dy + 0.5 * L;
  const side = (b, up) => {
    b.P = {}; legsIn(b.P, 4);
    for (const k of ['L', 'R']) legPose(b.P, k, k === up ? 42 : 22, k === up ? -42 : -30);
    torso(b.P, 6, 0);
    add(b.P, 'spine03', 1.0 * br); add(b.P, 'spine02', 0.6 * br);
    bend(b.P, 'neck01', 8); bend(b.P, 'head', 4);
    face(b.P, b.rig, { smile: 0.2, lid: 0.95 });
  };
  side(A, 'R'); side(B, 'L');
  // yan yatış: erkek sol yanı üstüne -Z'ye, kadın sağ yanı üstüne +Z'ye bakar; başlar -X'te
  const qOf = (X, Y, Z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  A.place(0, 0.1 * L, 0); B.place(0, -0.1 * L, 0);
  A.orient(qOf(V3(0, -1, 0), V3(-1, 0, 0), V3(0, 0, -1)));
  B.orient(qOf(V3(0, 1, 0), V3(-1, 0, 0), V3(0, 0, 1)));
  for (const b of [A, B]) setRootY(b, bedY + 0.45 * 2 * b.rig.head['upperarm01_L'].x + 0.004 * L * br);
  // göğüs yüzeyleri arasında küçük boşluk; başlar aynı hizada
  const sA = A.fkW(['spine02'])[0].z - A.front('spine02'), sB = B.fkW(['spine02'])[0].z + B.front('spine02');
  B.wz += (sA - sB) - 0.05 * L;
  B.wx += A.fkW(['head'])[0].x - B.fkW(['head'])[0].x;
  for (const b of [A, B]) for (const k of ['L', 'R']) b.hang(k);
  const back = (X, bone) => X.onTorso(bone, [0, 0, -X.back(bone) - 0.02 * L]);
  const nk = B.fkW(['neck01'])[0];
  A.reach('R', back(B, 'spine02'), V3(0, 1, 0.3), V3(1, 0, 0), V3(0, 0, 1));
  A.reach('L', V3(nk.x, bedY + 0.1 * L, nk.z), V3(0, -1, 0.3), V3(0, 0, -1), V3(0, 1, 0));
  B.reach('L', back(A, 'spine01'), V3(0, 1, -0.3), V3(1, 0, 0), V3(0, 0, -1));
  B.reach('R', A.onTorso('spine03', [0, 0, A.front('spine03') + 0.02 * L]), V3(0, -1, -0.3), V3(-1, 0.2, 0), V3(0, 0, 1));
  hands(A, ['L', 'R'], 0.5); hands(B, ['L', 'R'], 0.5);
}

function runPair(build, t, m, role) {
  const male = role === 'M', self = new Body(m.rig), other = new Body(scaledRig(m.rig, male ? PAIR_RATIO : 1 / PAIR_RATIO));
  other.dy = m.rig.ground - other.rig.ground;
  const A = male ? self : other, B = male ? other : self;
  build(t % 1, A, B);
  return self.out();
}
const pairClips = (id, name, cat, dur, build, adult = false) => [
  { id: id + '_e', name: name + ' (erkek rolü)', cat, dur, adult, fn: (t, m) => runPair(build, t, m, 'M') },
  { id: id + '_k', name: name + ' (kadın rolü)', cat, dur, adult, fn: (t, m) => runPair(build, t, m, 'F') },
];

export const CLIPS = [
  { id: 'bekleme', name: 'Bekleme', cat: 'temel', dur: 4, fn: idle },
  { id: 'yurume', name: 'Yürüme', cat: 'temel', dur: 1.1, fn: walk },
  { id: 'yurume_kol', name: 'Yürüme (kol bükük, kol kola için)', cat: 'temel', dur: 1.1, fn: walkArmCrook },
  { id: 'kosma', name: 'Koşma', cat: 'temel', dur: 0.62, fn: run },
  { id: 'zipla', name: 'Zıplama', cat: 'temel', dur: 1.2, fn: jump },
  { id: 'emekle', name: 'Emekleme', cat: 'temel', dur: 1.4, fn: crawl },
  { id: 'oturma', name: 'Oturma', cat: 'durus', dur: 4, fn: sit },
  { id: 'comelme', name: 'Çömelme', cat: 'durus', dur: 3.2, fn: squat },
  { id: 'uzanma', name: 'Uzanma', cat: 'durus', dur: 4, fn: lie },
  { id: 'alkis', name: 'Alkış', cat: 'elkol', dur: 1.6, fn: clap },
  { id: 'sallama', name: 'El sallama', cat: 'elkol', dur: 1.4, fn: wave },
  { id: 'kalp', name: 'Kalp işareti', cat: 'elkol', dur: 4, fn: heartSign },
  { id: 'isaret', name: 'İşaret etme', cat: 'elkol', dur: 4, fn: point },
  { id: 'selam', name: 'Selam', cat: 'elkol', dur: 4, fn: salute },
  { id: 'egilme', name: 'Eğilme', cat: 'govde', dur: 3.2, fn: bendOver },
  { id: 'uzanma_al', name: 'Uzanıp alma', cat: 'govde', dur: 3.6, fn: reachGrab },
  { id: 'itme', name: 'İtme', cat: 'govde', dur: 2.4, fn: push },
  { id: 'cekme', name: 'Çekme', cat: 'govde', dur: 2.4, fn: pull },
  { id: 'sevinc', name: 'Sevinç', cat: 'ifade', dur: 1.2, fn: joy },
  { id: 'uzuntu', name: 'Üzüntü', cat: 'ifade', dur: 4, fn: sad },
  { id: 'dusunme', name: 'Düşünme', cat: 'ifade', dur: 4, fn: think },
  { id: 'konusma', name: 'Konuşma', cat: 'ifade', dur: 4, fn: talk },
  { id: 'gulme', name: 'Gülme', cat: 'ifade', dur: 1.6, fn: laugh },
  { id: 'agla', name: 'Ağlama', cat: 'ifade', dur: 3.2, fn: cry },
  { id: 'sasirma', name: 'Şaşırma', cat: 'ifade', dur: 2.4, fn: surprise },
  { id: 'korkma', name: 'Korkma', cat: 'ifade', dur: 3, fn: fear },
  { id: 'salsa', name: 'Salsa', cat: 'dans', dur: 2, fn: salsa },
  { id: 'vals', name: 'Vals', cat: 'dans', dur: 3.6, fn: waltz },
  { id: 'hiphop', name: 'Hip-hop', cat: 'dans', dur: 1.6, fn: hiphop },
  { id: 'tango', name: 'Tango', cat: 'dans', dur: 4, fn: tango },
  { id: 'charleston', name: 'Çarliston', cat: 'dans', dur: 1.2, fn: charleston },
  { id: 'halay', name: 'Halay (Delilo)', cat: 'dans', dur: 3.2, fn: halay },
  { id: 'horon', name: 'Horon', cat: 'dans', dur: 1.6, fn: horon },
  { id: 'sevko', name: 'Şevko halayı', cat: 'dans', dur: 2.4, fn: sevko },
  { id: 'yumruk', name: 'Yumruk', cat: 'dovus', dur: 2, fn: punch },
  { id: 'tekme', name: 'Tekme', cat: 'dovus', dur: 2.2, fn: kick },
  { id: 'blok', name: 'Blok / Savunma', cat: 'dovus', dur: 2.4, fn: block },
  { id: 'kacinma', name: 'Kaçınma (Dodge)', cat: 'dovus', dur: 2, fn: dodge },
  { id: 'dusme', name: 'Yere düşme / Kalkma', cat: 'dovus', dur: 6, fn: fall },
  { id: 'nisan', name: 'Silah tutma / Nişan alma', cat: 'dovus', dur: 4, fn: aim },
  { id: 'darbe', name: 'Darbe alma', cat: 'tepki', dur: 1.8, fn: hitReact },
  { id: 'sersem', name: 'Sersemleme', cat: 'tepki', dur: 4, fn: stagger },
  { id: 'tokezle', name: 'Tökezleme', cat: 'tepki', dur: 2, fn: stumble },
  { id: 'irkilme', name: 'İrkilme (Korku / Sıçrama)', cat: 'tepki', dur: 1.6, fn: startle },
  { id: 'bayilma', name: 'Bayılma / Yıkılma', cat: 'tepki', dur: 7, fn: faint },
  { id: 'kapi', name: 'Kapı açma / Kapama', cat: 'gunluk', dur: 4, fn: door },
  { id: 'telefon', name: 'Telefon / Tablet kullanma', cat: 'gunluk', dur: 5, fn: phone },
  { id: 'tasima', name: 'Eşya taşıma', cat: 'gunluk', dur: 1.2, fn: carry },
  { id: 'bassalla', name: 'Baş sallama (Evet / Hayır)', cat: 'gunluk', dur: 4, fn: nodHead },
  { id: 'omuz', name: 'Omuz silkme', cat: 'gunluk', dur: 2.4, fn: shrug },
  { id: 'saat', name: 'Saat bakma / Esneme', cat: 'gunluk', dur: 5, fn: watchYawn },
  { id: 'elsikis', name: 'El uzatma / El sıkışma', cat: 'gunluk', dur: 4, fn: handshake },
  { id: 'highfive', name: 'High five', cat: 'gunluk', dur: 2.4, fn: highFive },
  { id: 'kucak', name: 'Kucak açma', cat: 'gunluk', dur: 4, fn: openArms },
  { id: 'opucuk', name: 'Öpücük gönderme', cat: 'gunluk', dur: 3.2, fn: blowKiss },
  { id: 'isinma', name: 'Esneme / Isınma', cat: 'spor', dur: 7, fn: warmup },
  { id: 'sinav', name: 'Şınav', cat: 'spor', dur: 3.2, fn: pushup },
  { id: 'mekik', name: 'Mekik', cat: 'spor', dur: 4.4, fn: situp },
  { id: 'firlatma', name: 'Fırlatma / Yakalama', cat: 'spor', dur: 4, fn: throwCatch },
  { id: 'yuzme', name: 'Yüzme', cat: 'spor', dur: 2.4, fn: swim },
  { id: 'depar', name: 'Depar', cat: 'spor', dur: 0.5, fn: sprint },
  { id: 'gizli', name: 'Gizli yürüme', cat: 'spor', dur: 1.8, fn: sneak },
  { id: 'baslama', name: 'Yürümeye başlama / Durma', cat: 'gecis', dur: 5, fn: startStop },
  { id: 'kalkma', name: 'Oturmaya geçiş / Ayağa kalkma', cat: 'gecis', dur: 6, fn: sitStand },
  { id: 'donme', name: '90° / 180° Dönme', cat: 'gecis', dur: 6, fn: turnAround },
  ...pairClips('cift_sarilma', 'Sarılma', 'cift', 4, pairHug),
  ...pairClips('cift_elsikisma', 'El sıkışma', 'cift', 4, pairShake),
  ...pairClips('cift_highfive', 'High five', 'cift', 3, pairHighFive),
  ...pairClips('cift_opusme', 'Uzun dudaktan öpüşme', 'yetiskin', 6, pairKiss, true),
  ...pairClips('cift_bel', 'Elini beline koyma', 'yetiskin', 4, pairWaist, true),
  ...pairClips('cift_elele', 'El ele tutuşma', 'yetiskin', 5, pairHoldHands, true),
  ...pairClips('cift_masaj', 'Omuz masajı', 'yetiskin', 6, pairMassage, true),
  ...pairClips('cift_gelin', 'Gelin kucağı', 'yetiskin', 6, pairCarry, true),
  ...pairClips('cift_yatak_opusme', 'Yatak kenarında öpüşme', 'yetiskin', 6, pairBedKiss, true),
  ...pairClips('cift_iyigeceler', 'İyi geceler öpücüğü', 'yetiskin', 6, pairGoodnight, true),
  ...pairClips('cift_uyuyan', 'Uyuyan çift', 'yetiskin', 6, pairSleep, true),
];

const E = new THREE.Euler(), Q = new THREE.Quaternion();
// Mevcut vücut ölçülerine göre dönen bir AnimationClip üretir.
export function buildClip(def, rig) {
  const N = 30, times = [], rot = {}, pos = [], rr = [];
  const m = { legLen: rig.legLen, thigh: rig.thigh, rig };
  const posT = {};
  const restPos = n => { const i = rig.bones.indexOf(rig.byName[n]), d = rig.defs[i], h = rig.head[n].clone(); return d.parent >= 0 ? h.sub(rig.head[rig.bones[d.parent].name]) : h; };
  for (let i = 0; i <= N; i++) {
    const t = i / N, { P, y, x, z, rootRot } = def.fn(t % 1, m);
    if (rootRot) { E.set(rootRot[0] * D, rootRot[1] * D, rootRot[2] * D, 'XYZ'); Q.setFromEuler(E); rr.push(Q.x, Q.y, Q.z, Q.w); }
    times.push(t * def.dur);
    pos.push(rig.rootPos.x + (x || 0), rig.rootPos.y + (y || 0), rig.rootPos.z + (z || 0));
    for (const name of Object.keys(P)) {
      if (name.endsWith('@')) {                          // yüz kemiği konum kayması
        const bn = name.slice(0, -1);
        if (!rig.byName[bn]) continue;
        const r = restPos(bn), [dx, dy, dz] = P[name];
        (posT[bn] || (posT[bn] = [])).push(r.x + dx, r.y + dy, r.z + dz);
        continue;
      }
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
  for (const [n, v] of Object.entries(posT)) {
    if (v.length !== (N + 1) * 3) continue;
    tracks.push(new THREE.VectorKeyframeTrack(n + '.position', times, v));
  }
  const clip = new THREE.AnimationClip(def.id, def.dur, tracks);
  return clip;
}
