// Yazıdan karakter: Türkçe tanımı cihaz içinde ayrıştırır (yapay zekâ gerekmez).
// parseWish -> { ov, summary, notes }; applyWish -> rastgele üretilen karakter nesnesine istenenleri işler.
const FOLD = { 'ı': 'i', 'ş': 's', 'ğ': 'g', 'ü': 'u', 'ö': 'o', 'ç': 'c', 'â': 'a', 'î': 'i', 'û': 'u' };
function tokenize(text) {
  let s = String(text || '').replace(/İ/g, 'i').toLocaleLowerCase('tr');
  // English input is normalized to the same internal vocabulary; Turkish input remains unchanged.
  s = s.replace(/\\b(\\d{1,2})[- ]+years?[- ]+old\\b/g, '$1 yasinda')
    .replace(/\\byears?\\s+old\\b/g, 'yasinda')
    .replace(/\\bmiddle[- ]aged\\b/g, 'orta yas')
    .replace(/\\b(?:female|woman|women|lady)\\b/g, 'kadin')
    .replace(/\\b(?:male|man|men|guy)\\b/g, 'erkek')
    .replace(/\\b(?:girl|daughter)\\b/g, 'kiz')
    .replace(/\\b(?:boy|son)\\b/g, 'oglan')
    .replace(/\\b(?:elderly|old)\\b/g, 'yasli')
    .replace(/\\b(?:child|children|kid|kids)\\b/g, 'cocuk')
    .replace(/\\bbaby\\b/g, 'bebek')
    .replace(/\\b(?:teen|teenager)\\b/g, 'ergen')
    .replace(/\\byoung\\b/g, 'genc')
    .replace(/\\badult\\b/g, 'yetiskin')
    .replace(/\\bgrandmother|grandma\\b/g, 'nine')
    .replace(/\\bgrandfather|grandpa\\b/g, 'dede')
    .replace(/\\bmother|mom\\b/g, 'anne')
    .replace(/\\bfather|dad\\b/g, 'baba')
    .replace(/\\baunt\\b/g, 'teyze')
    .replace(/\\buncle\\b/g, 'amca')
    .replace(/\\bsister\\b/g, 'abla')
    .replace(/\\bbrother\\b/g, 'abi')
    .replace(/\\b(?:blue)\\b/g, 'mavi')
    .replace(/\\b(?:green)\\b/g, 'yesil')
    .replace(/\\b(?:brown)\\b/g, 'kahverengi')
    .replace(/\\b(?:hazel)\\b/g, 'ela')
    .replace(/\\b(?:gray|grey)\\b/g, 'gri')
    .replace(/\\bblack\\b/g, 'siyah')
    .replace(/\\bwhite\\b/g, 'beyaz')
    .replace(/\\bred\\b/g, 'kirmizi')
    .replace(/\\bblond(?:e)?\\b/g, 'sarisin')
    .replace(/\\bpink\\b/g, 'pembe')
    .replace(/\\borange\\b/g, 'turuncu')
    .replace(/\\bpurple\\b/g, 'mor')
    .replace(/\\beyes?\\b/g, 'goz')
    .replace(/\\bhair\\b/g, 'sac')
    .replace(/\\beyebrows?\\b/g, 'kasbrow')
    .replace(/\\bnose\\b/g, 'burun')
    .replace(/\\blips?\\b/g, 'dudak')
    .replace(/\\bmouth\\b/g, 'agiz')
    .replace(/\\bchin\\b/g, 'cene')
    .replace(/\\bcheeks?\\b/g, 'yanak')
    .replace(/\\bears?\\b/g, 'kulak')
    .replace(/\\bforehead\\b/g, 'alin')
    .replace(/\\b(?:overweight|fat|obese|chubby)\\b/g, 'kilolu')
    .replace(/\\b(?:thin|slim|skinny)\\b/g, 'zayif')
    .replace(/\\b(?:muscular|muscle)\\b/g, 'kasli')
    .replace(/\\b(?:athletic|fit)\\b/g, 'atletik')
    .replace(/\\btall\\b/g, 'uzun boy')
    .replace(/\\bshort\\b/g, 'kisa')
    .replace(/\\bcurly\\b/g, 'kivircik')
    .replace(/\\blong\\b/g, 'uzun')
    .replace(/\\bbig|large\\b/g, 'buyuk')
    .replace(/\\bsmall\\b/g, 'kucuk')
    .replace(/\\bwide\\b/g, 'genis')
    .replace(/\\bnarrow\\b/g, 'dar')
    .replace(/\\bsuit\\b/g, 'takim')
    .replace(/\\bclothes|clothing\\b/g, 'kiyafet')
    .replace(/\\bdress\\b/g, 'elbise')
    .replace(/\\bshirt|t-shirt\\b/g, 'tisort')
    .replace(/\\bshoes?\\b/g, 'ayakkabi')
    .replace(/\\bhat\\b/g, 'sapka')
    .replace(/\\bwearing\\b/g, 'giysin')
    .replace(/\\bwith\\b/g, 'ile');
  s = s.replace(/kaş/g, 'kasbrow').replace(/[ıüşğöçâîû]/g, c => FOLD[c]);   // kaş (kaş) ile kaslı karışmasın
  return s.split(/[^a-z0-9]+/).filter(Boolean);
}
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const STRONG = ['cok', 'asiri', 'fazla', 'epey', 'oldukca', 'kocaman'];
const MILD = ['biraz', 'hafif', 'az', 'hafifce', 'azicik'];
const mod = (T, i) => STRONG.includes(T[i - 1]) ? 1 : MILD.includes(T[i - 1]) ? -1 : 0;
const am = (a, s) => a === s || (s.length > 3 && a.startsWith(s));

