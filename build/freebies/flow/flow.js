(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const base = '/freebies/flow/';
  const drop = $('flow-drop');
  const picker = $('flow-files');
  const status = $('flow-status');
  const download = $('flow-download');
  let job;
  let downloadUrl;
  function releaseOutput() {
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = undefined;
    download.removeAttribute('href');
    $('flow-preview').replaceChildren();
    $('flow-output').hidden = true;
  }
  function reset(message) {
    job?.abort();
    job = undefined;
    releaseOutput();
    picker.value = '';
    $('flow-cancel').hidden = true;
    status.textContent = message;
  }
  function dataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('The photo preview could not be read.'));
      reader.readAsDataURL(blob);
    });
  }
  async function prepare(files) {
    if (!files.length) return;
    reset('');
    const current = new AbortController();
    job = current;
    $('flow-cancel').hidden = false;
    status.textContent = 'Checking photos…';
    try {
      const { preparePhotos } = await import('./engine/client.mjs');
      const result = await preparePhotos(files, {
        signal: current.signal,
        onProgress({ completed, total }) {
          if (current === job) status.textContent = 'Preparing page ' + completed + ' of ' + total + '…';
        },
      });
      const previews = document.createDocumentFragment();
      for (const [i, page] of result.pages.entries()) {
        if (current !== job) return;
        const image = document.createElement('img');
        image.src = await dataURL(page.jpeg);
        image.alt = 'Preview of page ' + (i + 1);
        const caption = document.createElement('figcaption');
        caption.textContent = (i + 1) + '. ' + files[i].name;
        const figure = document.createElement('figure');
        const viewport = document.createElement('div');
        viewport.id = 'flow-page-' + (i + 1);
        viewport.className = 'flow-photo-view';
        viewport.setAttribute('role', 'region');
        viewport.setAttribute('aria-label', 'Page ' + (i + 1) + ' image');
        viewport.append(image);
        const inspect = document.createElement('button');
        inspect.type = 'button';
        inspect.textContent = 'Inspect page ' + (i + 1);
        inspect.setAttribute('aria-controls', viewport.id);
        inspect.setAttribute('aria-expanded', 'false');
        inspect.onclick = () => {
          const expanded = figure.classList.toggle('flow-expanded');
          inspect.setAttribute('aria-expanded', String(expanded));
          inspect.textContent = (expanded ? 'Fit page ' : 'Inspect page ') + (i + 1);
          viewport.tabIndex = expanded ? 0 : -1;
          if (expanded) viewport.focus();
        };
        figure.append(caption, inspect, viewport);
        previews.append(figure);
      }
      if (current !== job) return;
      $('flow-preview').replaceChildren(previews);
      downloadUrl = URL.createObjectURL(result.pdf);
      download.href = downloadUrl;
      $('flow-output').hidden = false;
      status.textContent = 'PDF ready · ' + result.pages.length + (result.pages.length === 1 ? ' page' : ' pages') + ' · ' + Math.ceil(result.pdf.size / 1024) + ' KiB.';
    } catch (error) {
      if (current === job) status.textContent = error.message || 'Could not prepare these photos. Choose smaller JPEG or PNG files and try again.';
    } finally {
      if (current === job) {
        $('flow-cancel').hidden = true;
        picker.value = '';
      }
    }
  }
  picker.addEventListener('change', () => prepare(Array.from(picker.files)));
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.dataset.over = '';
  });
  drop.addEventListener('dragleave', () => delete drop.dataset.over);
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    delete drop.dataset.over;
    prepare(Array.from(event.dataTransfer.files));
  });
  $('flow-cancel').onclick = () => { reset('Canceled. Choose photos to start again.'); picker.focus(); };
  $('flow-clear').onclick = () => { reset('Photos cleared.'); picker.focus(); };
  window.addEventListener('pagehide', () => reset(''));

  const query = $('flow-search');
  const kind = $('flow-kind');
  const collection = $('flow-favorites');
  const names = { tool: 'Native tool', resource: 'External resource', workflow: 'Workflow', prompt: 'Prompt', template: 'Template' };
  const results = $('flow-results');
  const count = $('flow-count');
  const palette = $('flow-palette');
  const command = $('flow-command');
  let entries = [];
  let shown = 8;
  let loaded = false;
  const storageKey = 'river-flow-collection-v1';
  let saved = { favorite: [], recent: [] };
  try {
    const old = JSON.parse(localStorage.getItem(storageKey));
    for (const key of Object.keys(saved)) {
      if (Array.isArray(old?.[key])) saved[key] = old[key].filter((item) => typeof item === 'string').slice(0, 60);
    }
  } catch {}
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); }
    catch { count.textContent = 'Your selections are available for this visit. Browser storage is unavailable.'; }
  }
  function remember(url) {
    saved.recent = [url, ...saved.recent.filter((other) => other !== url)].slice(0, 30);
    save();
  }
  function matches(text, group, mode) {
    const words = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const found = entries.filter((entry) => (!group || entry.kind === group)
      && (!mode || saved[mode].includes(entry.url))
      && words.every((word) => entry.searchText.includes(word)));
    if (mode === 'recent') found.sort((a,b) => saved.recent.indexOf(a.url) - saved.recent.indexOf(b.url));
    return found;
  }
  function makeLink(entry) {
    const link = document.createElement('a');
    link.href = entry.url;
    link.textContent = entry.title;
    link.addEventListener('click', () => remember(entry.url));
    return link;
  }
  function render() {
    if (!loaded) return;
    const found = matches(query.value, kind.value, collection.value);
    const rows = document.createDocumentFragment();
    for (const entry of found.slice(0, shown)) {
      const li = document.createElement('li');
      const badge = document.createElement('small');
      badge.textContent = names[entry.kind];
      const note = document.createElement('p');
      note.textContent = entry.note;
      const star = document.createElement('button');
      const favorite = saved.favorite.includes(entry.url);
      star.type = 'button';
      star.textContent = favorite ? 'Favorited' : 'Favorite';
      star.setAttribute('aria-label', 'Favorite ' + entry.title);
      star.setAttribute('aria-pressed', String(favorite));
      star.addEventListener('click', () => {
        saved.favorite = favorite ? saved.favorite.filter((url) => url !== entry.url) : [entry.url, ...saved.favorite].slice(0, 60);
        const pos = Array.from(results.children).indexOf(li);
        render();
        (results.children[pos]?.querySelector('button') || collection).focus();
        save();
      });
      li.append(badge, makeLink(entry), note, star);
      rows.append(li);
    }
    results.replaceChildren(rows);
    count.textContent = found.length ? 'Showing ' + Math.min(shown, found.length) + ' of ' + found.length + ' entries.' :
      collection.value === 'favorite' ? 'No matching favorites. Favorite an entry to keep it here.' :
      collection.value === 'recent' ? 'No matching recent entries. Open a result to add it here.' : 'No matches. Try a shorter search or another category.';
    $('flow-more').hidden = shown >= found.length;
  }
  function restoreFilters() {
    const params = new URLSearchParams(location.search);
    query.value = (params.get('q') || '').slice(0, 180);
    kind.value = Object.hasOwn(names, params.get('kind')) ? params.get('kind') : '';
    collection.value = ['favorite','recent'].includes(params.get('collection')) ? params.get('collection') : '';
    shown = 8;
    render();
  }
  function update() {
    const url = new URL(location.href);
    for (const [name, value] of [['q',query.value],['kind',kind.value],['collection',collection.value]]) {
      if (value) url.searchParams.set(name, value); else url.searchParams.delete(name);
    }
    history.replaceState(null, '', url);
    shown = 8;
    render();
  }
  restoreFilters();
  window.addEventListener('popstate', restoreFilters);
  $('flow-form').addEventListener('submit', (event) => {
    if (loaded) { event.preventDefault(); update(); }
  });
  query.addEventListener('input', update);
  kind.addEventListener('change', update);
  collection.addEventListener('change', update);
  $('flow-more').onclick = () => {
    const previous = shown;
    shown += 16;
    render();
    results.children[previous]?.querySelector('a')?.focus();
  };
  function showCommands() {
    const found = matches(command.value, '', '').slice(0, 6);
    $('flow-command-count').textContent = found.length ? '' : 'No matches.';
    $('flow-matches').replaceChildren(...found.map((entry) => {
      const li = document.createElement('li');
      const link = makeLink(entry);
      link.addEventListener('click', () => palette.close());
      li.append(link);
      return li;
    }));
  }
  async function openCommands() {
    if (!palette.showModal) { query.focus(); return; }
    if (!palette.open) palette.showModal();
    command.value = query.value;
    command.focus();
    $('flow-command-count').textContent = 'Loading…';
    await ensureDirectory();
    if (loaded) showCommands();
    else $('flow-command-count').textContent = 'Directory unavailable. Close search and use the verified catalog.';
  }
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openCommands();
    }
  });
  $('flow-open-palette').hidden = false;
  $('flow-open-palette').onclick = openCommands;
  command.addEventListener('input', showCommands);
  palette.querySelector('form').addEventListener('submit', (event) => {
    if (document.activeElement === command) {
      event.preventDefault();
      query.value = command.value;
      palette.close();
      update();
      query.focus();
    }
  });
  async function loadDirectory() {
    count.textContent = 'Loading the directory…';
    try {
      const response = await fetch(base + 'directory.json');
      if (!response.ok) throw new Error();
      const records = await response.json();
      entries = records.filter((e) => typeof e.url === 'string' && e.url.startsWith('/freebies/') &&
        typeof e.title === 'string' && Object.hasOwn(names,e.kind)).map((e) => ({
        ...e, searchText: [e.title,e.note,names[e.kind]].join(' ').toLowerCase(),
      }));
      loaded = true;
      document.querySelector('.flow-filters').hidden = false;
      render();
    } catch { count.textContent = 'Directory unavailable. Search the verified catalog below.'; }
  }
  let pending;
  function ensureDirectory() {
    if (!pending) pending = loadDirectory().finally(() => { if (!loaded) pending = null; });
    return pending;
  }
  // Download the searchable catalog only when the visitor reaches it or requests search.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((items) => {
      if (items.some((item) => item.isIntersecting)) { observer.disconnect(); ensureDirectory(); }
    });
    observer.observe($('flow-directory'));
  } else ensureDirectory();

  const offline = $('flow-offline');
  const offlineStatus = $('flow-offline-status');
  if ('serviceWorker' in navigator && window.isSecureContext) {
    offline.hidden = false;
    offline.onclick = async () => {
      offline.disabled = true;
      offlineStatus.textContent = 'Saving this workflow…';
      try {
        const registration = await navigator.serviceWorker.register(base + 'sw.js', { scope: base });
        const worker = registration.installing || registration.waiting || registration.active;
        if (!worker) throw new Error();
        if (worker.state !== 'activated') await new Promise((resolve, reject) => {
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') resolve();
            if (worker.state === 'redundant') reject(new Error());
          });
        });
        offlineStatus.textContent = 'Ready offline on this device. Reopen this page to prepare photos.';
      } catch { offlineStatus.textContent = 'Offline saving failed. Check the connection or free some browser storage and try again.'; }
      finally { offline.disabled = false; }
    };
  }
})();
