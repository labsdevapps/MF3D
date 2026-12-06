import * as THREE from 'three';
import { GLTFExporter } from '../lib/GLTFExporter.js';
import { Rig } from './rig.js';
import { CLIPS, buildClip } from './anim.js';
import { JAW_MAX } from './view.js';

// Geçerli vücudu, seçilen hareketlerle .glb olarak üretir (metre cinsinden, ayaklar y=0'da).
// Kaplama (giysi) rengi köşe renklerinde yazılı olduğu için dosyada da bulunur.
export function buildGLB(view, ids) {
  view.computeCover(); view.writeIndex();          // giysi altındaki gövde üçgenlerini güncel ölçülerle gizle
  const k = 0.1;                                   // MakeHuman birimi (desimetre) -> metre
  const src = view.geo, P = src.attributes.position.array;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { pos[i] = P[i] * k; pos[i + 1] = (P[i + 1] + 8.2) * k; pos[i + 2] = P[i + 2] * k; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const n of ['normal', 'color', 'skinIndex', 'skinWeight'])
    geo.setAttribute(n, new THREE.BufferAttribute(src.attributes[n].array.slice(), src.attributes[n].itemSize));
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
    new GLTFExporter().parse(scene, ok, no, { binary: true, animations: clips, onlyVisible: false }));
}

// Android'de köprü (MainActivity) ile İndirilenler'e, tarayıcıda normal indirme ile kaydeder.
export async function saveGLB(buffer, name) {
  if (window.AndroidBridge) {
    const b = new Uint8Array(buffer); let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return window.AndroidBridge.saveFile(name, 'model/gltf-binary', btoa(s));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  return 'Kaydedildi: ' + name;
}
