// Hazır karakterler (meslekler). Her dokunuşta rolün sınırları içinde farklı bir kişi üretilir.
//
// KIYAFET EKLEMEK İÇİN: yeni giysi uygulamaya eklenince ilgili meslekte
//   kadin / erkek alanına giysinin adını yaz, color'ı '' yap (orijinal renk)
//   ve hazir listesine 'kadin' / 'erkek' ekle ("Geçici kıyafet" yazısı kalkar).
import { setValue, clickRow, frames, toast } from './saved.js';

const $ = s => document.querySelector(s);
const WHITE = '#f2f2f2', BLACK = '#2a2a2e', GRAY = '#8d8f94', BLUE = '#2f6fb5', RED = '#c0392b', GREEN = '#3f8f4f', BROWN = '#7a5230';
const F1 = 'female_casualsuit01', F2 = 'female_casualsuit02', FE = 'female_elegantsuit01';
const EMT = { kadin: 'elvs_emt_uniform_jacket_female', erkek: 'elvs_emt_uniform_jacket_male' }, EMTP = { kadin: 'elvs_emt_uniform_pants_female', erkek: 'elvs_emt_uniform_pants_male' };
const FIRE = { kadin: 'elvs_racing_fire_suit_female1', erkek: 'elvs_racing_fire_suit_male1' };
const NUR = 'uniform_nurse', TCH = 'uniform_teacher', MEC = 'uniform_mechanic', CON = 'uniform_construction';
const DOC = 'uniform_doctor', POL = 'uniform_police', CHF = 'uniform_chef', NOPANTS = { kadin: '', erkek: '' };
const WAI = 'uniform_waiter', FAR = 'uniform_farmer', TRK = 'uniform_tracksuit';
const COV = 'elvs_male_coveralls_1', TENNIS = 'punkduck_tennis_dress';
const M1 = 'male_casualsuit01', M2 = 'male_casualsuit02', ME = 'male_elegantsuit01', MW = 'male_worksuit01';

const ROLES = [
  { name: 'Doktor',     icon: '🩺', age: [30, 55], kadin: DOC, erkek: DOC, pants: NOPANTS, accessories: { acc_neck: 'acc_stethoscope', acc_held: 'acc_medbag' }, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'Hemşire',    icon: '💉', age: [23, 45], kadin: NUR, erkek: NUR, pants: NOPANTS, accessories: { acc_neck: 'acc_stethoscope' }, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'Öğretmen',   icon: '📚', age: [26, 58], kadin: TCH, erkek: TCH, pants: NOPANTS, accessories: { acc_held: 'acc_book' }, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'Aşçı',       icon: '🍳', age: [24, 55], hat: 'uniform_hat_chef', kadin: CHF, erkek: CHF, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'Polis',      icon: '👮', age: [23, 45], hat: 'uniform_hat_police', kadin: POL, erkek: POL, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'], muscle: 62 },
  { name: 'İtfaiyeci',  icon: '🚒', age: [23, 45], kadin: FIRE.kadin, erkek: FIRE.erkek, pants: { kadin: '', erkek: '' }, color: '', hazir: ['kadin', 'erkek'], muscle: 70 },
  { name: 'Çiftçi',     icon: '🌾', age: [28, 65], kadin: FAR, erkek: FAR, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'Tamirci',    icon: '🔧', age: [22, 58], kadin: MEC, erkek: COV, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'İş insanı',  icon: '💼', age: [28, 60], kadin: FE, erkek: ME, color: '',    hazir: ['kadin', 'erkek'] },
  { name: 'Sporcu',     icon: '🏃', age: [19, 34], kadin: TENNIS, erkek: TRK, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'], muscle: 78 },
  { name: 'Garson',     icon: '🍽️', age: [20, 40], kadin: WAI, erkek: WAI, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'] },
  { name: 'İnşaat işçisi', icon: '👷', age: [22, 55], hat: 'uniform_hat_hard', kadin: CON, erkek: CON, pants: NOPANTS, color: '', hazir: ['kadin', 'erkek'], muscle: 68 }
];

// Küçük resim dosyaları: roles/<meslek>_<kadin|erkek>.jpg (örnek görünüm; her üretimde kişi değişir)
const slug = s => s.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).replace(/[^a-z]+/g, '_');
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
let busy = false;

async function create(role, sex) {
  if (busy || $('#loading')) return;
  busy = true;
  $('#menuClose').click();
  try {
    const age = rnd(role.age[0], role.age[1]);
    // Yüz, saç, görünüm tipi: mevcut rastgele üretici (cinsiyet ve yaş sabit)
    window.__wish = { ov: { gender: sex === 'kadin' ? 0 : 100, age } };
    try { await $('#randomChar').onclick(); } finally { window.__wish = null; }
    await frames();
    if (role.muscle) { setValue('muscle', rnd(role.muscle - 6, role.muscle + 6), 'input'); setValue('weight', rnd(40, 55), 'input'); }
    setValue('bodySel', '', 'change');
    setValue('suitSel', role[sex], 'change');
    const pn = role.pants && role.pants[sex];
    if (pn !== undefined) { setValue('pantsSel', pn, 'change'); clickRow('pantsRow', ''); }
    setValue('hatSel', role.hat || '', 'change'); if (role.hat) clickRow('hatRow', '');
    clickRow('suitRow', role.colorBy && role.colorBy[sex] !== undefined ? role.colorBy[sex] : role.color);
    // Mesleğe özgü gerçek aksesuarları da karaktere uygula; kullanıcı Aksesuar sekmesinden değiştirebilir.
    if (window.mhAcc) window.mhAcc.apply(role.accessories || {});
    // Genç karakterde gri saç olmasın
    if (age < 50 && $('#hairRow button.on')?.dataset.k === '#9a9893') {
      clickRow('hairRow', '#3b2a20'); clickRow('browRow', '#3b2a20');
    }
    toast(role.name + ' hazır');
  } finally { busy = false; }
}

for (const role of ROLES) {
  const row = document.createElement('div'); row.className = 'role';
  const title = document.createElement('div'); title.className = 'roleName';
  const name = document.createElement('b'); name.textContent = role.icon + ' ' + role.name;
  title.append(name);
  if (role.hazir.length < 2) {
    const note = document.createElement('small');
    note.textContent = !role.hazir.length ? 'Geçici kıyafet' : (role.hazir[0] === 'erkek' ? 'Kadın: geçici kıyafet' : 'Erkek: geçici kıyafet');
    title.append(note);
  }
  row.append(title);
  for (const [sex, sign, label] of [['kadin', '♀', 'Kadın'], ['erkek', '♂', 'Erkek']]) {
    const b = document.createElement('button'); b.type = 'button';
    const img = document.createElement('img'); img.src = `roles/${slug(role.name)}_${sex}.jpg`; img.alt = '';
    const tag = document.createElement('span'); tag.textContent = sign;
    b.append(img, tag);
    b.setAttribute('aria-label', role.name + ' ' + label); b.title = label;
    b.onclick = () => create(role, sex);
    row.append(b);
  }
  $('#roleList').append(row);
}

const tabs = document.querySelectorAll('#menuTabs button');
tabs.forEach(t => t.onclick = () => {
  tabs.forEach(x => x.classList.toggle('on', x === t));
  document.querySelectorAll('#menuBody .mpane').forEach(p => p.hidden = p.dataset.m !== t.dataset.m);
  $('#menuBody').scrollTop = 0;
});