const NUM1 = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const NUM10 = { on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90 };
const COLORS = { siyah: 'black', kara: 'black', beyaz: 'white', ak: 'white', gri: 'gray', gumus: 'gray', kirmizi: 'red', kizil: 'red', bakir: 'red',
  pembe: 'pink', mavi: 'blue', lacivert: 'navy', yesil: 'green', sari: 'yellow', sarisin: 'yellow', altin: 'yellow', platin: 'yellow',
  kahve: 'brown', kahverengi: 'brown', kumral: 'brown', kestane: 'brown', ela: 'hazel', kehribar: 'amber', turuncu: 'orange', mor: 'purple', bal: 'amber' };
const EYEMAP = { blue: 'blue', navy: 'blue', green: 'green', brown: 'brown', hazel: 'hazel', gray: 'gray', black: 'black', amber: 'amber' };
const HAIRMAP = { black: 'black', brown: 'brown', red: 'red', yellow: 'blond', white: 'gray', gray: 'gray' };
const CLOTHMAP = { black: 'black', gray: 'gray', white: 'white', red: 'red', pink: 'pink', blue: 'blue', navy: 'blue', green: 'green', yellow: 'yellow', orange: 'yellow', brown: 'brown', purple: 'pink' };
const SLOT = { eye: 'eye', hair: 'hair_color', brow: 'brow_color', suit: 'suit_color', shoes: 'shoes_color', hat: 'hat_color' };

