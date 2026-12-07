// Karakter kaydetme: ekrandaki ayarlar telefonda saklanır, yan menüde listelenir.
// Okuma ve geri yükleme arayüz kontrolleri üzerinden yapılır (main.js değişmez).
const $ = s => document.querySelector(s);
const KEY = 'mh3d.saved';
const RANGES = ['age', 'gender', 'weight', 'muscle', 'height', 'mouth'];
const SELECTS = ['bodySel', 'skinSel', 'hairSel', 'browSel', 'lashSel', 'suitSel', 'pantsSel', 'shoeSel', 'hatSel'];
const ROWS = ['raceRow', 'eyeRow', 'hairRow', 'browRow', 'suitRow', 'pantsRow', 'shoeRow', 'hatRow'];

const load = () => {
  try { const a = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; }
};
const store = list => {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
};
export const toast = t => {
  const e = $('#toast'); e.textContent = t; e.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => e.hidden = true, 3000);
};
const ready = () => !$('#loading');

function capture() {
  const s = { range: {}, select: {}, row: {}, face: {} };
  for (const id of RANGES) s.range[id] = $('#' + id).value;
  for (const id of SELECTS) s.select[id] = $('#' + id).value;
  for (const id of ROWS) { const on = $('#' + id + ' button.on'); if (on) s.row[id] = on.dataset.k; }
  for (const el of document.querySelectorAll('#faceBox input[id^="f_"]')) s.face[el.id] = el.value;
  return s;
}

const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
export const setValue = (id, v, type) => { const el = document.getElementById(id); if (el && v !== undefined) { el.value = v; fire(el, type); } };
export const clickRow = (id, k) => { const b = [...document.querySelectorAll('#' + id + ' button')].find(x => x.dataset.k === k); if (b) b.click(); };
export const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));

async function restore(s) {
  // Önce yaş ve cinsiyet: vücut ve giysi listeleri buna göre dolar
  setValue('age', s.range.age, 'input');
  setValue('gender', s.range.gender, 'input');
  clickRow('raceRow', s.row.raceRow);
  await frames();
  for (const id of ['weight', 'muscle', 'height', 'mouth']) setValue(id, s.range[id], 'input');
  for (const [id, v] of Object.entries(s.face)) setValue(id, v, 'input');
  for (const id of SELECTS) setValue(id, s.select[id], 'change');
  for (const id of ROWS) if (id !== 'raceRow' && s.row[id] !== undefined) clickRow(id, s.row[id]);
  await frames();
  fire($('#age'), 'change');   // kamerayı yeni boya göre ayarla
}

function render() {
  const box = $('#savedList'), list = load();
  box.textContent = '';
  $('#savedEmpty').hidden = list.length > 0;
  for (const item of list) {
    const row = document.createElement('div'); row.className = 'saved';
    const open = document.createElement('button'); open.type = 'button'; open.className = 'savedOpen';
    const name = document.createElement('b'); name.textContent = item.name;
    const info = document.createElement('small'); info.textContent = item.info;
    open.append(name, info);
    open.onclick = async () => {
      if (!ready()) return;
      $('#menuClose').click();
      await restore(item.state);
      toast(item.name + ' yüklendi');
    };
    const del = document.createElement('button'); del.type = 'button'; del.className = 'savedDel';
    del.textContent = '✕'; del.setAttribute('aria-label', item.name + ' sil');
    del.onclick = () => {
      // Yanlışlıkla silmeyi önlemek için ikinci dokunuş istenir
      if (!del.classList.contains('sure')) {
        del.classList.add('sure'); del.textContent = 'Sil?';
        setTimeout(() => { del.classList.remove('sure'); del.textContent = '✕'; }, 2500);
        return;
      }
      if (store(load().filter(x => x.id !== item.id))) render();
    };
    row.append(open, del); box.append(row);
  }
}

$('#saveChar').onclick = () => {
  if (!ready()) return;
  const list = load(), state = capture();
  if (list.length && JSON.stringify(list[0].state) === JSON.stringify(state)) { toast('Bu karakter zaten kayıtlı'); return; }
  const no = list.reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
  const sex = +state.range.gender < 50 ? 'Kadın' : 'Erkek';
  const date = new Date().toLocaleDateString('tr-TR');
  list.unshift({ id: Date.now(), no, name: 'Karakter ' + no, info: `${sex} · ${state.range.age} yaş · ${date}`, state });
  if (!store(list)) { toast('Kaydedilemedi'); return; }
  render();
  toast('Karakter ' + no + ' kaydedildi');
};
render();
