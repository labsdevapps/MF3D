import { loadData, Body, ageFromYears } from './morph.js';
import { View } from './view.js';
import { CATEGORIES, CLIPS } from './anim.js';
import { buildGLB, saveGLB } from './export.js';
import { EYE_COLORS } from './eye.js';

const $ = s => document.querySelector(s);
const err = m => { const e = $('#err'); e.textContent = String(m); e.hidden = false; };
addEventListener('error', e => err(e.message));
addEventListener('unhandledrejection', e => err(e.reason));

// Yüz özellikleri: [anahtar, ad] — kaydırıcı -100..100, 0 = varsayılan (hedefler: tools/convert_makehuman.py FACE)
const FACE = [['eyesize', 'Göz boyutu'], ['eyeopen', 'Göz açıklığı'], ['eyedist', 'Göz aralığı'], ['eyetilt', 'Göz eğimi'],
  ['brow', 'Kaş yüksekliği'], ['nosesize', 'Burun boyutu'], ['nosewidth', 'Burun genişliği'], ['nosetip', 'Burun ucu'],
  ['mouthw', 'Ağız genişliği'], ['lips', 'Dudak kalınlığı'], ['chinw', 'Çene genişliği'], ['chinfwd', 'Çene öne çıkıklığı'],
  ['cheek', 'Yanak dolgunluğu'], ['ear', 'Kulak boyutu'], ['forehead', 'Alın yüksekliği'], ['headw', 'Kafa genişliği']];
const GROUPS = { bebek: 1, cocuk: 8, ergen: 15, yetiskin: 30, yasli: 70 };
let body, view, raf = 0, heightScale = 1;