// yüz özellikleri: n = isim kökleri, pos/neg = sıfatlar (kısa kökler tam eşleşir)
const FEATURES = [
  { n: ['goz'], k: 'eyesize', pos: ['buyuk', 'iri', 'kocaman', 'badem'], neg: ['kucuk', 'ufak', 'minik'] },
  { n: ['goz'], k: 'eyetilt', pos: ['cekik'], neg: ['sarkik'] },
  { n: ['goz'], k: 'eyedist', pos: ['ayrik', 'uzak'], neg: ['yakin', 'bitisik'] },
  { n: ['burun', 'burn'], k: 'nosesize', pos: ['buyuk', 'iri', 'kocaman', 'uzun'], neg: ['kucuk', 'ufak', 'minik'] },
  { n: ['burun', 'burn'], k: 'nosewidth', pos: ['genis', 'basik', 'yassi'], neg: ['dar', 'ince'] },
  { n: ['dudak', 'dudag'], k: 'lips', pos: ['kalin', 'dolgun', 'etli', 'buyuk'], neg: ['ince', 'kucuk'] },
  { n: ['agiz', 'agz'], k: 'mouthw', pos: ['genis', 'buyuk'], neg: ['kucuk', 'dar', 'ufak'] },
  { n: ['cene'], k: 'chinw', pos: ['genis', 'kare', 'guclu'], neg: ['ince', 'sivri', 'dar', 'keskin'] },
  { n: ['cene'], k: 'chinfwd', pos: ['cikik'], neg: ['geri', 'kacik'] },
  { n: ['yuz'], k: 'cheek', pos: ['yuvarlak', 'tombul', 'dolgun', 'balik'], neg: ['cokuk', 'zayif', 'ince', 'kemikli'] },
  { n: ['yanak', 'yanag'], k: 'cheek', pos: ['dolgun', 'tombul', 'balik'], neg: ['cokuk', 'zayif', 'ince'] },
  { n: ['alin', 'alni'], k: 'forehead', pos: ['genis', 'yuksek', 'buyuk'], neg: ['dar', 'kisa', 'kucuk'] },
  { n: ['kulak'], k: 'ear', pos: ['buyuk', 'kepce', 'iri'], neg: ['kucuk', 'ufak', 'yapik'] },
  { n: ['yuz', 'kafa'], k: 'headw', pos: ['genis', 'buyuk'], neg: ['dar', 'ince', 'kucuk'] },
];
const FACEN = /^(dudak|dudag|yanak|yanag|yuz|goz|kasbrow|burun|burn|cene|bel|sac|ses|parmak|agiz|kulak|alin|kafa)/;
const EYE_TR = { blue: 'mavi', green: 'yeşil', brown: 'kahverengi', hazel: 'ela', gray: 'gri', black: 'siyah', amber: 'kehribar' };
const HAIR_TR = { black: 'siyah', darkbrown: 'koyu kahve', brown: 'kahve', red: 'kızıl', blond: 'sarı', gray: 'gri' };
const STYLE_TR = { none: 'saçsız', braid: 'örgü saç', ponytail: 'at kuyruğu', bob: 'bob saç', long: 'uzun saç', afro: 'kıvırcık saç', short: 'kısa saç' };
const RACE_TR = { eu: 'Avrupalı', as: 'Asyalı', af: 'Afrikalı', mix: 'esmer/karışık' };

