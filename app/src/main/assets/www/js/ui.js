// Arayüz: sekmeler, sürüklenebilir panel, çip seçiciler, renk adları, hareket araçları
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const buzz = () => { try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} };
const panel = $('#panel'), head = $('#head'), grip = $('#grip');

// ---- panel yüksekliği: küçük (sadece sekmeler) / orta / büyük ----
const peekH = () => head.offsetHeight;
const midH = () => Math.round(innerHeight * 0.60);
const tallH = () => Math.round(innerHeight * 0.85);
let rz = 0;
function setH(h) {
  h = Math.max(peekH(), Math.min(tallH(), h));
  panel.style.setProperty('--ph', h + 'px');
  panel.classList.toggle('peek', h <= peekH() + 2);
  if (!rz) rz = requestAnimationFrame(() => { rz = 0; window.dispatchEvent(new Event('resize')); });
}
let drag = null;
grip.addEventListener('pointerdown', e => {
  drag = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false };
  panel.classList.add('drag'); grip.setPointerCapture(e.pointerId);
});
grip.addEventListener('pointermove', e => {
  if (!drag) return;
  const dy = drag.y - e.clientY;
  if (Math.abs(dy) > 5) drag.moved = true;
  if (drag.moved) setH(drag.h + dy);
});
const endDrag = () => {
  if (!drag) return;
  const d = drag; drag = null; panel.classList.remove('drag');
  const h = panel.getBoundingClientRect().height, snaps = [peekH(), midH(), tallH()];
  if (!d.moved) { const i = snaps.findIndex(s => Math.abs(s - h) < 24); setH(snaps[(i + 1) % 3]); }
  else setH(snaps.reduce((a, b) => Math.abs(b - h) < Math.abs(a - h) ? b : a));
  buzz();
};
grip.addEventListener('pointerup', endDrag);
grip.addEventListener('pointercancel', endDrag);
panel.addEventListener('transitionend', e => { if (e.target === panel && e.propertyName === 'height') window.dispatchEvent(new Event('resize')); });

// ---- sekmeler ----
const tabs = $$('#tabs button');
function openTab(t) {
  tabs.forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $$('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
  panel.scrollTop = 0;
}
tabs.forEach(b => b.addEventListener('click', () => {
  openTab(b.dataset.t);
  if (panel.classList.contains('peek')) setH(midH());
  buzz();
}));

// ---- açılır listeleri yatay çip şeridine çevir ----
const CHIP_IDS = ['bodySel', 'hairSel', 'browSel', 'lashSel', 'suitSel', 'shoeSel', 'hatSel', 'pantsSel'];
const valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
function chipify(sel) {
  if (sel._chips) return;
  const box = document.createElement('div'); box.className = 'chips';
  sel.after(box); sel.classList.add('chipped'); sel._chips = box;
  let sig = '', last = null;
  const sync = () => {
    const opts = [...sel.options], s = opts.map(o => o.value + '|' + o.textContent).join('\n');
    if (s !== sig) {
      sig = s; box.textContent = '';
      for (const o of opts) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value; b.textContent = o.textContent;
        b.onclick = () => {
          if (sel.value === o.value) return;
          sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); buzz();
        };
        box.append(b);
      }
    }
    const v = sel.value;
    for (const b of box.children) b.classList.toggle('on', b.dataset.v === v);
    if (v !== last) {
      last = v;
      const on = box.querySelector('button.on');
      if (on) box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
    }
  };
  Object.defineProperty(sel, 'value', { configurable: true, get() { return valDesc.get.call(this); }, set(v) { valDesc.set.call(this, v); sync(); } });
  new MutationObserver(sync).observe(sel, { childList: true });
  sync();
}