function refresh(fit = false) {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    view.update(body.apply(), body.p.age, heightScale);
    if (fit) view.fit();
    $('#yearsOut').textContent = Math.round(body.years()) + ' yaş';
    $('#age').value = Math.round(body.years());
    $('#gender').value = Math.round(body.p.gender * 100);
    mark('#sexRow', body.p.gender < 0.5 ? 'kiz' : 'erkek');
    fillCloth();
    fillBody();
    syncSkin();
    const y = body.years();
    mark('#groupRow', y < 4 ? 'bebek' : y < 13 ? 'cocuk' : y < 20 ? 'ergen' : y < 60 ? 'yetiskin' : 'yasli');
  });
}
function syncInset() {
  view.setInset(innerHeight - $('#panel').getBoundingClientRect().top); view.fit();
}
function mark(row, key) {
  document.querySelectorAll(row + ' button').forEach(b => b.classList.toggle('on', b.dataset.k === key));
}
// Cilt dokusu: ırk (raceRow) + cinsiyet + yaşa göre otomatik; eksik kombinasyonda en yakın doku
const SKIN_NAMES = { old_african_female: 'Yaşlı · Afrikalı kadın', old_african_male: 'Yaşlı · Afrikalı erkek', old_asian_female: 'Yaşlı · Asyalı kadın', old_asian_male: 'Yaşlı · Asyalı erkek', old_caucasian_female: 'Yaşlı · Avrupalı kadın', old_caucasian_male: 'Yaşlı · Avrupalı erkek', middleage_african_female: 'Orta yaş · Afrikalı kadın', middleage_african_male: 'Orta yaş · Afrikalı erkek', middleage_asian_female: 'Orta yaş · Asyalı kadın', middleage_asian_male: 'Orta yaş · Asyalı erkek', middleage_caucasian_female: 'Orta yaş · Avrupalı kadın', middleage_caucasian_male: 'Orta yaş · Avrupalı erkek', young_african_female: 'Genç · Afrikalı kadın', young_african_male: 'Genç · Afrikalı erkek', young_asian_female: 'Genç · Asyalı kadın', young_asian_male: 'Genç · Asyalı erkek', young_caucasian_female: 'Genç · Avrupalı kadın', young_caucasian_male: 'Genç · Avrupalı erkek' };
let skinMode = 'auto', skinKey;   // 'auto' | '' (düz ten) | doku anahtarı
function autoSkin() {
  const r = body.p.race, ra = r[0] >= 0.5 ? 'african' : r[1] >= 0.5 ? 'asian' : 'caucasian';
  const g = body.p.gender >= 0.5 ? 'male' : 'female', y = body.years();
  const ages = y < 30 ? ['young', 'middleage', 'old'] : y < 60 ? ['middleage', 'young', 'old'] : ['old', 'middleage', 'young'];
  for (const race of [ra, 'caucasian']) for (const age of ages) { const k = age + '_' + race + '_' + g; if (SKIN_NAMES[k]) return k; }
  return null;
}
async function syncSkin() {
  const key = skinMode === 'auto' ? autoSkin() : (skinMode || null);
  if (key === skinKey) return; skinKey = key;
  await view.setSkin(key); refresh();
}
// Vücut modeli: Standart (taban) veya kas gövdesi; cinsiyete göre filtrelenir
const BODY_NAMES = { male_muscle_13290: 'Kas gövde (erkek)', female_muscle_13442: 'Kas gövde (kadın)' };
let bodySide = null;
function fillBody() {
  const side = body.p.gender >= 0.5 ? 'male' : 'female';
  if (side === bodySide) return;
  bodySide = side;
  const sel = $('#bodySel'), prev = sel.value;
  const list = view.d.bodies.variants.filter(v => v.gender === side);
  sel.innerHTML = '<option value="">Standart</option>' + list.map(v => `<option value="${v.name}">${BODY_NAMES[v.name] || v.name}</option>`).join('');
  const pick = list.some(v => v.name === prev) ? prev : '';
  sel.value = pick; view.setBody(pick || null);
}
// Giysi seçicileri: cinsiyet kaydırıcısına göre (erkek / kadın) + unisex giysiler
const CLOTH_NAMES = { female_elegantsuit01: 'Kadın şık takım 01', female_sportsuit01: 'Kadın spor takım 01', fedora_cocked: 'Fötr şapka (eğik)', fedora01: 'Fötr şapka 01', male_casualsuit01: 'Günlük takım 01', male_casualsuit02: 'Günlük takım 02', male_casualsuit03: 'Günlük takım 03', male_casualsuit04: 'Günlük takım 04', male_casualsuit05: 'Günlük takım 05', male_worksuit01: 'İş takımı 01', male_elegantsuit01: 'Şık takım 01', shoes02: 'Ayakkabı 02', shoes03: 'Ayakkabı 03', shoes04: 'Ayakkabı 04', shoes05: 'Ayakkabı 05', shoes06: 'Ayakkabı 06', female_casualsuit01: 'Kadın takım 01', female_casualsuit02: 'Kadın takım 02', male_casualsuit06: 'Günlük takım 06', male_shoes01: 'Erkek ayakkabı 01' };
let clothSide = null;
function fillCloth(force = false) {
  const side = body.p.gender >= 0.5 ? 'male' : 'female';
  if (side === clothSide && !force) return;
  const init = clothSide === null;
  clothSide = side;
  for (const [kind, id] of [['suit', 'suitSel'], ['shoes', 'shoeSel'], ['hat', 'hatSel']]) {
    const sel = $('#' + id), prev = sel.value;
    const list = view.d.clothes.variants.filter(v => v.kind === kind && (v.gender === 'unisex' || v.gender === side));
    sel.innerHTML = '<option value="">Yok</option>' + list.map(v => `<option value="${v.name}">${CLOTH_NAMES[v.name] || v.name}</option>`).join('');
    const pick = list.some(v => v.name === prev) ? prev : (!init && prev === '') ? '' : (kind !== 'hat' && list[0] ? list[0].name : '');
    sel.value = pick; view.setCloth(kind, pick || null);
  }
}
function bindRange(id, fn) { $(id).addEventListener('input', e => { fn(+e.target.value); refresh(); }); }

