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
function reachDirs(rig, k, target, bendDir) {
  const S0 = rig.head['upperarm01_' + k], E0 = rig.head['lowerarm01_' + k], W0 = rig.head['wrist_' + k];
  const uL = S0.distanceTo(E0), fL = E0.distanceTo(W0);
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

export const CATEGORIES = [
  { id: 'temel', name: '1. Temel hareketler' },
  { id: 'durus', name: '2. Duruşlar' },
  { id: 'elkol', name: '3. El ve kol' },
  { id: 'govde', name: '4. Gövde ve nesne' },
  { id: 'ifade', name: '5. İfade' },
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
  { id: 'alkis', name: 'Alkış', cat: 'elkol', dur: 1.6, fn: clap },
  { id: 'sallama', name: 'El sallama', cat: 'elkol', dur: 1.4, fn: wave },
  { id: 'isaret', name: 'İşaret etme', cat: 'elkol', dur: 4, fn: point },
  { id: 'selam', name: 'Selam', cat: 'elkol', dur: 4, fn: salute },
  { id: 'egilme', name: 'Eğilme', cat: 'govde', dur: 3.2, fn: bendOver },
  { id: 'uzanma_al', name: 'Uzanıp alma', cat: 'govde', dur: 3.6, fn: reachGrab },
  { id: 'itme', name: 'İtme', cat: 'govde', dur: 2.4, fn: push },
  { id: 'cekme', name: 'Çekme', cat: 'govde', dur: 2.4, fn: pull },
  { id: 'sevinc', name: 'Sevinç', cat: 'ifade', dur: 1.2, fn: joy },
  { id: 'uzuntu', name: 'Üzüntü', cat: 'ifade', dur: 4, fn: sad },
  { id: 'dusunme', name: 'Düşünme', cat: 'ifade', dur: 4, fn: think },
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