export function parseWish(text) {
  const T = tokenize(text), used = new Set(), claimed = new Set(), summary = [];
  const ov = { face: {}, pref: {} };
  const has = (...st) => T.some((t, i) => !used.has(i) && st.some(s => t.startsWith(s)));
  const seq = (a, b) => T.some((t, i) => t.startsWith(a) && T[i + 1] !== undefined && T[i + 1].startsWith(b));
  const nounKind = t => {
    if (!t) return null;
    if (t.startsWith('goz') && !t.startsWith('gozluk')) return 'eye';
    if (t.startsWith('sac') && !t.startsWith('sacma')) return 'hair';
    if (t.startsWith('kasbrow')) return 'brow';
    if (/^(takim|smokin|kostum|elbise|tisort|gomlek|ceket|kimono|tunik|kiyafet|tulum|esofman|kazak|palto)/.test(t)) return 'suit';
    if (/^(ayakkabi|cizme|sneaker|terlik)/.test(t) || /^bot(lar|u|lari)?$/.test(t)) return 'shoes';
    if (/^(sapka|fotr|kasket)/.test(t)) return 'hat';
    return null;
  };

  // olumsuzluk: "kaslı değil", "mavi gözlü olmasın" -> önceki iki kelime ters/yok sayılır
  const NEG = new Set(); let negWgt, negMus;
  T.forEach((t, i) => {
    if (!/^(degil|degildi|olmasin|olmayan|olmayacak|istemiyorum|istemem)$/.test(t)) return;
    let k = i - 1, c = 0;
    while (k >= 0 && c < 2) {
      if (!/^(da|de|ki|bir|hic|asla|pek|cok|fazla)$/.test(T[k])) { NEG.add(k); c++; }
      k--;
    }
  });
  T.forEach((t, i) => {
    if (!NEG.has(i)) return;
    if (/^(kasli|atletik|sporcu|adaleli)/.test(t)) negMus = 25;
    else if (/^(kilolu|sisman|obez|tombul|toplu|dolgun|tosun)/.test(t)) negWgt = 42;
    else if (/^(zayif|ince|ciliz|siska|narin)/.test(t)) negWgt = 62;
  });
  NEG.forEach(i => { used.add(i); claimed.add(i); });

  // 1) yüz özellikleri
  for (const F of FEATURES) {
    T.forEach((t, j) => {
      if (t.startsWith('gozluk') || !F.n.some(n => t.startsWith(n))) return;
      if (ov.face[F.k] !== undefined) return;
      const cand = /(li|lu)$/.test(t) ? [j - 1, j - 2] : [j - 1, j + 1, j + 2];
      for (const k of cand) {
        const a = T[k];
        if (a === undefined || used.has(k)) continue;
        const pos = F.pos.some(s => am(a, s)), neg = !pos && F.neg.some(s => am(a, s));
        if (!pos && !neg) continue;
        const m = mod(T, k), v = a.startsWith('kocaman') ? 85 : m > 0 ? 80 : m < 0 ? 25 : 50;
        ov.face[F.k] = pos ? v : -v; used.add(k); break;
      }
    });
  }

  // 2) cinsiyet
  const FEM = ['kadin', 'bayan', 'hanim', 'abla', 'teyze', 'nine', 'babaanne', 'anneanne', 'buyukanne', 'anne', 'hatun', 'kiz'];
  const MALE_STEM = ['erkek', 'adam', 'oglan', 'delikanli', 'amca', 'dede', 'baba', 'beyefendi'];
  const MALE_EXACT = ['bey', 'bay', 'abi', 'abim', 'abisi', 'dayi', 'dayim'];
  let gender = null;
  T.forEach(t => {
    if (gender !== null) return;
    if (FEM.some(p => t.startsWith(p)) && !/^kiz(il|gin|ar)/.test(t)) gender = 0;
    else if (MALE_STEM.some(p => t.startsWith(p)) || MALE_EXACT.includes(t)) gender = 100;
  });

  // 3) yaş
  let age, ageSay = false;
  T.forEach((t, i) => {
    if (age !== undefined || !/^yas(i|inda|indaki|indayim|lar|larda|larinda)?$/.test(t)) return;
    const p = T[i - 1] || '', p2 = T[i - 2] || '', n = T[i + 1] || '';
    if (/^\d{1,3}$/.test(p)) age = +p;
    else if (own(NUM1, p)) age = NUM1[p] + (own(NUM10, p2) ? NUM10[p2] : 0);
    else if (own(NUM10, p)) age = NUM10[p];
    else if (/^(li|lu)$/.test(p) && /^\d{2}$/.test(p2)) age = +p2 + 4;
    else if (/^\d{1,3}$/.test(n)) age = +n;
    if (age !== undefined) { age = clamp(age, 1, 90); ageSay = true; used.add(i); }
  });
  if (age === undefined) {
    if (seq('orta', 'yas')) { age = 50; ageSay = true; }
    else if (has('yasli', 'ihtiyar', 'dede', 'nine', 'babaanne', 'anneanne', 'buyukanne', 'buyukbaba')) { age = 72; ageSay = true; }
    else if (has('bebek')) { age = 2; ageSay = true; }
    else if (has('cocuk', 'ufaklik')) { age = 8; ageSay = true; }
    else if (has('ergen')) { age = 15; ageSay = true; }
    else if (has('delikanli')) { age = 21; ageSay = true; }
    else if (has('genc')) { age = 24; ageSay = true; }
    else if (has('olgun')) { age = 45; ageSay = true; }
    else if (has('teyze')) age = 45;
    else if (has('amca')) age = 48;
    else if (has('anne')) age = 38;
    else if (has('baba')) age = 42;
    else if (has('abla')) age = 28;
    else if (T.includes('abi')) age = 28;
    else if (T.includes('kiz') || has('oglan')) age = rnd(14, 24);
  }

  // 4) kilo, kas, boy
  let wgt = negWgt, mus = negMus, hgt;
  T.forEach((t, i) => {
    if (used.has(i) || wgt !== undefined) return;
    const n = T[i + 1] || '', m = mod(T, i);
    if ((T[i - 1] === 'normal' || T[i - 1] === 'orta') && /^(kilo|yapi)/.test(t)) { wgt = 50; used.add(i); return; }
    if (/^(kilolu|sisman|obez|tombul|toplu|dolgun|tosun)/.test(t) && !FACEN.test(n)) { wgt = t.startsWith('obez') ? 95 : m > 0 ? 97 : m < 0 ? 72 : 86; used.add(i); return; }
    if (/^(zayif|ince|ciliz|siska|narin|kemikli|incecik)/.test(t) && !FACEN.test(n)) { wgt = t.startsWith('siska') ? 6 : m > 0 ? 6 : m < 0 ? 32 : 18; used.add(i); }
  });
  if (wgt === undefined && seq('iri', 'yapi')) { wgt = 72; mus = 66; }
  T.forEach((t, i) => {
    if (used.has(i) || mus !== undefined) return;
    const m = mod(T, i);
    if (/^kasli/.test(t)) { mus = m > 0 ? 92 : m < 0 ? 62 : 78; used.add(i); }
    else if (/^(atletik|sporcu)/.test(t)) { mus = 68; used.add(i); }
    else if (/^(adaleli|gelistirmeci)/.test(t)) { mus = 92; used.add(i); }
    else if (t === 'fit') { mus = 66; used.add(i); }
  });
  T.forEach((t, i) => {
    if (used.has(i) || hgt !== undefined) return;
    const n = T[i + 1] || '', m = mod(T, i);
    if (t === 'uzun' && n.startsWith('boy')) { hgt = m > 0 ? 109 : m < 0 ? 103 : 106; used.add(i); }
    else if (t === 'kisa' && n.startsWith('boy')) { hgt = m > 0 ? 91 : m < 0 ? 97 : 95; used.add(i); }
    else if (t === 'orta' && n.startsWith('boy')) { hgt = 100; used.add(i); }
    else if (t.startsWith('boy') && (n === 'uzun' || n === 'kisa')) { hgt = n === 'uzun' ? 106 : 95; used.add(i + 1); }
    else if (t.startsWith('bodur') || t.startsWith('cuce')) { hgt = 92; used.add(i); }
  });

  // 5) görünüm tipi
  let race;
  T.forEach((t, i) => {
    if (race !== undefined) return;
    const n = T[i + 1] || '';
    if (/^avrupa/.test(t) || ((t === 'beyaz' || t === 'acik') && n.startsWith('ten'))) race = 'eu';
    else if (/^(asyali|cinli|japon|koreli|uzakdogu)/.test(t)) race = 'as';
    else if (/^(afrikali|siyahi)/.test(t) || ((t === 'siyah' || t === 'koyu') && n.startsWith('ten'))) race = 'af';
    else if (/^(bugday|karisik|melez|latin|akdeniz)/.test(t) || (t === 'esmer' && !n.startsWith('sac'))) race = 'mix';
    if (race !== undefined) used.add(i);
  });

  // 6) renkler: göz, saç, kaş, giysi
  const col = t => (t && own(COLORS, t) ? COLORS[t] : null);
  const put = (kind, c, i) => {
    const dark = T[i - 1] === 'koyu';
    let v;
    if (kind === 'eye') v = EYEMAP[c];
    else if (kind === 'hair') v = c === 'brown' && dark ? 'darkbrown' : HAIRMAP[c];
    else if (kind === 'brow') v = c === 'red' ? 'brown' : c === 'brown' && dark ? 'darkbrown' : HAIRMAP[c];
    else v = CLOTHMAP[c];
    if (v && ov[SLOT[kind]] === undefined) { ov[SLOT[kind]] = v; claimed.add(i); }
  };
  T.forEach((t, i) => {
    if (claimed.has(i)) return;
    if (t === 'esmer' && nounKind(T[i + 1]) === 'hair') { if (ov.hair_color === undefined) ov.hair_color = 'darkbrown'; claimed.add(i); return; }
    const c = col(t); if (!c) return;
    let j = i + 1; if (['rengi', 'renk', 'renkli'].includes(T[j])) j++;
    const kind = nounKind(T[j]); if (kind) put(kind, c, i);
  });
  T.forEach((t, i) => {
    const kind = nounKind(t); if (!kind || ov[SLOT[kind]] !== undefined) return;
    let j = i + 1; while (['cok', 'biraz', 'bir', 'renk', 'rengi', 'renkli', 'koyu', 'acik', 'hafif'].includes(T[j])) j++;
    const c = col(T[j]); if (c && !claimed.has(j)) put(kind, c, j);
  });
  T.forEach((t, i) => {
    if (claimed.has(i)) return;
    if (ov.hair_color === undefined && (t === 'sarisin' || t === 'kumral' || t === 'kizil')) { ov.hair_color = t === 'sarisin' ? 'blond' : t === 'kumral' ? 'brown' : 'red'; claimed.add(i); }
    else if (ov.eye === undefined && (t === 'ela' || t === 'kehribar')) { ov.eye = t === 'ela' ? 'hazel' : 'amber'; claimed.add(i); }
  });
  if (ov.hair_color !== undefined && ov.brow_color === undefined) ov.brow_color = ov.hair_color === 'red' ? 'brown' : ov.hair_color;

  // 7) saç modeli
  const styles = new Set();
  T.forEach((t, i) => {
    if (NEG.has(i)) return;
    if (t.startsWith('sacsiz') || t === 'kel' || t.startsWith('kellik')) styles.add('none');
    if (t.startsWith('afro')) styles.add('afro');
    if (t === 'bob') styles.add('bob');
    if (t === 'orgulu') styles.add('braid');
    if (t.startsWith('kuyruk') || t.startsWith('topuz')) styles.add('ponytail');
    if (!(t.startsWith('sac') && !t.startsWith('sacma'))) return;
    for (let k = i - 2; k <= i + 2; k++) {
      if (k === i || k < 0 || k >= T.length || used.has(k)) continue;
      const a = T[k], nx = T[k + 1] || '';
      if (a === 'uzun' && !nx.startsWith('boy')) styles.add('long');
      else if (a === 'kisa' && !nx.startsWith('boy')) styles.add('short');
      else if (/^(kivircik|kabarik)/.test(a)) styles.add('curly');
      else if (a.startsWith('omuz')) styles.add('bob');
      else if (a.startsWith('orgu')) styles.add('braid');
    }
  });
  for (const s of ['none', 'braid', 'ponytail', 'bob', 'long', 'curly', 'afro', 'short']) {
    if (styles.has(s)) { ov.hairStyle = s === 'curly' ? 'afro' : s; break; }
  }

  // 8) giysi tercihi
  if (has('isci', 'tulum') || seq('is', 'kiyafet')) ov.pref.suit = 'work';
  else if (has('esofman') || seq('spor', 'kiyafet') || seq('spor', 'takim')) ov.pref.suit = 'sport';
  else if (has('kimono')) ov.pref.suit = 'kimono';
  else if (has('tunik')) ov.pref.suit = 'tunic';
  else if (has('bikini')) ov.pref.suit = 'bikini';
  else if (has('tankini')) ov.pref.suit = 'tankini';
  else if (has('hasema', 'burkini')) ov.pref.suit = 'rash';
  else if (seq('deniz', 'sortu')) ov.pref.suit = 'board';
  else if (seq('yuzme', 'tisort')) ov.pref.suit = 'swimshirt';
  else if (has('mayo')) ov.pref.suit = 'swim';
  else if (seq('plaj', 'elbise')) ov.pref.suit = 'beach';
  else if (seq('gece', 'elbise') || has('balo')) ov.pref.suit = 'evening';
  else if (seq('takim', 'elbise') || has('smokin', 'kostum', 'ceket', 'resmi', 'takim') || T.includes('sik')) ov.pref.suit = 'elegant';
  else if (has('elbise')) ov.pref.suit = 'dress';
  else if (has('gunluk', 'rahat', 'tisort', 'gomlek', 'kazak', 'casual')) ov.pref.suit = 'casual';
  if (has('sapka', 'fotr', 'kasket')) ov.pref.hat = true;

  // sonuçlar
  if (gender !== null) ov.gender = gender;
  if (age !== undefined) ov.age = age;
  if (wgt !== undefined) ov.weight = wgt;
  if (mus !== undefined) { ov.muscle = mus; if (mus >= 88) ov.body = 'muscle'; }
  if (wgt !== undefined && wgt <= 35 && ov.body === undefined) ov.body = 'standard';
  if (hgt !== undefined) ov.height = hgt;
  if (race !== undefined) ov.race = race;

  if (gender !== null) summary.push(gender === 0 ? 'kadın' : 'erkek');
  if (ageSay) summary.push(age + ' yaş');
  if (wgt !== undefined) summary.push(wgt >= 60 ? 'kilolu' : wgt <= 35 ? 'zayıf' : 'normal kilolu');
  if (mus !== undefined) summary.push(mus < 40 ? 'kaslı değil' : 'kaslı');
  if (hgt !== undefined) summary.push(hgt > 100 ? 'uzun boylu' : hgt < 100 ? 'kısa boylu' : 'orta boylu');
  if (race !== undefined) summary.push(RACE_TR[race]);
  if (ov.eye) summary.push(EYE_TR[ov.eye] + ' gözlü');
  if (ov.hair_color) summary.push(HAIR_TR[ov.hair_color] + ' saç rengi');
  if (ov.hairStyle) summary.push(STYLE_TR[ov.hairStyle]);
  if (Object.keys(ov.face).length) summary.push('yüz özellikleri');
  if (ov.pref.suit || ov.suit_color || ov.shoes_color || ov.hat_color || ov.pref.hat) summary.push('giysi');

  const NOTE = [['gozluk', 'gözlük'], ['sakal', 'sakal'], ['biyik', 'bıyık'], ['dovme', 'dövme'], ['makyaj', 'makyaj'], ['kupe', 'küpe']];
  const miss = NOTE.filter(([k]) => T.some(t => t.startsWith(k))).map(([, n]) => n);
  return { ov, summary, notes: miss.length ? miss.join(', ') + ' uygulamada yok.' : '' };
}

