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
