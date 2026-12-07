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
  const src = view.geo, P = src.attributes.position.array;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { pos[i] = P[i] * k; pos[i + 1] = (P[i + 1] + 8.2) * k; pos[i + 2] = P[i + 2] * k; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const n of ['normal', 'color', 'skinIndex', 'skinWeight'])
    geo.setAttribute(n, new THREE.BufferAttribute(src.attributes[n].array.slice(), src.attributes[n].itemSize));
  bakeSkinTexture(view, src, geo);                 // cilt dokusu seçiliyse rengi köşe renklerine işle
  geo.setIndex(new THREE.BufferAttribute(src.index.array.slice(0, view.idxCount || src.index.array.length), 1));
  const rig = new Rig(view.d.skel);
  const tp = new Float32Array(view.tp.length);
  for (let i = 0; i < tp.length; i += 3) { tp[i] = view.tp[i] * k; tp[i + 1] = (view.tp[i + 1] + 8.2) * k; tp[i + 2] = view.tp[i + 2] * k; }
  rig.fit(tp);
  const jaw = rig.byName['jaw'];                // ağız açıklığı: çene kemiği dönüşü dosyaya yazılır (dinlenme duruşu)
  if (jaw && view.mouthOpen) jaw.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), view.mouthOpen * JAW_MAX * Math.PI / 180);
  const mat = new THREE.MeshStandardMaterial({ name: 'MakeHuman', vertexColors: true, roughness: 0.75, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.name = 'MakeHuman3D';
  mesh.add(rig.root); mesh.bind(rig.skeleton, new THREE.Matrix4());
  const scene = new THREE.Scene(); scene.name = 'MakeHuman3D'; scene.add(mesh);
  const clips = ids.map(id => buildClip(CLIPS.find(c => c.id === id), rig));
  return new Promise((ok, no) =>
    new GLTFExporter().parse(scene, ok, no, { binary, animations: clips, onlyVisible: false }));
}

// Seçili cilt dokusu (view.matSkin.map) dosyada olmadığı için, doku rengi gövde köşe renklerine çarpılarak yazılır.
// Aksi halde doku modunda köşe rengi beyaz kalır ve GLB'de ten beyaz görünür.
function bakeSkinTexture(view, src, geo) {
  const map = view.matSkin.map, im = map && map.image;
  if (!im || !im.width) return;
  const w = im.width, h = im.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
  const D = cx.getImageData(0, 0, w, h).data, UV = src.attributes.uv.array, C = geo.attributes.color.array;
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const tex = (x, y, c) => LIN[D[(y * w + x) * 4 + c]];
  for (let i = 0, n = view.d.nExp; i < n; i++) {
    const u = Math.min(1, Math.max(0, UV[i * 2])), v = Math.min(1, Math.max(0, UV[i * 2 + 1]));
    const fx = u * (w - 1), fy = (1 - v) * (h - 1), x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    for (let c = 0; c < 3; c++) {
      const t = (tex(x0, y0, c) * (1 - tx) + tex(x1, y0, c) * tx) * (1 - ty) + (tex(x0, y1, c) * (1 - tx) + tex(x1, y1, c) * tx) * ty;
      C[i * 3 + c] *= t;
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
