import * as THREE from 'three';

// MakeHuman varsayılan iskeleti. Kemikler dünya eksenlerine hizalıdır (dinlenme dönüşü = birim);
// böylece hareketler "X ekseni çevresinde ileri-geri, Z ekseni çevresinde yana" diye basitçe yazılır.
// Gövde +Z'ye bakar, karakterin solu (.L) +X yönündedir.
export class Rig {
  constructor(skel) {
    this.defs = skel;
    this.bones = skel.map(d => {
      const b = new THREE.Bone(); b.name = d.name.replace('.', '_'); return b;
    });
    this.byName = {};
    skel.forEach((d, i) => {
      this.byName[this.bones[i].name] = this.bones[i];
      if (d.parent >= 0) this.bones[d.parent].add(this.bones[i]);
    });
    this.root = this.bones[0];
    this.skeleton = new THREE.Skeleton(this.bones);
    this.head = {};              // kemik adı -> dinlenme konumu (dünya, mesh koordinatı)
  }
  // tüm kemikleri dinlenme dönüşüne ve konumuna döndürür (hareket değişince)
  reset() {
    this.defs.forEach((d, i) => {
      const b = this.bones[i], h = this.head[b.name];
      b.quaternion.identity();
      if (d.parent >= 0) b.position.copy(h).sub(this.head[this.bones[d.parent].name]); else b.position.copy(h);
    });
  }
  // tp: dönüştürülmüş saklanan köşe konumları (x,y,z dizisi). Dinlenme duruşunu yeniden kurar.
  fit(tp) {
    const H = this.head;
    this.defs.forEach((d, i) => {
      let x = 0, y = 0, z = 0;
      for (const v of d.head) { x += tp[v * 3]; y += tp[v * 3 + 1]; z += tp[v * 3 + 2]; }
      const n = d.head.length;
      H[this.bones[i].name] = new THREE.Vector3(x / n, y / n, z / n);
    });
    this.defs.forEach((d, i) => {
      const b = this.bones[i], h = H[b.name];
      if (d.parent >= 0) b.position.copy(h).sub(H[this.bones[d.parent].name]); else b.position.copy(h);
      b.quaternion.identity(); b.scale.set(1, 1, 1);
    });
    this.root.updateMatrixWorld(true);
    this.skeleton.calculateInverses();
    // ölçüler (hareketlerin vücuda uyması için)
    const y = n => H[n].y;
    this.legLen = y('upperleg01_L') - y('foot_L');
    this.thigh = H['upperleg01_L'].distanceTo(H['lowerleg01_L']);
    this.rootPos = this.root.position.clone();
    this.ground = Math.min(...Array.from({ length: tp.length / 3 }, (_, i) => tp[i * 3 + 1]));
    // en arka nokta (-Z): sırt üstü yatış için zemine oturtma referansı
    let mz = Infinity;
    for (let i = 0; i < tp.length; i += 3) if (tp[i + 2] < mz) mz = tp[i + 2];
    this.minZ = mz;
    // göğüs derinliği (kök düzleminden öne / arkaya, çift hareketlerde temas mesafesi için)
    const sy = H['spine02'].y, band = 0.03 * (H['head'].y - this.ground), hw = 0.3 * Math.abs(H['upperarm01_L'].x - H['upperarm01_R'].x);
    let fz = -Infinity, bz = Infinity;
    for (let i = 0; i < tp.length; i += 3) {
      if (Math.abs(tp[i + 1] - sy) > band || Math.abs(tp[i]) > hw) continue;
      if (tp[i + 2] > fz) fz = tp[i + 2];
      if (tp[i + 2] < bz) bz = tp[i + 2];
    }
    const rz = this.rootPos.z;
    this.chestF = isFinite(fz) ? fz - rz : 0.1 * this.legLen; this.chestB = isFinite(bz) ? rz - bz : 0.1 * this.legLen;
  }
}
