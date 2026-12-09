import * as THREE from 'three';
import { GLTFExporter } from '../lib/GLTFExporter.js';
import { Rig } from './rig.js';
import { CLIPS, buildClip } from './anim.js';
import { JAW_MAX } from './view.js';

// Geçerli vücudu, seçilen hareketlerle .glb olarak üretir (metre cinsinden, ayaklar y=0'da).
// Kaplama (giysi) rengi köşe renklerinde yazılı olduğu için dosyada da bulunur.
export function buildGLB(view, ids, binary = true) {
  view.computeCover(); view.writeIndex();          // giysi altındaki gövde üçgenlerini güncel ölçülerle gizle
  const k = 0.1;                                   // MakeHuman birimi (desimetre) -> metre
  const src = view.geo, bodyV = view.bodySel;     // bodyV: ekranda seçili kas gövdesi (yoksa null)
  const nMain = src.attributes.position.count, nBodyV = bodyV ? bodyV.nV : 0;
  // ana ağın köşeleri + (seçiliyse) kas gövdesinin köşeleri tek ağda birleştirilir
  const join = n => {
    const a = src.attributes[n], size = a.itemSize;
    const out = new a.array.constructor((nMain + nBodyV) * size);
    out.set(a.array);
    if (nBodyV) out.set(view.bodyGeo.attributes[n].array.subarray(0, nBodyV * size), nMain * size);
    return new THREE.BufferAttribute(out, size);
  };
  const geo = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) geo.setAttribute(n, join(n));
  const pos = geo.attributes.position.array;
  for (let i = 0; i < pos.length; i += 3) { pos[i] *= k; pos[i + 1] = (pos[i + 1] + 8.2) * k; pos[i + 2] *= k; }
  // cilt dokusu seçiliyse rengi köşe renklerine işle
  const C = geo.attributes.color.array;
  if (bodyV) bakeSkinTexture(view, view.bodyGeo.attributes.uv.array, C, nMain, nBodyV);
  else bakeSkinTexture(view, src.attributes.uv.array, C, 0, view.d.nExp);
  // üçgenler: kas gövdesi seçiliyse standart gövde atlanır, yerine kas gövdesi eklenir
  let index = src.index.array.subarray(bodyV ? view.d.tris.length : 0, view.idxCount || src.index.array.length);
  if (bodyV) {
    const bi = view.bodyGeo.index.array.subarray(0, bodyV.nTri * 3);
    const all = new Uint32Array(index.length + bi.length);
    all.set(index);
    for (let i = 0; i < bi.length; i++) all[index.length + i] = bi[i] + nMain;
    index = all;
  } else index = index.slice();
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const rig = new Rig(view.d.skel);
  const tp = new Float32Array(view.tp.length);
  for (let i = 0; i < tp.length; i += 3) { tp[i] = view.tp[i] * k; tp[i + 1] = (view.tp[i + 1] + 8.2) * k; tp[i + 2] = view.tp[i + 2] * k; }
  rig.fit(tp);
  const jaw = rig.byName['jaw'];                // ağız açıklığı: çene kemiği dönüşü dosyaya yazılır (dinlenme duruşu)
  if (jaw && view.mouthOpen) jaw.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), view.mouthOpen * JAW_MAX * Math.PI / 180);
  const mat = new THREE.MeshStandardMaterial({ name: 'MakeHuman', vertexColors: true, roughness: 0.75, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.name = 'Human3DStudio';
  mesh.add(rig.root); mesh.bind(rig.skeleton, new THREE.Matrix4());
  const scene = new THREE.Scene(); scene.name = 'Human3DStudio'; scene.add(mesh);
  const clips = ids.map(id => buildClip(CLIPS.find(c => c.id === id), rig));
  return new Promise((ok, no) =>
    new GLTFExporter().parse(scene, ok, no, { binary, animations: clips, onlyVisible: false }));
}

// Seçili cilt dokusu (view.matSkin.map) dosyada olmadığı için, doku rengi gövde köşe renklerine çarpılarak yazılır.
// Aksi halde doku modunda köşe rengi beyaz kalır ve GLB'de ten beyaz görünür.
// UV: gövde parçasının doku koordinatları; C: köşe renkleri; start/n: boyanacak köşe aralığı
function bakeSkinTexture(view, UV, C, start, n) {
  const map = view.matSkin.map, im = map && map.image;
  if (!im || !im.width) return;
  const w = im.width, h = im.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
  const D = cx.getImageData(0, 0, w, h).data;
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const tex = (x, y, c) => LIN[D[(y * w + x) * 4 + c]];
  for (let i = 0; i < n; i++) {
    const u = Math.min(1, Math.max(0, UV[i * 2])), v = Math.min(1, Math.max(0, UV[i * 2 + 1]));
    const fx = u * (w - 1), fy = (1 - v) * (h - 1), x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    for (let c = 0; c < 3; c++) {
      const t = (tex(x0, y0, c) * (1 - tx) + tex(x1, y0, c) * tx) * (1 - ty) + (tex(x0, y1, c) * (1 - tx) + tex(x1, y1, c) * tx) * ty;
      C[(start + i) * 3 + c] *= t;
    }
  }
}

// Android'de köprü (MainActivity) ile İndirilenler'e, tarayıcıda normal indirme ile kaydeder.
async function saveBytes(bytes, name, mime) {
  if (window.AndroidBridge) {
    const b = new Uint8Array(bytes); let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return window.AndroidBridge.saveFile(name, mime, btoa(s));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  return 'Kaydedildi: ' + name;
}
export const saveGLB = (buffer, name) => saveBytes(buffer, name, 'model/gltf-binary');
// .gltf: tek dosya (doku ve veri base64 olarak içine gömülü)
export const saveGLTF = (json, name) => saveBytes(new TextEncoder().encode(JSON.stringify(json)), name, 'model/gltf+json');
