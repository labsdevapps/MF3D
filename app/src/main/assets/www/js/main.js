import { parseWish, applyWish } from './wish.js';
import { loadData, Body, ageFromYears } from './morph.js';
import { View } from './view.js';
import { CATEGORIES, CLIPS } from './anim.js';
import { buildGLB, saveGLB, saveGLTF } from './export.js';
import { EYE_COLORS } from './eye.js';
import { isMinorYears, minorAllows } from './minor.js';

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
    { const cc = CLIPS.find(c => c.id === view.cur); if (cc && cc.adult && body.years() < 18) view.play(null); }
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
  const minor = isMinorYears(body.years()), key = side + (minor ? '-' : '+');
  if (key === bodySide) return;
  bodySide = key;
  const sel = $('#bodySel'), prev = sel.value;
  const list = view.d.bodies.variants.filter(v => v.gender === side && !minor);
  sel.innerHTML = '<option value="">Standart</option>' + list.map(v => `<option value="${v.name}">${BODY_NAMES[v.name] || v.name}</option>`).join('');
  const pick = list.some(v => v.name === prev) ? prev : '';
  sel.value = pick; view.setBody(pick || null);
}
// Giysi seçicileri: cinsiyet kaydırıcısına göre (erkek / kadın) + unisex giysiler
const CLOTH_NAMES = { female_elegantsuit01: 'Kadın şık takım 01', female_sportsuit01: 'Kadın spor takım 01', fedora_cocked: 'Fötr şapka (eğik)', fedora01: 'Fötr şapka 01', male_casualsuit01: 'Günlük takım 01', male_casualsuit02: 'Günlük takım 02', male_casualsuit03: 'Günlük takım 03', male_casualsuit04: 'Günlük takım 04', male_casualsuit05: 'Günlük takım 05', male_worksuit01: 'İş takımı 01', male_elegantsuit01: 'Şık takım 01', shoes02: 'Ayakkabı 02', shoes03: 'Ayakkabı 03', shoes04: 'Ayakkabı 04', shoes05: 'Ayakkabı 05', shoes06: 'Ayakkabı 06', female_casualsuit01: 'Kadın takım 01', female_casualsuit02: 'Kadın takım 02', male_casualsuit06: 'Günlük takım 06', male_shoes01: 'Erkek ayakkabı 01', 'elvs_crude_t-shirt_male': 'Basit tişört (erkek)', 'joepal_crude_t-shirt_female': 'Basit tişört (kadın)', skalldyrssuppe_tube_top_funky_colors: 'Straplez üst', 'toigo_basic_tucked_t-shirt': 'Tişört (içeri atılmış)', 'toigo_bodice-style_top': 'Korse üst', toigo_fisherman_sweater: 'Balıkçı kazağı', cortu_cargo_pants: 'Kargo pantolon', cortu_jeans_shorts: 'Kot şort', toigo_wool_pants: 'Yün pantolon', elvs_emt_uniform_jacket_female: 'Kurtarma ceketi (kadın)', elvs_emt_uniform_jacket_male: 'Kurtarma ceketi (erkek)', elvs_emt_uniform_pants_female: 'Kurtarma pantolonu (kadın)', elvs_emt_uniform_pants_male: 'Kurtarma pantolonu (erkek)', elvs_male_coveralls_1: 'Tulum (erkek)', elvs_racing_fire_suit_female1: 'Yarış tulumu (kadın)', elvs_racing_fire_suit_male1: 'Yarış tulumu (erkek)', punkduck_tennis_dress: 'Tenis elbisesi', uniform_doctor: 'Doktor önlüğü', uniform_police: 'Polis üniforması', uniform_chef: 'Aşçı kıyafeti', uniform_nurse: 'Hemşire forması', uniform_teacher: 'Öğretmen takımı', uniform_mechanic: 'Tamirci tulumu', uniform_construction: 'İnşaat tulumu', uniform_waiter: 'Garson kıyafeti', uniform_farmer: 'Çiftçi salopeti', uniform_tracksuit: 'Eşofman takımı', uniform_hat_police: 'Polis kepi', uniform_hat_hard: 'İnşaat kaskı', uniform_hat_chef: 'Aşçı şapkası', adult_bikini: 'Bikini', adult_swimsuit: 'Mayo', adult_trunks: 'Erkek mayo', adult_beach_dress: 'Plaj elbisesi', adult_evening_dress: 'Gece elbisesi' };
const UNIFORM = /^(elvs_emt|elvs_racing|elvs_male_cover|punkduck_tennis|uniform_|adult_)/;  // mesleki kıyafetler: rastgele karakterde çıkmaz
let clothSide = null;
function fillCloth(force = false) {
  const side = body.p.gender >= 0.5 ? 'male' : 'female';
  const adult = !isMinorYears(body.years());             // mayo, bikini, plaj/gece elbisesi yalnızca yetişkinde listelenir
  const key = side + (adult ? '+' : '-');
  if (key === clothSide && !force) return;
  const init = clothSide === null;
  clothSide = key;
  for (const [kind, id] of [['suit', 'suitSel'], ['shoes', 'shoeSel'], ['hat', 'hatSel'], ['pants', 'pantsSel']]) {
    const sel = $('#' + id), prev = sel.value;
    const list = view.d.clothes.variants.filter(v => v.kind === kind && (v.gender === 'unisex' || v.gender === side) && (adult || (kind !== 'pants' && minorAllows(v))));
    const mustWear = !adult && kind === 'suit';          // 18 yaş altında takım için "Yok" seçeneği yoktur
    sel.innerHTML = (mustWear ? '' : '<option value="">Yok</option>') + list.map(v => `<option value="${v.name}">${CLOTH_NAMES[v.name] || v.name}</option>`).join('');
    const pick = list.some(v => v.name === prev) ? prev : (!init && prev === '' && !mustWear) ? '' : (kind !== 'hat' && kind !== 'pants' && list[0] ? list[0].name : '');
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
    $('#hairSel').value = 'short01'; mark('#hairRow', '#3b2a20'); view.setHair('hair', 'short01');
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
    $('#suitSel').onchange = e => { view.setCloth('suit', e.target.value || null); if (e.target.value) { $('#pantsSel').value = ''; view.setCloth('pants', null); } };
    $('#shoeSel').onchange = e => view.setCloth('shoes', e.target.value || null);
    $('#hatSel').onchange = e => view.setCloth('hat', e.target.value || null);
    $('#pantsSel').onchange = e => { view.setCloth('pants', e.target.value || null); if (e.target.value) { $('#suitSel').value = ''; view.setCloth('suit', null); } };
    // giysi rengi: orijinal + hazir renkler (secili giysiye uygulanir, giysi degisince renk korunur)
    const CLOTH_COLORS = [['Orijinal', ''], ['Siyah', '#2a2a2e'], ['Gri', '#8d8f94'], ['Beyaz', '#f2f2f2'], ['Kırmızı', '#c0392b'], ['Pembe', '#d96fa0'], ['Mavi', '#2f6fb5'], ['Yeşil', '#3f8f4f'], ['Sarı', '#e0b830'], ['Kahve', '#7a5230']];
    for (const [kind, rowId] of [['suit', 'suitRow'], ['shoes', 'shoeRow'], ['hat', 'hatRow'], ['pants', 'pantsRow']]) {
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
    none.innerHTML = '<button class="on" data-id="">Hareketsiz (T-poz)</button>'; box.append(none);
    const setOn = id => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    none.firstChild.onclick = () => { view.play(null); setOn(''); };
    for (const cat of CATEGORIES) {
      if (!CLIPS.some(x => x.cat === cat.id)) continue;
      const h = document.createElement('h4'); h.textContent = cat.name; box.append(h);
      for (const c of CLIPS.filter(x => x.cat === cat.id)) {
        const row = document.createElement('div'); row.className = 'anim';
        row.innerHTML = `<button data-id="${c.id}">${c.name}</button><input type="checkbox" aria-label="${c.name} GLB'ye ekle">`;
        row.firstChild.onclick = () => { if (c.adult && body.years() < 18) return toast('Bu hareket yalnızca 18 yaş ve üzeri karakterler için açıktır.'); view.play(c.id); setOn(c.id); if (c.cat === 'cift' || c.cat === 'yetiskin') toast('Çift hareket: eş görünmez. Erkek ve kadın rolünü ayrı GLB olarak dışa aktarıp sahnede aynı orijine koyun.'); };
        row.lastChild.onchange = e => e.target.checked ? chosen.add(c.id) : chosen.delete(c.id);
        box.append(row);
      }
    }
    const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => e.hidden = true, Math.max(3500, t.length * 70)); };
    const doExport = async fmt => {
      const btns = [$('#export'), $('#exportGltf')]; btns.forEach(x => x.disabled = true);
      try {
        const minor = body.years() < 18, ids = CLIPS.filter(c => chosen.has(c.id) && !(c.adult && minor)).map(c => c.id);
        if (minor && CLIPS.some(c => chosen.has(c.id) && c.adult)) toast('18 yaş altı karakterde yetişkin hareketleri dışa aktarılmaz.');
        const name = `${Math.round(body.years())}yas_${body.p.gender < 0.5 ? 'kadin' : 'erkek'}.${fmt}`;
        const out = await buildGLB(view, ids, fmt === 'glb');
        const msg = await (fmt === 'glb' ? saveGLB(out, name) : saveGLTF(out, name));
        toast(msg + (ids.length ? ` (${ids.length} hareket)` : ' (hareketsiz)'));
      } catch (e) { err(e); } finally { btns.forEach(x => x.disabled = false); }
    };
    $('#export').onclick = () => doExport('glb');
    $('#exportGltf').onclick = () => doExport('gltf');
    /* panel yüksekliği ve sekmeler: js/ui.js */
    addEventListener('resize', syncInset);
    // ---- Yazıyla karakter: hazır metin -> Claude/ChatGPT/Gemini -> JSON cevap -> uygulama ----
    const HAIR_C = { black: '#1c1613', darkbrown: '#3b2a20', brown: '#6a4630', red: '#8a3f1f', blond: '#c9a35a', gray: '#9a9893' };
    const BROW_C = { black: '#1c1613', darkbrown: '#3b2a20', brown: '#5a3d2b', blond: '#b08a4a', gray: '#8a8782' };
    const CLOTH_C = { original: '', white: '#f2f2f2', black: '#2a2a2e', gray: '#8d8f94', red: '#c0392b', pink: '#d96fa0', blue: '#2f6fb5', green: '#3f8f4f', yellow: '#e0b830', brown: '#7a5230' };
    const GENDER_TR = { male: 'erkek', female: 'kadın', unisex: 'herkes' };
    const clothList = kind => data.clothes.variants.filter(v => v.kind === kind).map(v => v.name + ' (' + (GENDER_TR[v.gender] || v.gender) + ': ' + (CLOTH_NAMES[v.name] || v.name) + ')').join(', ');
    // 18 yas alti karakterlere uygunsuz giysi engeli
function minorSafe(o) {
  if (o.suit && o.suit !== 'none') o.pants = 'none';
  if (!o) return o;
  const fem = Number(o.gender) < 50;
  const okG = g => !g || g === 'unisex' || (fem ? g === 'female' : g === 'male');
  for (const kind of ['suit', 'shoes', 'hat', 'pants']) {
    const cur = (data.clothes.variants || []).find(x => x.kind === kind && x.name === o[kind]);
    if (cur && !okG(cur.gender)) {
      const alt = (data.clothes.variants || []).find(x => x.kind === kind && okG(x.gender));
      o[kind] = alt ? alt.name : 'none';
    }
  }
  if (!fem && o.hair && /long|bob|braid|ponytail/i.test(o.hair) && !o.hairLocked) o.hair = 'short01';
  // Iskelet eslesmesi dusuk kiyafetler gecici olarak devre disi (kopuk/delik gorunumu)
  const BAD_CLOTH = ['toigo_fisherman_sweater', 'skalldyrssuppe_tube_top_funky_colors', 'cortu_cargo_pants', 'cortu_jeans_shorts', 'toigo_wool_pants', 'toigo_bodice-style_top'];
  for (const kind of ['suit', 'shoes', 'hat', 'pants']) {
    if (BAD_CLOTH.includes(o[kind])) {
      const alt = (data.clothes.variants || []).find(x => x.kind === kind && !BAD_CLOTH.includes(x.name) && okG(x.gender));
      o[kind] = alt ? alt.name : 'none';
    }
  }
  if (!isMinorYears(Number(o.age))) return o;
  const safeOf = kind => { const v = (data.clothes.variants || []).find(x => x.kind === kind && minorAllows(x) && okG(x.gender) && !BAD_CLOTH.includes(x.name)); return v ? v.name : 'none'; };
  for (const kind of ['suit', 'hat', 'shoes']) {
    const cur = data.clothes.variants.find(x => x.kind === kind && x.name === o[kind]);
    if (cur && !minorAllows(cur)) o[kind] = safeOf(kind);
  }
  if (!o.suit || o.suit === 'none') o.suit = safeOf('suit');
  o.pants = 'none';
  o.body = 'standard';
  return o;
}
// Gorunum tipi: dort secenek esit olasilikli
const RACE_WEIGHTS = [['as', 25], ['af', 25], ['mix', 25], ['eu', 25]];
function pickRaceWeighted() {
  const total = RACE_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [name, w] of RACE_WEIGHTS) { if ((r -= w) < 0) return name; }
  return 'as';
}
// Yuz ozelliklerinde dogal cesitlilik (milliyete gore degil, sinirli rastgele kayma)
function faceVary(f) {
  const out = {};
  for (const [k] of FACE) {
    const base = Number((f && f[k]) || 0);
    const v = base + (Math.random() * 2 - 1) * 0.25;
    out[k] = Math.max(-1, Math.min(1, +v.toFixed(3)));
  }
  return out;
}
const firstCloth = kind => (data.clothes.variants.find(v => v.kind === kind) || {}).name || 'none';
    const buildPrompt = wish => {
      const faceEx = {}; for (const [k] of FACE) faceEx[k] = 0;
      const example = { age: 35, gender: 100, weight: 50, muscle: 50, height: 100, race: 'eu', body: 'standard', eye: 'brown', hair: 'short01', hair_color: 'darkbrown', brow_color: 'darkbrown', face: faceEx, suit: firstCloth('suit'), suit_color: 'original', shoes: firstCloth('shoes'), shoes_color: 'black', hat: 'none', hat_color: 'original', pants: firstCloth('pants'), pants_color: 'original', not: '' };
      return [
        'Sen bir 3B insan karakter uygulaması için ayar üreten bir asistansın. Aşağıdaki kurallara ve alan listesine göre, mesajın EN ALTINDAKİ isteğe uygun karakter ayarlarını hazırla.',
        '',
        'KURALLAR:',
        '- Cevap olarak SADECE tek bir JSON nesnesi yaz. Başka açıklama, başlık, selamlama veya yorum yazma.',
        '- Markdown kullanma, ``` kod bloğu açma. Cevap doğrudan { karakteriyle başlasın ve } karakteriyle bitsin.',
        '- Aşağıdaki tüm alanları doldur. İstekte belirtilmeyen alanları makul, ortalama değerlerle doldur (rastgele değil).',
        '- Uygulamada olmayan bir şey istenirse (örneğin gözlük, sakal) en yakın seçeneği seç ve "not" alanına bir cümleyle neyin olmadığını yaz.',
        '- Yalnızca aşağıda verilen değerleri kullan.',
        '',
        'ALANLAR:',
        'age: yaş, 1-90 arası tam sayı',
        'gender: 0 = kadın, 100 = erkek (0-100 arası tam sayı)',
        'weight: kilo, 0 = çok zayıf, 50 = normal, 100 = çok kilolu',
        'muscle: kas, 0 = çok zayıf yapılı, 50 = normal, 100 = çok kaslı',
        'height: boy yüzdesi, 90-110 arası (100 = ortalama)',
        'race: eu (Avrupalı), as (Asyalı), af (Afrikalı), mix (karışık)',
        'body: standard veya muscle (muscle yalnızca belirgin kaslı bir gövde isteniyorsa)',
        'eye: brown, hazel, amber, green, blue, gray, black',
        'hair: none veya ' + data.hair.variants.filter(v => v.kind === 'hair').map(v => v.name + ' (' + (hairNames[v.name] || v.name) + ')').join(', '),
        'hair_color: black, darkbrown, brown, red, blond, gray',
        'brow_color: black, darkbrown, brown, blond, gray',
        'face: şu 16 anahtarla -100 ile 100 arası sayılar (0 = ortalama; çoğu için -50 ile 50 arası yeterli): ' + FACE.map(([k, n]) => k + ' (' + n + ')').join(', '),
        'suit: none veya ' + clothList('suit'),
        'shoes: none veya ' + clothList('shoes'),
        'hat: none veya ' + clothList('hat'),
        'pants: ' + clothList('pants') + ' (alt giysi; ZORUNLU, none yazma)',
        'Yaşı 18den küçük karakterlere (çocuk, bebek) askılı, straplez, tüp, dekolte, kesik, mayo, bodi gibi uygunsuz giysi seçme; sade ve yaşa uygun giysi seç.',
        '(Erkek karakter için yalnızca erkek ve herkes giysilerini, kadın karakter için yalnızca kadın ve herkes giysilerini seç. Kıyafet belirtilmediyse suit için sade bir günlük takım, shoes için uygun bir ayakkabı seç, hat için none yaz.)',
        'suit_color, shoes_color, hat_color, pants_color: original, black, gray, red, pink, blue, green, yellow, brown',
        'not: kısa Türkçe not (yoksa boş metin)',
        '',
        'ÖRNEK ÇIKTI BİÇİMİ (yalnızca biçim içindir, değerleri isteğime göre değiştir):',
        JSON.stringify(example),
        '',
        'ŞİMDİ YUKARIDAKİ KURALLARA GÖRE, AŞAĞIDAKİ İSTEK İÇİN SADECE JSON NESNESİNİ YAZ:',
        'İSTEĞİM: ' + wish
      ].join('\n');
    };
    const parseReply = t => {
      const s = String(t || ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a < 0 || b <= a) throw new Error('Cevapta JSON bulunamadı');
      const raw = s.slice(a, b + 1);
      let o;
      try { o = JSON.parse(raw); } catch (e) {
        try { o = JSON.parse(raw.replace(/[\u201c\u201d]/g, '"')); } catch (e2) { throw new Error('Cevap okunamadı: yapay zekânın cevabının tamamını kopyala'); }
      }
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Geçersiz cevap');
      return o;
    };
    const num = (v, lo, hi) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
    const pick = (v, list) => { const s = typeof v === 'string' ? v.trim().toLowerCase() : ''; return list.includes(s) ? s : null; };
    const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
    const applyChar = async (o, options = {}) => {
      let n;
      if ((n = num(o.gender, 0, 100)) !== null) body.p.gender = n / 100;
      if ((n = num(o.age, 1, 90)) !== null) body.p.age = ageFromYears(n);
      if ((n = num(o.weight, 0, 100)) !== null) { body.p.weight = n / 100; $('#weight').value = Math.round(n); }
      if ((n = num(o.muscle, 0, 100)) !== null) { body.p.muscle = n / 100; $('#muscle').value = Math.round(n); }
      if ((n = num(o.height, 90, 110)) !== null) { heightScale = n / 100; $('#height').value = Math.round(n); $('#heightOut').textContent = Math.round(n) + '%'; }
      const rc = pick(o.race, ['eu', 'as', 'af', 'mix']);
      if (rc) { body.p.race = { eu: [0, 0, 1], as: [0, 1, 0], af: [1, 0, 0], mix: [1 / 3, 1 / 3, 1 / 3] }[rc]; mark('#raceRow', rc); }
      if (o.face && typeof o.face === 'object' && !Array.isArray(o.face)) {
        body.p.face = {};
        for (const [k] of FACE) {
          const v = Math.round(num(o.face[k], -100, 100) || 0);
          if (v) body.p.face[k] = v / 100;
          $('#f_' + k).value = v; faceOut[k].textContent = v > 0 ? '+' + v : v;
        }
      }
      refresh(true);
      await nextFrame(); await nextFrame();   // cinsiyete göre giysi/vücut listeleri dolsun
      const ey = pick(o.eye, Object.keys(EYE_COLORS)); if (ey) setEye(ey);
      if (typeof o.hair === 'string') {
        const h = o.hair.trim().toLowerCase(), names = data.hair.variants.filter(v => v.kind === 'hair').map(v => v.name);
        const name = (h === 'none' || h === '') ? '' : names.includes(h) ? h : null;
        if (name !== null) { $('#hairSel').value = name; view.setHair('hair', name || null); }
      }
      const hc = pick(o.hair_color, Object.keys(HAIR_C));
      if (hc) { view.setHairColor(HAIR_C[hc]); mark('#hairRow', HAIR_C[hc]); }
      const bc = pick(o.brow_color, Object.keys(BROW_C)) || (hc ? (hc === 'red' ? 'brown' : hc) : null);
      if (bc) { view.setBrowColor(BROW_C[bc]); mark('#browRow', BROW_C[bc]); }
      const bd = pick(o.body, ['standard', 'muscle']);
      if (bd) {
        const sel = $('#bodySel'), opt = [...sel.options].find(x => x.value !== '');
        const v = bd === 'muscle' && opt ? opt.value : '';
        sel.value = v; view.setBody(v || null);
      }
      for (const [kind, id, rowId] of [['suit', 'suitSel', 'suitRow'], ['shoes', 'shoeSel', 'shoeRow'], ['hat', 'hatSel', 'hatRow'], ['pants', 'pantsSel', 'pantsRow']]) {
        const sel = $('#' + id);
        if (typeof o[kind] === 'string') {
          const t = o[kind].trim().toLowerCase(), val = t === 'none' ? '' : t;
          if (val === '' || [...sel.options].some(x => x.value === val)) { sel.value = val; view.setCloth(kind, val || null); }
        }
        const cc = pick(o[kind + '_color'], Object.keys(CLOTH_C));
        if (cc) { view.setClothColor(kind, CLOTH_C[cc] || null); mark('#' + rowId, CLOTH_C[cc]); }
      }
      refresh();
      if (!options.silent) toast(typeof o.not === 'string' && o.not.trim() ? o.not.trim().slice(0, 240) : 'Karakter hazır');
    };

    // Kontrollü kombinasyon üretimi: uyumlu karakter temaları + geniş varyasyon havuzu.
    const randomPick = list => list[Math.floor(Math.random() * list.length)];
    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const vary = (base, spread, min = -100, max = 100) => Math.max(min, Math.min(max, base + randomInt(-spread, spread)));
    const RANDOM_ARCHETYPES = [
      { gender: 0, ageMin: 7, ageMax: 12, muscle: 32, weight: 40, height: 96, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 8, ageMax: 13, muscle: 45, weight: 45, height: 98, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 14, ageMax: 19, muscle: 36, weight: 42, height: 99, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 15, ageMax: 19, muscle: 55, weight: 48, height: 103, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 21, ageMax: 29, muscle: 34, weight: 43, height: 101, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 22, ageMax: 30, muscle: 60, weight: 50, height: 105, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 30, ageMax: 39, muscle: 43, weight: 52, height: 99, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 31, ageMax: 40, muscle: 50, weight: 56, height: 101, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 40, ageMax: 49, muscle: 38, weight: 48, height: 98, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 41, ageMax: 50, muscle: 54, weight: 58, height: 102, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 65, ageMax: 78, muscle: 30, weight: 54, height: 96, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 66, ageMax: 80, muscle: 38, weight: 58, height: 99, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 75, ageMax: 90, muscle: 25, weight: 62, height: 94, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 76, ageMax: 90, muscle: 32, weight: 64, height: 97, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 50, ageMax: 64, muscle: 42, weight: 58, height: 97, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 51, ageMax: 64, muscle: 48, weight: 60, height: 100, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 20, ageMax: 28, muscle: 55, weight: 48, height: 105, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 20, ageMax: 29, muscle: 78, weight: 43, height: 108, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 25, ageMax: 35, muscle: 28, weight: 38, height: 103, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 27, ageMax: 37, muscle: 42, weight: 62, height: 98, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 35, ageMax: 45, muscle: 60, weight: 66, height: 96, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 36, ageMax: 46, muscle: 35, weight: 42, height: 104, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 45, ageMax: 55, muscle: 48, weight: 57, height: 100, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 45, ageMax: 55, muscle: 65, weight: 52, height: 106, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 55, ageMax: 65, muscle: 25, weight: 48, height: 94, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 55, ageMax: 65, muscle: 28, weight: 50, height: 97, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 6, ageMax: 10, muscle: 42, weight: 46, height: 94, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 10, ageMax: 14, muscle: 52, weight: 49, height: 97, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 11, ageMax: 15, muscle: 30, weight: 38, height: 96, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 12, ageMax: 16, muscle: 65, weight: 55, height: 100, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 16, ageMax: 20, muscle: 48, weight: 50, height: 101, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 17, ageMax: 21, muscle: 40, weight: 43, height: 103, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 22, ageMax: 32, muscle: 70, weight: 58, height: 106, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 24, ageMax: 34, muscle: 30, weight: 36, height: 102, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 32, ageMax: 42, muscle: 32, weight: 62, height: 95, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 33, ageMax: 43, muscle: 82, weight: 55, height: 109, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 42, ageMax: 52, muscle: 50, weight: 44, height: 104, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 43, ageMax: 53, muscle: 44, weight: 66, height: 96, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 52, ageMax: 62, muscle: 35, weight: 64, height: 95, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 53, ageMax: 63, muscle: 70, weight: 46, height: 108, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 62, ageMax: 72, muscle: 55, weight: 52, height: 101, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 63, ageMax: 73, muscle: 58, weight: 60, height: 103, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 70, ageMax: 82, muscle: 20, weight: 70, height: 92, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 70, ageMax: 82, muscle: 24, weight: 68, height: 95, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 18, ageMax: 25, muscle: 45, weight: 55, height: 97, face: { eyesize: 10, eyeopen: 8, eyetilt: 5, brow: 4, mouthw: 7, lips: 9, cheek: 8 } },
      { gender: 100, ageMin: 19, ageMax: 26, muscle: 68, weight: 47, height: 107, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } },
      { gender: 0, ageMin: 28, ageMax: 38, muscle: 25, weight: 35, height: 105, face: { eyesize: 5, eyeopen: 5, nosesize: 3, mouthw: 5, lips: 6, cheek: 4 } },
      { gender: 100, ageMin: 29, ageMax: 39, muscle: 35, weight: 70, height: 94, face: { brow: -7, nosewidth: 5, chinw: 9, chinfwd: 9, headw: 3 } },
      { gender: 0, ageMin: 38, ageMax: 48, muscle: 75, weight: 60, height: 108, face: { eyesize: 3, eyeopen: -8, eyedist: -6, eyetilt: -7, brow: 10, nosesize: 12, nosewidth: 10, mouthw: -8, lips: -6, chinw: 12, cheek: -10, headw: 8 } },
      { gender: 100, ageMin: 39, ageMax: 49, muscle: 25, weight: 38, height: 100, face: { brow: -4, nosewidth: 3, mouthw: 4, chinw: 8, chinfwd: 7 } }
    ];
    const randomColor = list => randomPick(list);
    // Kıyafet renkleri: giysi başına ayrı, doğal paletler ('original' = giysinin kendi dokusu).
    // Canlı renkler (kırmızı, pembe, mavi, yeşil, sarı) iki parçada tekrar etmez; üç parça asla aynı renk olmaz.
    const VIVID = ['red', 'pink', 'blue', 'green', 'yellow'];
    const SUIT_PAL = ['original', 'original', 'black', 'gray', 'white', 'red', 'pink', 'blue', 'green', 'yellow', 'brown'];
    const PANTS_PAL = ['original', 'original', 'black', 'gray', 'blue', 'brown', 'green', 'white'];
    const SHOES_PAL = ['original', 'black', 'black', 'brown', 'brown', 'gray', 'white'];
    function randomOutfitColors() {
      let s, p, h;
      for (let i = 0; i < 30; i++) {
        s = randomPick(SUIT_PAL); p = randomPick(PANTS_PAL); h = randomPick(SHOES_PAL);
        const cs = [s, p, h].filter(c => c !== 'original'), vv = cs.filter(c => VIVID.includes(c));
        const dupVivid = new Set(vv).size < vv.length;
        const allSame = cs.length === 3 && new Set(cs).size === 1;
        const twoSame = s !== 'original' && s === h && VIVID.includes(s);
        if (!dupVivid && !allSame && !twoSame) break;
      }
      return { suit: s, pants: p, shoes: h };
    }
    $('#randomChar').onclick = async () => {
      const btn = $('#randomChar'); btn.disabled = true;
      try {
        const wv = (window.__wish && window.__wish.ov) || {};
        let pool = RANDOM_ARCHETYPES;
        if (wv.gender !== undefined) pool = pool.filter(a => a.gender === wv.gender);
        if (wv.age !== undefined) pool = pool.slice().sort((a, b) => Math.abs((a.ageMin + a.ageMax) / 2 - wv.age) - Math.abs((b.ageMin + b.ageMax) / 2 - wv.age)).slice(0, 4);
        const base = randomPick(pool);
        const genderValue = base.gender;
        const gender = genderValue >= 50 ? 'male' : 'female';
        const clothing = kind => {
          const list = data.clothes.variants.filter(v => v.kind === kind && !UNIFORM.test(v.name) && (v.gender === gender || v.gender === 'unisex'));
          return list.length ? randomPick(list).name : 'none';
        };
        const hairs = data.hair.variants.filter(v => v.kind === 'hair');
        const brows = data.hair.variants.filter(v => v.kind === 'brow');
        const lashes = data.hair.variants.filter(v => v.kind === 'lash');
        const hair = hairs.length ? randomPick(hairs).name : 'none';
        const race = pickRaceWeighted();
        const hairColor = randomColor(['black', 'darkbrown', 'brown', 'red', 'blond', 'gray']);
        const face = {};
        for (const [key, value] of Object.entries(base.face)) face[key] = vary(value, 12);
        // Her üretimde yüzün birkaç özelliği de bağımsız ama ölçülü değişir.
        for (const [key, spread] of Object.entries({ eyesize: 8, eyeopen: 8, eyedist: 7, eyetilt: 8, brow: 8, nosesize: 9, nosewidth: 8, nosetip: 8, mouthw: 8, lips: 8, chinw: 8, chinfwd: 8, cheek: 8, ear: 6, forehead: 7, headw: 7 })) {
          if (face[key] === undefined || Math.random() < 0.42) face[key] = randomInt(-spread, spread);
        }
        const hat = 'none';
        const oc = randomOutfitColors();
        const o = {
          age: randomInt(base.ageMin, base.ageMax), gender: genderValue,
          weight: vary(base.weight, 10, 30, 68), muscle: vary(base.muscle, 13, 20, 88),
          height: vary(base.height, 6, 94, 108), race,
          body: base.ageMin >= 18 && base.ageMax <= 60 && base.muscle > 68 && Math.random() < 0.55 ? 'muscle' : 'standard',
          eye: randomColor(Object.keys(EYE_COLORS)), hair,
          hair_color: hairColor, brow_color: hairColor === 'red' ? 'brown' : hairColor,
          face: faceVary(face), suit: clothing('suit'), suit_color: oc.suit,
          shoes: clothing('shoes'), shoes_color: oc.shoes,
          pants: (clothing('pants') !== 'none' ? clothing('pants') : firstCloth('pants')), pants_color: oc.pants,
          hat, hat_color: randomColor(['black', 'gray', 'red', 'blue', 'brown'])
        };
        applyWish(o, window.__wish && window.__wish.ov, data);
        await applyChar(minorSafe(o), { silent: true });
        // Kaş ve kirpik varyasyonlarını da mevcut seçim alanlarına uygula.
        if (brows.length) { const b = randomPick(brows).name; $('#browSel').value = b; view.setHair('brow', b); }
        if (lashes.length) { const l = randomPick(lashes).name; $('#lashSel').value = l; view.setHair('lash', l); }
      } catch (e) { toast('Karakter oluşturulamadı: ' + (e.message || e)); }
      finally { btn.disabled = false; }
    };
    const bridge = window.AndroidBridge;
    const AI_URL = { claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/', gemini: 'https://gemini.google.com/app' };
    const copyTxt = async t => { try { if (bridge && bridge.copyText) return !!bridge.copyText(t); await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } };
    const pasteTxt = async () => { try { if (bridge && bridge.pasteText) return String(bridge.pasteText() || ''); return await navigator.clipboard.readText(); } catch (e) { return ''; } };
$('#applyChar').onclick = async () => {
      const btn = $('#applyChar'), text = $('#wish').value.trim();
      if (!text) { toast('Önce istediğin karakteri yaz'); return; }
      const w = parseWish(text);
      btn.disabled = true; window.__wish = w;
      try { await $('#randomChar').onclick(); }
      finally { window.__wish = null; btn.disabled = false; }
      toast((w.summary.length ? 'Anlaşılan: ' + w.summary.join(', ') + '. Yazmadıkların rastgele seçildi.' : 'Yazıdan bir özellik anlaşılamadı, rastgele oluşturuldu.') + (w.notes ? ' ' + w.notes : '') + (w.ov.missing && w.ov.missing.length ? ' ' + w.ov.missing.join(', ') + ' uygulamada yok.' : ''));
    };
    mark('#raceRow', 'eu');
    window.mh = { view, body };
    $('#loading').remove(); refresh(true); requestAnimationFrame(() => requestAnimationFrame(syncInset));
  } catch (e) { err(e); }
})();