(async () => {
  try {
    const data = await loadData('data/');
    body = new Body(data);
    view = new View($('#c'), data);
    document.querySelectorAll('#sexRow button').forEach(b => b.onclick = () => { body.p.gender = b.dataset.k === 'kiz' ? 0 : 1; refresh(); });
    document.querySelectorAll('#groupRow button').forEach(b => b.onclick = () => { body.p.age = ageFromYears(GROUPS[b.dataset.k]); refresh(true); });
    document.querySelectorAll('#raceRow button').forEach(b => b.onclick = () => {
      body.p.race = { eu: [0, 0, 1], as: [0, 1, 0], af: [1, 0, 0], mix: [1 / 3, 1 / 3, 1 / 3] }[b.dataset.k];
      mark('#raceRow', b.dataset.k); refresh();
    });
    bindRange('#age', v => { body.p.age = ageFromYears(v); });
    bindRange('#gender', v => { body.p.gender = v / 100; });
    bindRange('#weight', v => { body.p.weight = v / 100; });
    bindRange('#muscle', v => { body.p.muscle = v / 100; });
    bindRange('#height', v => { heightScale = v / 100; $('#heightOut').textContent = v + '%'; });
    $('#age').addEventListener('change', () => refresh(true));
    $('#height').addEventListener('change', () => view.fit());
    // yüz özellikleri: göz rengi + kaydırıcılar
    const eyeRow = $('#eyeRow'), faceBox = $('#faceBox'), faceOut = {};
    const setEye = k => { view.setEyeColor(k); $('#eyeName').textContent = EYE_COLORS[k][0]; mark('#eyeRow', k); };
    for (const [k, [name, hex]] of Object.entries(EYE_COLORS)) {
      const b = document.createElement('button'); b.dataset.k = k; b.title = name; b.setAttribute('aria-label', name);
      b.style.background = hex; b.onclick = () => setEye(k); eyeRow.append(b);
    }
    for (const [k, name] of FACE) {
      faceBox.insertAdjacentHTML('beforeend', `<label>${name} <span id="f_${k}_o">0</span></label><input id="f_${k}" type="range" min="-100" max="100" value="0">`);
      faceOut[k] = $('#f_' + k + '_o');
      $('#f_' + k).addEventListener('input', e => {
        const v = +e.target.value; body.p.face[k] = v / 100; faceOut[k].textContent = v > 0 ? '+' + v : v; refresh();
      });
    }
    faceBox.insertAdjacentHTML('beforeend', '<label>Ağız açıklığı <span id="mouth_o">0</span></label><input id="mouth" type="range" min="0" max="100" value="0">');
    $('#mouth').addEventListener('input', e => { const v = +e.target.value; $('#mouth_o').textContent = v; view.setMouth(v / 100); });
    // kaş + kirpik: biçim seçimi ve kaş rengi
    const hv = data.hair.variants, opts = k => '<option value="">Yok</option>' + hv.filter(x => x.kind === k).map((x, i) => `<option value="${x.name}">${i + 1}</option>`).join('');
    const hairNames = { afro01: 'Afro', bob01: 'Bob 1', bob02: 'Bob 2', braid01: 'Örgü', long01: 'Uzun', ponytail01: 'At kuyruğu', short01: 'Kısa 1', short02: 'Kısa 2', short03: 'Kısa 3', short04: 'Kısa 4' };
    faceBox.insertAdjacentHTML('beforeend', `<label>Saç</label><select id="hairSel"><option value="">Yok</option>${hv.filter(x => x.kind === 'hair').map(x => `<option value="${x.name}">${hairNames[x.name] || x.name}</option>`).join('')}</select><label>Saç rengi</label><div class="sw" id="hairRow"></div>`);
    for (const [name, hex] of [['Siyah', '#1c1613'], ['Koyu kahve', '#3b2a20'], ['Kahve', '#6a4630'], ['Kızıl', '#8a3f1f'], ['Sarı', '#c9a35a'], ['Gri', '#9a9893']]) {
      const b = document.createElement('button'); b.dataset.k = hex; b.title = name; b.setAttribute('aria-label', name); b.style.background = hex;
      b.onclick = () => { view.setHairColor(hex); mark('#hairRow', hex); }; $('#hairRow').append(b);
    }
    $('#hairSel').onchange = e => view.setHair('hair', e.target.value || null);
    $('#hairSel').value = 'short02'; mark('#hairRow', '#3b2a20'); view.setHair('hair', 'short02');
    faceBox.insertAdjacentHTML('beforeend', `<label>Kaş biçimi</label><select id="browSel">${opts('brow')}</select><label>Kaş rengi</label><div class="sw" id="browRow"></div><label>Kirpik</label><select id="lashSel">${opts('lash')}</select>`);
    for (const [name, hex] of [['Siyah', '#1c1613'], ['Koyu kahve', '#3b2a20'], ['Kahve', '#5a3d2b'], ['Sarı', '#b08a4a'], ['Gri', '#8a8782']]) {
      const b = document.createElement('button'); b.dataset.k = hex; b.title = name; b.setAttribute('aria-label', name); b.style.background = hex;
      b.onclick = () => { view.setBrowColor(hex); mark('#browRow', hex); }; $('#browRow').append(b);
    }
    $('#browSel').onchange = e => view.setHair('brow', e.target.value || null);
    $('#lashSel').onchange = e => view.setHair('lash', e.target.value || null);
    $('#browSel').value = 'eyebrow001'; $('#lashSel').value = 'eyelashes01'; mark('#browRow', '#3b2a20');
    view.setHair('brow', 'eyebrow001'); view.setHair('lash', 'eyelashes01');
    $('#faceReset').onclick = () => {
      $('#mouth').value = 0; $('#mouth_o').textContent = '0'; view.setMouth(0);
      body.p.face = {};
      for (const [k] of FACE) { $('#f_' + k).value = 0; faceOut[k].textContent = '0'; }
      refresh();
    };
    $('#faceFocus').onclick = () => view.focusFace();
    $('#suitSel').onchange = e => view.setCloth('suit', e.target.value || null);
    $('#shoeSel').onchange = e => view.setCloth('shoes', e.target.value || null);
    $('#hatSel').onchange = e => view.setCloth('hat', e.target.value || null);
    // giysi rengi: orijinal + hazir renkler (secili giysiye uygulanir, giysi degisince renk korunur)
    const CLOTH_COLORS = [['Orijinal', ''], ['Siyah', '#2a2a2e'], ['Gri', '#8d8f94'], ['Kırmızı', '#c0392b'], ['Pembe', '#d96fa0'], ['Mavi', '#2f6fb5'], ['Yeşil', '#3f8f4f'], ['Sarı', '#e0b830'], ['Kahve', '#7a5230']];
    for (const [kind, rowId] of [['suit', 'suitRow'], ['shoes', 'shoeRow'], ['hat', 'hatRow']]) {
      for (const [name, hex] of CLOTH_COLORS) {
        const b = document.createElement('button'); b.dataset.k = hex; b.title = name; b.setAttribute('aria-label', name);
        b.style.background = hex || 'linear-gradient(135deg,#d9a891 50%,#4f6f9f 50%)';
        b.onclick = () => { view.setClothColor(kind, hex || null); mark('#' + rowId, hex); };
        $('#' + rowId).append(b);
      }
      mark('#' + rowId, '');
    }
    $('#skinSel').innerHTML = '<option value="auto">Otomatik</option><option value="none">Düz ten</option>' + Object.entries(SKIN_NAMES).map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join('');
    $('#bodySel').onchange = e => view.setBody(e.target.value || null);
    $('#skinSel').onchange = e => { skinMode = e.target.value === 'none' ? '' : e.target.value; skinKey = undefined; syncSkin(); };
    setEye('brown');
    // hareket listesi (kategorilere göre)
    const box = $('#animBox'), chosen = new Set();
    const none = document.createElement('div'); none.className = 'anim';
    none.innerHTML = '<button class="on" data-id="">Hareketsiz</button>'; box.append(none);
    const setOn = id => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    none.firstChild.onclick = () => { view.play(null); setOn(''); };
    for (const cat of CATEGORIES) {
      if (!CLIPS.some(x => x.cat === cat.id)) continue;
      const h = document.createElement('h4'); h.textContent = cat.name; box.append(h);
      for (const c of CLIPS.filter(x => x.cat === cat.id)) {
        const row = document.createElement('div'); row.className = 'anim';
        row.innerHTML = `<button data-id="${c.id}">${c.name}</button><input type="checkbox" aria-label="${c.name} GLB'ye ekle">`;
        row.firstChild.onclick = () => { view.play(c.id); setOn(c.id); };
        row.lastChild.onchange = e => e.target.checked ? chosen.add(c.id) : chosen.delete(c.id);
        box.append(row);
      }
    }
    const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => e.hidden = true, 3500); };
    $('#export').onclick = async () => {
      const btn = $('#export'); btn.disabled = true;
      try {
        const ids = CLIPS.filter(c => chosen.has(c.id)).map(c => c.id);
        const buf = await buildGLB(view, ids);
        const name = `makehuman_${Math.round(body.years())}yas_${body.p.gender < 0.5 ? 'kadin' : 'erkek'}.glb`;
        toast(await saveGLB(buf, name) + (ids.length ? ` (${ids.length} hareket)` : ' (hareketsiz)'));
      } catch (e) { err(e); } finally { btn.disabled = false; }
    };
    $('#toggle').onclick = () => { $('#panel').classList.toggle('closed'); syncInset(); };
    addEventListener('resize', syncInset);
    mark('#raceRow', 'eu');
    window.mh = { view, body };
    $('#loading').remove(); refresh(true); requestAnimationFrame(() => requestAnimationFrame(syncInset));
  } catch (e) { err(e); }
})();
