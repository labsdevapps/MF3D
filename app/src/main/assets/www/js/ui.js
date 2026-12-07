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

// ---- aksesuar sekmesi: tür çipleri, yaş ve cinsiyete göre süzme ----
// Cinsiyet: f kadın, m erkek, u unisex. Yaş grubu: b bebek 0-3, c çocuk 4-12, a yetişkin 13+
const ACC_TYPES = [['face', 'Yüz'], ['ear', 'Kulak'], ['neck', 'Boyun'], ['hand', 'El'], ['other', 'Diğer']];
const ACC = {
  face: [['Güneş gözlüğü', 'u', 'ca'], ['Numaralı gözlük', 'u', 'ca'], ['Maske', 'u', 'ca']],
  ear: [['Küpe', 'f', 'a'], ['Kulaklık', 'u', 'ca']],
  neck: [['Kolye', 'f', 'a'], ['Eşarp', 'u', 'ca'], ['Kravat', 'm', 'a'], ['Papyon', 'm', 'ca'], ['Önlük', 'u', 'b']],
  hand: [['Saat', 'u', 'a'], ['Bilezik', 'f', 'ca'], ['Yüzük', 'u', 'a'], ['Eldiven', 'u', 'ca']],
  other: [['Çanta', 'f', 'a'], ['Sırt çantası', 'u', 'ca'], ['Kemer', 'u', 'a'], ['Emzik', 'u', 'b']]
};
const ACC_SEX = { f: 'kadın', m: 'erkek', u: 'unisex' };
const ACC_AGE = { b: 'bebek', c: 'çocuk', a: 'yetişkin' };
let accType = 'face', accAll = false;
const accYears = () => parseInt($('#yearsOut').textContent, 10) || +$('#age').value;
const accGroup = y => y <= 3 ? 'b' : y <= 12 ? 'c' : 'a';
function accRender() {
  const types = $('#accTypes'), items = $('#accItems'), note = $('#accNote');
  if (!types) return;
  const years = accYears(), g = accGroup(years), sx = +$('#gender').value < 50 ? 'f' : 'm';
  types.textContent = ''; items.textContent = '';
  for (const [k, n] of ACC_TYPES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = n;
    b.classList.toggle('on', k === accType);
    b.onclick = () => { accType = k; accRender(); buzz(); };
    types.append(b);
  }
  const none = document.createElement('button'); none.type = 'button'; none.textContent = 'Yok'; none.className = 'on';
  items.append(none);
  const list = ACC[accType].filter(([, s, a]) => accAll || ((s === 'u' || s === sx) && a.includes(g)));
  for (const [name, s, a] of list) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'soon';
    b.textContent = accAll ? name + ' (' + ACC_SEX[s] + ', ' + [...a].map(x => ACC_AGE[x]).join('/') + ')' : name;
    b.onclick = () => { note.textContent = name + ' yakında eklenecek.'; buzz(); };
    items.append(b);
  }
  $('#accHint').textContent = accAll ? 'Tüm aksesuarlar gösteriliyor.' : 'Seçili karaktere göre: ' + (sx === 'f' ? 'kadın' : 'erkek') + ', ' + years + ' yaş (' + ACC_AGE[g] + ').';
  note.textContent = list.length ? 'Parçalar yakında. Şimdilik hepsi "Yakında".' : 'Bu yaş ve cinsiyet için bu türde parça yok.';
  $('#accAll').textContent = accAll ? 'Süzmeyi aç' : 'Hepsini göster';
}
$('#accAll').onclick = () => { accAll = !accAll; accRender(); buzz(); };
for (const t of ['input', 'change', 'click']) {
  document.addEventListener(t, e => {
    if (e.target.closest && e.target.closest('#age,#gender,#sexRow,#raceRow,#tabs')) requestAnimationFrame(accRender);
  }, true);
}
accRender();
