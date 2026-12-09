(function () {
  const css = `
  .lm{position:relative;margin:4px 0}
  .lm-btn,.lm-opt{width:100%;display:flex;align-items:center;justify-content:space-between;
    font:inherit;font-size:16px;color:#e6e9ee;background:#262c35;border:1px solid #3a424d;
    padding:12px 14px;cursor:pointer;text-align:left;-webkit-tap-highlight-color:transparent}
  .lm-btn{border-radius:10px}
  .lm-btn:active{background:#2d3440}
  .lm-chev{width:8px;height:8px;border-right:2px solid #9aa4b2;border-bottom:2px solid #9aa4b2;
    transform:rotate(45deg);margin:-4px 2px 0 10px;transition:transform .18s}
  .lm.open .lm-chev{transform:rotate(225deg);margin-top:4px}
  .lm.open .lm-btn{border-color:#4c6fff}
  .lm-list{margin-top:6px;border:1px solid #3a424d;border-radius:10px;overflow:hidden;background:#1b2028}
  .lm-opt{border:0;border-radius:0;background:transparent;border-bottom:1px solid #2a313b}
  .lm-opt:last-child{border-bottom:0}
  .lm-opt:active{background:#262c35}
  .lm-opt.on{color:#fff;background:rgba(76,111,255,.18)}
  .lm-check{opacity:0;color:#7da0ff;font-weight:700}
  .lm-opt.on .lm-check{opacity:1}`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);

  function enhance(sel) {
    if (sel.dataset.enh) return;
    sel.dataset.enh = '1';
    sel.style.display = 'none';
    const wrap = document.createElement('div'); wrap.className = 'lm';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'lm-btn';
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const txt = document.createElement('span');
    const chev = document.createElement('span'); chev.className = 'lm-chev';
    btn.append(txt, chev);
    const list = document.createElement('div'); list.className = 'lm-list'; list.setAttribute('role', 'listbox'); list.hidden = true;

    function render() {
      txt.textContent = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
      list.querySelectorAll('.lm-opt').forEach(o => {
        const on = o.dataset.v === sel.value;
        o.classList.toggle('on', on); o.setAttribute('aria-selected', on);
      });
    }
    function setOpen(v) { wrap.classList.toggle('open', v); list.hidden = !v; btn.setAttribute('aria-expanded', v); }

    Array.from(sel.options).forEach(op => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lm-opt';
      b.dataset.v = op.value; b.setAttribute('role', 'option');
      const t = document.createElement('span'); t.textContent = op.text;
      const c = document.createElement('span'); c.className = 'lm-check'; c.textContent = '✓';
      b.append(t, c);
      b.addEventListener('click', () => {
        setOpen(false);
        if (sel.value !== op.value) { sel.value = op.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        render();
      });
      list.append(b);
    });
    btn.addEventListener('click', () => setOpen(list.hidden));
    document.addEventListener('click', e => { if (!wrap.contains(e.target)) setOpen(false); });
    wrap.append(btn, list);
    sel.parentNode.insertBefore(wrap, sel.nextSibling);
    render();
  }
  function scan() { const s = document.getElementById('languageSelect'); if (s) enhance(s); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', scan);
  scan();
})();
