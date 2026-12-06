import { loadData, Body, ageFromYears } from './morph.js';
import { View } from './view.js';

const $ = s => document.querySelector(s);
const err = m => { const e = $('#err'); e.textContent = String(m); e.hidden = false; };
addEventListener('error', e => err(e.message));
addEventListener('unhandledrejection', e => err(e.reason));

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
    $('#toggle').onclick = () => { $('#panel').classList.toggle('closed'); syncInset(); };
    addEventListener('resize', syncInset);
    mark('#raceRow', 'eu');
    $('#loading').remove(); refresh(true); requestAnimationFrame(() => requestAnimationFrame(syncInset));
  } catch (e) { err(e); }
})();
