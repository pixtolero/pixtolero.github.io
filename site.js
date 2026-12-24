(() => {
  const LANGS = ['en', 'fr', 'de', 'es', 'it', 'ru'];
  const store = { get: () => { try { return localStorage.getItem('lang'); } catch { return null; } },
    set: (v) => { try { localStorage.setItem('lang', v); } catch {} } };

  // Translation: every English text node found in the dictionary is swapped.
  const nodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode, key = n.nodeValue.trim().replace(/\s+/g, ' ');
    if (key && !n.parentElement.closest('script, select, time, .ver')) nodes.push([n, n.nodeValue, key]);
  }
  const times = [...document.querySelectorAll('time')].map((t) => [t, new Date(t.textContent + ' 12:00 UTC')]);
  const title = document.title;
  function apply(lang) {
    const i = LANGS.indexOf(lang) - 1;
    const tr = (key) => (i < 0 ? null : window.I18N[key]?.[i]);
    for (const [node, original, key] of nodes) {
      const t = tr(key);
      node.nodeValue = t ? original.match(/^\s*/)[0] + t + original.match(/\s*$/)[0] : original;
    }
    for (const [el, date] of times) el.textContent = date.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    document.title = tr(title) || title;
    document.documentElement.lang = lang;
  }
  const select = document.getElementById('lang');
  const browser = (navigator.language || 'en').slice(0, 2);
  const start = [store.get(), browser, 'en'].find((l) => LANGS.includes(l));
  select.value = start;
  apply(start);
  select.addEventListener('change', () => { store.set(select.value); apply(select.value); });

  // Latest release of each app, read from GitHub. The values in the page are the fallback.
  document.querySelectorAll('article').forEach(async (card) => {
    const ver = card.querySelector('.ver'), time = card.querySelector('time');
    const repo = card.querySelector('a[href^="https://github.com/pixtolero/wt-"]')?.href.match(/pixtolero\/(wt-[\w-]+)/)?.[1];
    if (!ver || !time || !repo) return;
    try {
      const res = await fetch(`https://api.github.com/repos/pixtolero/${repo}/releases/latest`);
      if (!res.ok) return;
      const release = await res.json();
      if (!release.tag_name || !release.published_at) return;
      ver.textContent = release.tag_name;
      times.find((t) => t[0] === time)[1] = new Date(release.published_at);
      apply(select.value);
    } catch {}
  });

  // Home page: newest app releases from GitHub, mixed with the hand-written skin entries.
  (async () => {
    const list = document.getElementById('news');
    if (!list) return;
    const apps = { 'wt-myhangar': 'My Hangar', 'wt-datamines-auto-analyzer': 'Datamines Auto Analyzer',
      'wt-br-lineups': 'BR Lineups', 'wt-platoon': 'WT Platoon', 'wt-leeks': 'Leaks Tracker' };
    const rows = [...list.children];
    const isApp = (row) => row.children[1].textContent.trim() === 'App';
    const template = rows.find(isApp);
    if (!template) return;
    try {
      const releases = await Promise.all(Object.entries(apps).map(async ([repo, name]) => {
        const res = await fetch(`https://api.github.com/repos/pixtolero/${repo}/releases/latest`);
        if (!res.ok) throw new Error(res.status);
        const r = await res.json();
        const date = new Date(r.published_at);
        if (!r.tag_name || Number.isNaN(date.getTime())) throw new Error('incomplete release');
        const row = template.cloneNode(true);
        row.lastElementChild.textContent = `${name} ${r.tag_name}`;
        return { row, date };
      }));
      const others = rows.filter((row) => !isApp(row)).map((row) => ({ row, date: times.find((t) => t[0] === row.querySelector('time'))[1] }));
      const latest = [...releases, ...others].sort((a, b) => b.date - a.date).slice(0, 4);
      latest.forEach(({ row, date }) => {
        const time = row.querySelector('time');
        const known = times.find((t) => t[0] === time);
        if (!known) times.push([time, date]);
      });
      list.replaceChildren(...latest.map((x) => x.row));
      apply(select.value);
    } catch {} // GitHub unreachable or rate limited: keep the written list
  })();

  // Tabs
  const chosen = {};
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.tab');
    if (!b) return;
    const g = b.dataset.group;
    chosen[g] = Number(b.dataset.tab);
    document.querySelectorAll(`.tab[data-group="${g}"]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
    document.querySelectorAll(`[data-panel^="${g}-"]`).forEach((p) => { p.hidden = p.dataset.panel !== `${g}-${chosen[g]}`; });
    const cmd = document.getElementById('cmd');
    if (cmd) cmd.textContent = JSON.parse(cmd.dataset.cmds)[chosen.app || 0][chosen.distro || 0];
  });
})();

// Screenshot galleries with arrows, swipe and full screen zoom
(() => {
  const box = document.getElementById('lightbox');
  if (!box) return;
  const big = box.querySelector('img');
  let current;
  const state = (g) => { const imgs = [...g.querySelectorAll('.zoom img')]; return { imgs, i: imgs.findIndex((x) => !x.hidden) }; };
  const show = () => { const { imgs, i } = state(current); big.src = imgs[i].src; big.alt = imgs[i].alt; };
  const step = (g, d) => {
    const { imgs, i } = state(g), n = (i + d + imgs.length) % imgs.length;
    imgs[i].hidden = true; imgs[n].hidden = false;
    g.querySelector('.count').textContent = `${n + 1} / ${imgs.length}`;
  };
  const move = (d) => { step(current, d); show(); };
  const swipe = (el, fn) => {
    let x = null;
    el.addEventListener('touchstart', (e) => { x = e.touches[0].clientX; }, { passive: true });
    el.addEventListener('touchend', (e) => { const d = e.changedTouches[0].clientX - x; if (Math.abs(d) > 40) fn(d < 0 ? 1 : -1); });
  };
  document.querySelectorAll('.gallery').forEach((g) => {
    g.querySelector('.prev').addEventListener('click', () => step(g, -1));
    g.querySelector('.next').addEventListener('click', () => step(g, 1));
    g.querySelector('.zoom').addEventListener('click', () => { current = g; show(); box.showModal(); });
    swipe(g, (d) => step(g, d));
  });
  box.querySelector('.prev').addEventListener('click', () => move(-1));
  box.querySelector('.next').addEventListener('click', () => move(1));
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('.close')) box.close(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1); });
  swipe(box, move);
})();

// Members currently online on the Discord server (hidden if Discord does not answer)
(() => {
  const badge = document.getElementById('online');
  if (!badge) return;
  const refresh = async () => {
    try {
      const res = await fetch('https://discord.com/api/v10/invites/mfHUSGbaJN?with_counts=true');
      if (!res.ok) return;
      const n = (await res.json()).approximate_presence_count;
      if (!Number.isInteger(n)) return;
      badge.querySelector('.ver').textContent = n;
      badge.hidden = false;
    } catch {}
  };
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
})();