export function applyWish(o, ov, data) {
  if (!ov) return o;
  const { face, pref, hairStyle, ...rest } = ov;
  Object.assign(o, rest);
  if (face && Object.keys(face).length) o.face = Object.assign({}, o.face, face);
  const fem = Number(o.gender) < 50;
  const okG = g => !g || g === 'unisex' || (fem ? g === 'female' : g === 'male');
  const CV = data.clothes.variants;
  const adultOk = o.age === undefined || Number(o.age) >= 18;     // +18 giysiler yalnızca yetişkin karakterde
  const pickBy = (kind, re, wantAdult) => {
    const l = CV.filter(v => v.kind === kind && okG(v.gender) && (!re || re.test(v.name)) && (!v.adult || (wantAdult && adultOk)));
    return l.length ? l[Math.floor(Math.random() * l.length)].name : null;
  };
  if (pref && pref.suit) {
    const RE = { elegant: /elegant/, casual: /casual|t-shirt/, work: /work/, sport: /sport/, dress: /dress|flapper/, kimono: /kimono/, tunic: /tunic/, bikini: /bikini/, swim: /swimsuit|trunks/, tankini: /tankini/, rash: /burkini|rashsuit/, board: /boardshorts/, swimshirt: /swim_shirt|swim_set/, beach: /beach_dress/, evening: /evening_dress/ };
    const FB = { sport: ['casual'], work: ['casual'], dress: ['elegant', 'casual'], kimono: ['elegant', 'casual'], tunic: ['casual', 'elegant'], bikini: ['swim'], swim: [], tankini: ['swim'], rash: ['swim'], board: ['swim'], swimshirt: ['swim'], beach: ['dress'], evening: ['dress', 'elegant'] };
    const NM = { sport: 'spor kıyafet', work: 'iş kıyafeti', dress: 'elbise', kimono: 'kimono', tunic: 'tunik', elegant: 'şık takım', casual: 'günlük takım', bikini: 'bikini', swim: 'mayo', tankini: 'tankini', rash: 'haşema', board: 'deniz şortu', swimshirt: 'yüzme tişörtü', beach: 'plaj elbisesi', evening: 'gece elbisesi' };
    const order = [pref.suit].concat(FB[pref.suit] || [], ['elegant', 'casual']);
    for (let i = 0; i < order.length; i++) {
      const n = pickBy('suit', RE[order[i]], ['bikini', 'swim', 'tankini', 'rash', 'board', 'swimshirt', 'beach', 'evening'].includes(order[i]));
      if (n) { o.suit = n; if (i > 0) ov.missing = (ov.missing || []).concat(NM[pref.suit]); break; }
    }
  }
  if (pref && pref.hat) { const n = pickBy('hat'); if (n) o.hat = n; else ov.missing = (ov.missing || []).concat('şapka'); }
  if (hairStyle) {
    const names = data.hair.variants.filter(v => v.kind === 'hair').map(v => v.name);
    const MAP = { none: ['none'], long: ['long01'], short: ['short01', 'short03', 'short04'], bob: ['bob01', 'bob02'], afro: ['afro01'], braid: ['braid01'], ponytail: ['ponytail01'] };
    const c = (MAP[hairStyle] || []).filter(n => n === 'none' || names.includes(n));
    if (c.length) { o.hair = c[Math.floor(Math.random() * c.length)]; o.hairLocked = true; }
  }
  return o;
}
