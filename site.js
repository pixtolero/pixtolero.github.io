(() => {
  const LANGS = ['en', 'fr', 'de', 'es', 'it', 'ru'];
  const ATTRIBUTES = ['alt', 'aria-label', 'title', 'placeholder'];
  const store = {
    get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { localStorage.setItem(key, value); } catch {} }
  };
  const textOriginals = new WeakMap();
  const attributeOriginals = new WeakMap();
  const timeDates = new WeakMap();
  const originalTitle = document.title;
  let currentLanguage = 'en';

  const normalize = (value) => value.trim().replace(/\s+/g, ' ');
  const translate = (key, language) => {
    const index = LANGS.indexOf(language) - 1;
    return index < 0 ? null : window.I18N?.[key]?.[index] || null;
  };
  const withWhitespace = (original, translated) => original.match(/^\s*/)[0] + translated + original.match(/\s*$/)[0];

  function walkText(root, callback) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement?.closest('script, select, time, .ver, [data-i18n-ignore]')) continue;
      callback(node);
    }
  }

  function translateText(node, language) {
    if (!textOriginals.has(node)) textOriginals.set(node, node.nodeValue);
    const original = textOriginals.get(node);
    const translated = translate(normalize(original), language);
    node.nodeValue = translated ? withWhitespace(original, translated) : original;
  }

  function translateAttributes(root, language) {
    const elements = root.nodeType === 1 ? [root] : [];
    elements.push(...root.querySelectorAll('[alt], [aria-label], [title], [placeholder]'));
    for (const element of elements) {
      if (element.closest('[data-i18n-ignore]')) continue;
      if (!attributeOriginals.has(element)) attributeOriginals.set(element, {});
      const originals = attributeOriginals.get(element);
      for (const attribute of ATTRIBUTES) {
        if (!element.hasAttribute(attribute)) continue;
        if (!Object.prototype.hasOwnProperty.call(originals, attribute)) originals[attribute] = element.getAttribute(attribute);
        const original = originals[attribute];
        element.setAttribute(attribute, translate(normalize(original), language) || original);
      }
    }
  }

  function parseDate(element, value) {
    const date = value instanceof Date ? value : new Date(value || element.getAttribute('datetime') || `${element.textContent} 12:00 UTC`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function setTime(element, value) {
    if (!element) return null;
    const date = parseDate(element, value);
    if (!date) return null;
    timeDates.set(element, date);
    element.setAttribute('datetime', date.toISOString());
    return date;
  }

  function registerTimes(root = document) {
    const elements = root.nodeType === 1 && root.matches('time') ? [root] : [];
    elements.push(...root.querySelectorAll('time'));
    for (const element of elements) {
      if (!timeDates.has(element)) setTime(element);
    }
  }

  function apply(language) {
    currentLanguage = LANGS.includes(language) ? language : 'en';
    walkText(document.body, (node) => translateText(node, currentLanguage));
    translateAttributes(document.body, currentLanguage);
    registerTimes();
    const locale = currentLanguage === 'en' ? 'en-GB' : currentLanguage;
    document.querySelectorAll('time').forEach((element) => {
      const date = timeDates.get(element);
      if (date) element.textContent = date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    });
    document.title = translate(normalize(originalTitle), currentLanguage) || originalTitle;
    document.documentElement.lang = currentLanguage;
  }

  const select = document.getElementById('lang');
  const browser = (navigator.language || 'en').slice(0, 2);
  const start = [store.get('lang'), browser, 'en'].find((language) => LANGS.includes(language));
  if (select) {
    select.value = start;
    select.addEventListener('change', () => { store.set('lang', select.value); apply(select.value); });
  }

  const apps = {
    'wt-myhangar': 'My Hangar',
    'wt-datamines-auto-analyzer': 'Datamines Auto Analyzer',
    'wt-br-lineups': 'BR Lineups',
    'wt-platoon': 'WT Platoon',
    'wt-leeks': 'Leaks Tracker'
  };
  const newsList = document.getElementById('news');
  const newsRows = newsList ? [...newsList.children] : [];
  const appRows = new Set(newsRows.filter((row) => row.children[1]?.textContent.trim() === 'App'));
  const newsTemplate = newsRows.find((row) => appRows.has(row))?.cloneNode(true);
  const fallbackRepos = new Map();
  for (const row of appRows) {
    const label = row.lastElementChild.textContent;
    const entry = Object.entries(apps).find(([, name]) => label.startsWith(`${name} `));
    if (entry) fallbackRepos.set(row, entry[0]);
  }

  apply(start);

  const RELEASE_CACHE_KEY = 'pixtolero.releases.v1';
  const RELEASE_CACHE_TTL = 6 * 60 * 60 * 1000;
  const releaseRequests = new Map();
  let releaseCache = {};
  try {
    const cached = JSON.parse(store.get(RELEASE_CACHE_KEY) || '{}');
    if (cached && typeof cached === 'object') releaseCache = cached;
  } catch {}

  function saveReleaseCache() {
    store.set(RELEASE_CACHE_KEY, JSON.stringify(releaseCache));
  }

  function cachedRelease(repo) {
    const release = releaseCache[repo];
    if (!release?.tag_name || !release.published_at || !Number.isFinite(release.timestamp)) return null;
    if (Number.isNaN(new Date(release.published_at).getTime())) return null;
    return Date.now() - release.timestamp < RELEASE_CACHE_TTL ? release : null;
  }

  function getLatestRelease(repo) {
    const cached = cachedRelease(repo);
    if (cached) return Promise.resolve(cached);
    if (releaseRequests.has(repo)) return releaseRequests.get(repo);
    const request = (async () => {
      const response = await fetch(`https://api.github.com/repos/pixtolero/${repo}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!response.ok) throw new Error(`GitHub release request failed: ${response.status}`);
      const release = await response.json();
      if (!release.tag_name || Number.isNaN(new Date(release.published_at).getTime())) throw new Error('Incomplete GitHub release');
      const value = { tag_name: release.tag_name, published_at: release.published_at, timestamp: Date.now() };
      releaseCache[repo] = value;
      saveReleaseCache();
      return value;
    })();
    releaseRequests.set(repo, request);
    request.then(() => releaseRequests.delete(repo), () => releaseRequests.delete(repo));
    return request;
  }

  document.querySelectorAll('article').forEach((card) => {
    const ver = card.querySelector('.ver');
    const time = card.querySelector('time');
    const repo = card.querySelector('a[href^="https://github.com/pixtolero/wt-"]')?.href.match(/pixtolero\/(wt-[\w-]+)/)?.[1];
    if (!ver || !time || !repo) return;
    getLatestRelease(repo).then((release) => {
      ver.textContent = release.tag_name;
      setTime(time, new Date(release.published_at));
      apply(currentLanguage);
    }).catch(() => {});
  });

  (async () => {
    if (!newsList || !newsTemplate) return;
    const isApp = (row) => appRows.has(row);
    const results = await Promise.allSettled(Object.entries(apps).map(async ([repo, name]) => {
      const release = await getLatestRelease(repo);
      return { repo, name, release };
    }));
    const successfulRepos = new Set(results.filter((result) => result.status === 'fulfilled').map((result) => result.value.repo));
    const releases = results.filter((result) => result.status === 'fulfilled').map((result) => {
      const { name, release } = result.value;
      const row = newsTemplate.cloneNode(true);
      row.lastElementChild.textContent = `${name} ${release.tag_name}`;
      return { row, date: new Date(release.published_at) };
    });
    if (!releases.length) return;
    const others = newsRows.filter((row) => !isApp(row) || !successfulRepos.has(fallbackRepos.get(row))).map((row) => ({
      row,
      date: timeDates.get(row.querySelector('time')) || new Date(0)
    }));
    const latest = [...releases, ...others].sort((a, b) => b.date - a.date).slice(0, 4);
    newsList.replaceChildren(...latest.map((item) => item.row));
    registerTimes(newsList);
    apply(currentLanguage);
  })().catch(() => {});

  const chosen = {};
  document.addEventListener('click', (event) => {
    const button = event.target.closest('.tab');
    if (!button) return;
    const group = button.dataset.group;
    chosen[group] = Number(button.dataset.tab);
    document.querySelectorAll(`.tab[data-group="${group}"]`).forEach((tab) => tab.setAttribute('aria-pressed', String(tab === button)));
    document.querySelectorAll(`[data-panel^="${group}-"]`).forEach((panel) => { panel.hidden = panel.dataset.panel !== `${group}-${chosen[group]}`; });
    const command = document.getElementById('cmd');
    if (command) command.textContent = JSON.parse(command.dataset.cmds)[chosen.app || 0][chosen.distro || 0];
  });
})();

(() => {
  const box = document.getElementById('lightbox');
  if (!box) return;
  const big = box.querySelector('img');
  let current;
  const state = (gallery) => {
    const images = [...gallery.querySelectorAll('.zoom img')];
    return { images, index: images.findIndex((image) => !image.hidden) };
  };
  const show = () => {
    const { images, index } = state(current);
    big.src = images[index].src;
    big.alt = images[index].alt;
    big.setAttribute('width', images[index].getAttribute('width'));
    big.setAttribute('height', images[index].getAttribute('height'));
  };
  const step = (gallery, direction) => {
    const { images, index } = state(gallery);
    const next = (index + direction + images.length) % images.length;
    images[index].hidden = true;
    images[next].hidden = false;
    gallery.querySelector('.count').textContent = `${next + 1} / ${images.length}`;
  };
  const move = (direction) => { step(current, direction); show(); };
  const swipe = (element, callback) => {
    let x = null;
    element.addEventListener('touchstart', (event) => { x = event.touches[0].clientX; }, { passive: true });
    element.addEventListener('touchend', (event) => {
      const distance = event.changedTouches[0].clientX - x;
      if (Math.abs(distance) > 40) callback(distance < 0 ? 1 : -1);
    });
  };
  document.querySelectorAll('.gallery').forEach((gallery) => {
    gallery.querySelector('.prev').addEventListener('click', () => step(gallery, -1));
    gallery.querySelector('.next').addEventListener('click', () => step(gallery, 1));
    gallery.querySelector('.zoom').addEventListener('click', () => { current = gallery; show(); box.showModal(); });
    swipe(gallery, (direction) => step(gallery, direction));
  });
  box.querySelector('.prev').addEventListener('click', () => move(-1));
  box.querySelector('.next').addEventListener('click', () => move(1));
  box.addEventListener('click', (event) => { if (event.target === box || event.target.closest('.close')) box.close(); });
  box.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  });
  swipe(box, move);
})();

(() => {
  const badge = document.getElementById('online');
  if (!badge) return;
  const CACHE_KEY = 'pixtolero.discord.v1';
  const CACHE_TTL = 5 * 60 * 1000;
  const readCache = () => {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
  };
  const show = (count) => {
    badge.querySelector('.ver').textContent = count;
    badge.hidden = false;
  };
  const refresh = async () => {
    try {
      const response = await fetch('https://discord.com/api/v10/invites/mfHUSGbaJN?with_counts=true');
      if (!response.ok) return;
      const data = await response.json();
      const count = data.approximate_presence_count;
      if (!Number.isInteger(count)) return;
      show(count);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ count, timestamp: Date.now() })); } catch {}
    } catch {}
  };
  const refreshIfStale = () => {
    const cached = readCache();
    if (cached && Number.isInteger(cached.count) && Number.isFinite(cached.timestamp) && Date.now() - cached.timestamp < CACHE_TTL) {
      show(cached.count);
      return;
    }
    refresh();
  };
  refreshIfStale();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshIfStale(); });
})();