// ---- renk dairelerinin altına seçili rengin adı ----
function caption(sw) {
  if (sw._cap || sw.id === 'eyeRow') return;
  const c = document.createElement('div'); c.className = 'swName'; sw.after(c); sw._cap = c;
  const s = () => { const on = sw.querySelector('button.on'); c.textContent = on ? 'Renk: ' + on.title : ''; c.hidden = !on; };
  new MutationObserver(s).observe(sw, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  s();
}

function upgrade() {
  for (const id of CHIP_IDS) { const s = document.getElementById(id); if (s) chipify(s); }
  $$('.sw').forEach(caption);
}
new MutationObserver(upgrade).observe(panel, { childList: true, subtree: true });
upgrade();

// ---- yüz kaydırıcıları: değeri vurgula, dokununca sıfırla ----
const faceBox = $('#faceBox');
const hl = () => $$('label span', faceBox).forEach(sp => sp.classList.toggle('nz', +sp.textContent !== 0 && sp.textContent.trim() !== ''));
new MutationObserver(hl).observe(faceBox, { subtree: true, childList: true, characterData: true });
faceBox.addEventListener('click', e => {
  const sp = e.target.closest('label span'); if (!sp) return;
  const inp = sp.parentElement.nextElementSibling;
  if (inp && inp.type === 'range') { inp.value = 0; inp.dispatchEvent(new Event('input', { bubbles: true })); buzz(); }
});

// ---- hareketler: hepsini seç / kaldır + sayaç ----
const animBox = $('#animBox');
const count = () => {
  const n = $$('input[type=checkbox]', animBox).filter(c => c.checked).length;
  $('#animCount').textContent = n + ' hareket seçili';
  const on = animBox.querySelector('.anim button.on'), name = on && on.dataset.id ? on.textContent : '';
  $('#animNote').textContent = 'Önizleme: ' + (name || 'yok (T-poz)') + ' · GLB\'ye eklenecek: ' + (n ? n + ' hareket' : 'hiçbiri (hareketsiz kaydedilir)');
};
const setAll = v => {
  $$('input[type=checkbox]', animBox).filter(c => !c.closest('.anim').hidden).forEach(c => { if (c.checked !== v) { c.checked = v; c.dispatchEvent(new Event('change', { bubbles: true })); } });
  count(); buzz();
};
animBox.addEventListener('change', count);
animBox.addEventListener('click', count);
new MutationObserver(count).observe(animBox, { childList: true });
count();
// arama: ad eşleşmeyen satırları ve boş kalan kategori başlıklarını gizle
const trLow = s => s.toLocaleLowerCase('tr');
$('#animSearch').addEventListener('input', e => {
  const q = trLow(e.target.value.trim());
  let head = null, shown = 0, any = 0;
  const flush = () => { if (head) head.hidden = q !== '' && !shown; };
  for (const el of animBox.children) {
    if (el.tagName === 'H4') { flush(); head = el; shown = 0; continue; }
    if (!el.classList.contains('anim')) continue;
    const id = el.firstChild.dataset.id;
    if (!id) { el.hidden = q !== ''; continue; }
    const ok = !q || trLow(el.firstChild.textContent).includes(q);
    el.hidden = !ok; if (ok) { shown++; any++; }
  }
  flush();
  $('#animEmpty').hidden = !q || any > 0;
});
$('#animAll').onclick = () => setAll(true);
$('#animNone').onclick = () => setAll(false);

// ---- kamera düğmesi ----
$('#camReset').onclick = () => { if (window.mh && window.mh.view) window.mh.view.fit(); buzz(); };

// ---- aksesuar sekmesi: gerçek parçalar (view.d.clothes, tür acc_*) + yakında listesi ----
// Cinsiyet: f kadın, m erkek, u unisex. Yaş grubu: b bebek 0-3, c çocuk 4-12, a yetişkin 13+
// Gerçek parçaların türü, cinsiyeti, yaşı ve adı tools/convert_makehuman.py içindeki ACC_META tablosundadır.
const ACC_TYPES = [['acc_face', 'Yüz'], ['acc_ear', 'Kulak'], ['acc_neck', 'Boyun'], ['acc_hand', 'El'], ['acc_held', 'Elde'], ['acc_weapon', 'Silah'], ['acc_other', 'Diğer']];
const ACC_SOON = {   // henüz üretilmemiş parçalar: [ad, cinsiyet, yaş grupları]
  acc_face: [['Maske', 'u', 'ca'], ['Dalış gözlüğü', 'u', 'ca'], ['VR gözlüğü', 'u', 'a']],
  acc_ear: [['Halka küpe', 'f', 'a'], ['Kulaklık', 'u', 'ca']],
  acc_neck: [['Eşarp', 'u', 'ca'], ['Kravat', 'm', 'a'], ['Papyon', 'm', 'ca'], ['Önlük', 'u', 'b']],
  acc_hand: [['Bilezik', 'f', 'ca'], ['Yüzük', 'u', 'a'], ['Eldiven', 'u', 'ca']],
  acc_held: [['Kitap', 'u', 'ca'], ['Laptop', 'u', 'a'], ['Şemsiye', 'u', 'ca'], ['Bardak', 'u', 'ca'], ['Biberon', 'u', 'b']],
  acc_weapon: [['Kılıç', 'u', 'a'], ['Kalkan', 'u', 'a'], ['Yay', 'u', 'a']],
  acc_other: [['Çanta', 'f', 'a'], ['Kemer', 'u', 'a'], ['Emzik', 'u', 'b']]
};
const ACC_SEX = { f: 'kadın', m: 'erkek', u: 'unisex' };
const ACC_AGE = { b: 'bebek', c: 'çocuk', a: 'yetişkin' };
const SEXC = { female: 'f', male: 'm', unisex: 'u' };
let accType = 'acc_face', accAll = false, accSig = '';
const accSel = {};                                   // tür -> seçili parça adı
const accView = () => { const m = window.mh; return m && m.view && m.view.d && m.view.d.clothes ? m.view : null; };
const accYears = () => parseInt($('#yearsOut').textContent, 10) || +$('#age').value;
const accGroup = y => y <= 3 ? 'b' : y <= 12 ? 'c' : 'a';
const accSex = () => +$('#gender').value < 50 ? 'f' : 'm';
const accFits = (s, a, sx, g) => (s === 'u' || s === sx) && a.includes(g);
const accReal = kind => { const v = accView(); return v ? v.d.clothes.variants.filter(x => x.kind === kind) : []; };
function accSet(kind, name) {
  const v = accView(); if (!v) return;
  accSel[kind] = name || '';
  v.setCloth(kind, name || null);
}
// Karakterin yaşı veya cinsiyeti değişince uymayan seçili parçalar çıkarılır
function accCheck() {
  if (accAll) return;
  const g = accGroup(accYears()), sx = accSex();
  for (const [kind] of ACC_TYPES) {
    const name = accSel[kind]; if (!name) continue;
    const x = accReal(kind).find(r => r.name === name);
    if (!x || !accFits(SEXC[x.gender] || 'u', x.ages || 'cba', sx, g)) accSet(kind, null);
  }
}
function accRender() {
  const types = $('#accTypes'), items = $('#accItems'), note = $('#accNote');
  if (!types) return;
  const years = accYears(), g = accGroup(years), sx = accSex();
  types.textContent = ''; items.textContent = '';
  for (const [k, n] of ACC_TYPES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = n;
    b.classList.toggle('on', k === accType);
    b.onclick = () => { accType = k; accRender(); buzz(); };
    types.append(b);
  }
  const none = document.createElement('button'); none.type = 'button'; none.textContent = 'Yok';
  none.classList.toggle('on', !accSel[accType]);
  none.onclick = () => { accSet(accType, null); accRender(); buzz(); };
  items.append(none);
  const real = accReal(accType), labels = new Set(real.map(x => x.label));
  let shown = 0;
  for (const x of real) {
    const s = SEXC[x.gender] || 'u', a = x.ages || 'cba';
    if (!accAll && !accFits(s, a, sx, g)) continue;
    const b = document.createElement('button'); b.type = 'button'; shown++;
    b.textContent = (x.label || x.name) + (accAll ? ' (' + ACC_SEX[s] + ', ' + [...a].map(c => ACC_AGE[c]).join('/') + ')' : '');
    b.classList.toggle('on', accSel[accType] === x.name);
    b.onclick = () => { accSet(accType, accSel[accType] === x.name ? null : x.name); accRender(); buzz(); };
    items.append(b);
  }
  let soon = 0;
  for (const [name, s, a] of ACC_SOON[accType] || []) {
    if (labels.has(name) || (!accAll && !accFits(s, a, sx, g))) continue;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'soon'; soon++;
    b.textContent = accAll ? name + ' (' + ACC_SEX[s] + ', ' + [...a].map(c => ACC_AGE[c]).join('/') + ')' : name;
    b.onclick = () => { note.textContent = name + ' yakında eklenecek.'; buzz(); };
    items.append(b);
  }
  $('#accHint').textContent = accAll ? 'Tüm aksesuarlar gösteriliyor.' : 'Seçili karaktere göre: ' + (sx === 'f' ? 'kadın' : 'erkek') + ', ' + years + ' yaş (' + ACC_AGE[g] + ').';
  note.textContent = shown + soon ? (soon ? 'Soluk olanlar yakında eklenecek.' : '') : 'Bu yaş ve cinsiyet için bu türde parça yok.';
  $('#accAll').textContent = accAll ? 'Süzmeyi aç' : 'Hepsini göster';
}
$('#accAll').onclick = () => { accAll = !accAll; if (!accAll) accCheck(); accRender(); buzz(); };
// Yaş ve cinsiyet kodla da değişebilir (yazıdan karakter, rastgele, kayıtlı karakter): imza değişince süz ve çiz
setInterval(() => {
  if (!accView()) return;
  const sig = accYears() + '|' + accSex();
  if (sig !== accSig) { accSig = sig; accCheck(); accRender(); }
}, 400);
$('#tabs').addEventListener('click', () => requestAnimationFrame(accRender));
// Kayıtlı karakterler (saved.js) seçili aksesuarları buradan okur ve yazar
window.mhAcc = {
  get: () => Object.fromEntries(Object.entries(accSel).filter(([, v]) => v)),
  apply: map => {
    for (const [kind] of ACC_TYPES) { const n = (map && map[kind]) || ''; if ((accSel[kind] || '') !== n) accSet(kind, n || null); }
    accRender();
  }
};
accRender();

// ilk açılış: panel orta yükseklikte
setH(midH());
