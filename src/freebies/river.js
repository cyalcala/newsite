(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RiverClient = api;
  }
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        api.initRiver();
      });
    } else {
      api.initRiver();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PAGE_SIZE = 24;
  const SAVED_KEY = 'river_saved_resources_v1';
  const LAST_SEEN_KEY = 'river_last_seen_v1';
  const MOTION_KEY = 'river_motion_paused_v1';
  const LITE_KEY = 'river_lite_mode_v1';
  const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const VALID_SORTS = new Set(['latest', 'updated', 'trending', 'useful']);
  const NO_CODE_SETUPS = new Set(['web_browser', 'web browser', 'web_docs', 'desktop_or_mobile_app']);
  const NO_CODE_TYPES = new Set(['public_course', 'free_guide', 'free_community', 'prompt', 'template']);
  const LOCAL_SETUPS = new Set([
    'desktop_installer', 'desktop installer', 'local_cli', 'local_python_pkg', 'local_python_ui',
    'local_python_weights', 'local_node', 'local_db_extension', 'docker_self_hosted',
    'web_or_docker', 'web_or_self_hosted', 'pip_or_desktop_install', 'colab_or_local', 'desktop_or_mobile_app'
  ]);
  const MOBILE_WEB_OS = new Set(['android', 'ios', 'web', 'browser', 'cross_platform']);

  const ACCESS_LABELS = {
    osi_open_source: 'Open Source (OSI)',
    source_available: 'Source Available',
    free_hosted_no_expiry: 'Free Hosted (No Expiry)',
    free_tier_limited: 'Free Tier (Limited)',
    free_credits_expiring: 'Free Credits (Expiring)',
    free_trial: 'Free Trial (Opt-in)',
    self_hosted_compute_cost: 'Free Software (Own Compute)',
    personal_noncommercial: 'Free Personal / Non-Commercial',
    genuinely_free_membership: 'Free Public Community',
    free_public_with_optional_paid: 'Free Public + Optional Paid',
    application_gated_free: 'Free via Application',
    freemium: 'Freemium (Core Free)',
    time_limited_event: 'Time-Limited Public Event'
  };

  const RESOURCE_TYPE_LABELS = {
    public_course: 'Public Course',
    free_guide: 'Free Guide',
    public_creator_resource: 'Creator Resource',
    free_community: 'Free Community',
    public_webinar_event: 'Webinar / Event',
    professional_pathway: 'Professional Pathway',
    free_certification_opportunity: 'Free Certification',
    repo: 'Repository',
    model: 'Model',
    tool: 'Tool',
    prompt: 'Prompt',
    workflow: 'Workflow',
    template: 'Template',
    tutorial: 'Tutorial'
  };

  function isSafeKey(key) {
    return typeof key === 'string' && key.length > 0 && !UNSAFE_KEYS.has(key);
  }

  function safeClientHref(url, fallback) {
    const fb = fallback === undefined ? '#' : fallback;
    if (typeof url !== 'string' || url.length === 0 || url.length > 2048) {
      return fb;
    }
    // eslint-disable-next-line no-control-regex
    if (/[\s\u0000-\u001f\u007f\\]/.test(url)) {
      return fb;
    }
    if (url.startsWith('/')) {
      if (url.startsWith('//') || url.startsWith('/\\')) {
        return fb;
      }
      return url;
    }
    if (!url.startsWith('https://')) {
      return fb;
    }
    let parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return fb;
    }
    if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.hash !== '') {
      return fb;
    }
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localdomain')) {
      return fb;
    }
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(host)) {
      return fb;
    }
    if (host.startsWith('[') && (/^\[(::1?|fe80:|fc|fd|::ffff:127\.|::ffff:169\.254\.)/i.test(host))) {
      return fb;
    }
    return url;
  }

  function normalizeDeviceFilter(val) {
    const raw = typeof val === 'string' ? val.trim().toLowerCase() : '';
    if (raw === 'phone' || raw === 'phone_friendly' || raw === 'phone-friendly') return 'phone';
    if (raw === 'no-gpu' || raw === 'no_gpu' || raw === 'nogpu') return 'no-gpu';
    return '';
  }

  function parseBoolFlag(params, key) {
    const raw = (params.get(key) || '').trim().toLowerCase();
    return raw === '1' || raw === 'true';
  }

  function parseCatalogQuery(searchString) {
    const rawSearch = typeof searchString === 'string' ? searchString : '';
    const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
    const q = (params.get('q') || '').trim().slice(0, 200);
    const journey = (params.get('journey') || '').trim();
    const type = (params.get('type') || '').trim();
    const access = (params.get('access') || '').trim();
    const level = (params.get('level') || '').trim();
    const device = normalizeDeviceFilter(params.get('device') || '');
    const rawEffort = (params.get('effort') || '').trim().toLowerCase();
    const effort = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(rawEffort) && rawEffort.length <= 40 ? rawEffort : '';
    const rawSort = (params.get('sort') || 'latest').trim();
    const sort = VALID_SORTS.has(rawSort) ? rawSort : 'latest';
    const include_trials = parseBoolFlag(params, 'include_trials');
    const no_account = parseBoolFlag(params, 'no_account');
    const no_code = parseBoolFlag(params, 'no_code');
    const commercial = parseBoolFlag(params, 'commercial');
    const local = parseBoolFlag(params, 'local');
    const view = (params.get('view') || '').trim().toLowerCase() === 'compact' ? 'compact' : 'cards';
    const rawPage = Number.parseInt(params.get('page') || '1', 10);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;

    return {
      q,
      journey,
      type,
      access,
      level,
      device,
      effort,
      sort,
      include_trials,
      no_account,
      no_code,
      commercial,
      local,
      view,
      page
    };
  }

  function serializeCatalogQuery(state) {
    const s = state || {};
    const params = new URLSearchParams();
    if (s.q && String(s.q).trim()) params.set('q', String(s.q).trim().slice(0, 200));
    if (s.journey) params.set('journey', String(s.journey));
    if (s.type) params.set('type', String(s.type));
    if (s.access) params.set('access', String(s.access));
    if (s.level) params.set('level', String(s.level));
    const dev = normalizeDeviceFilter(s.device || '');
    if (dev) params.set('device', dev);
    if (s.effort && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(s.effort))) params.set('effort', String(s.effort));
    if (s.sort && VALID_SORTS.has(s.sort) && s.sort !== 'latest') params.set('sort', s.sort);
    if (s.include_trials === true) params.set('include_trials', '1');
    if (s.no_account === true) params.set('no_account', '1');
    if (s.no_code === true) params.set('no_code', '1');
    if (s.commercial === true) params.set('commercial', '1');
    if (s.local === true) params.set('local', '1');
    if (s.view === 'compact') params.set('view', 'compact');
    if (Number.isInteger(s.page) && s.page > 1) params.set('page', String(s.page));
    const qs = params.toString();
    return qs ? '?' + qs : '';
  }

  function addAliases(target, rawKey, rawAliases) {
    const key = typeof rawKey === 'string' ? rawKey.trim().toLowerCase() : '';
    if (!isSafeKey(key) || !Array.isArray(rawAliases)) return;
    const cleaned = rawAliases
      .filter(function (a) { return typeof a === 'string'; })
      .map(function (a) { return a.trim().toLowerCase(); })
      .filter(Boolean);
    if (cleaned.length === 0) return;
    const existing = Object.hasOwn(target, key) ? target[key] : [];
    target[key] = Array.from(new Set(existing.concat(cleaned)));
  }

  function normalizeSynonyms(raw) {
    const map = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return map;
    }

    if (Array.isArray(raw.outcome_intents)) {
      for (let i = 0; i < raw.outcome_intents.length; i += 1) {
        const intent = raw.outcome_intents[i];
        if (!intent || typeof intent !== 'object' || Array.isArray(intent)) continue;
        if (typeof intent.phrase !== 'string') continue;
        const combined = []
          .concat(Array.isArray(intent.aliases) ? intent.aliases : [])
          .concat(Array.isArray(intent.target_tags) ? intent.target_tags : []);
        addAliases(map, intent.phrase, combined);
      }
    }

    if (Array.isArray(raw.synonyms)) {
      for (let i = 0; i < raw.synonyms.length; i += 1) {
        const entry = raw.synonyms[i];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const key = typeof entry.term === 'string'
          ? entry.term
          : (typeof entry.phrase === 'string' ? entry.phrase : entry.query);
        const aliases = Array.isArray(entry.aliases) ? entry.aliases : entry.expansions;
        addAliases(map, key, aliases);
      }
    } else if (raw.synonyms && typeof raw.synonyms === 'object') {
      const entries = Object.entries(raw.synonyms);
      for (let i = 0; i < entries.length; i += 1) {
        addAliases(map, entries[i][0], entries[i][1]);
      }
    }

    if (raw.map && typeof raw.map === 'object' && !Array.isArray(raw.map)) {
      const entries = Object.entries(raw.map);
      for (let i = 0; i < entries.length; i += 1) {
        addAliases(map, entries[i][0], entries[i][1]);
      }
    }

    const topEntries = Object.entries(raw);
    for (let i = 0; i < topEntries.length; i += 1) {
      const k = topEntries[i][0];
      if (k === 'schema_version' || k === 'updated_at' || k === 'outcome_intents' || k === 'synonyms' || k === 'entries' || k === 'map') {
        continue;
      }
      addAliases(map, k, topEntries[i][1]);
    }

    return map;
  }

  function expandQueryTerms(rawQuery, synonymsMap) {
    const normalizedQuery = typeof rawQuery === 'string' ? rawQuery.trim().toLowerCase().replace(/\s+/g, ' ') : '';
    if (!normalizedQuery) {
      return { normalizedQuery: '', tokens: [], expandedTerms: [] };
    }
    const tokens = normalizedQuery.split(/[^a-z0-9-]+/).filter(Boolean);
    const expanded = new Set(tokens);
    expanded.add(normalizedQuery);

    if (synonymsMap && typeof synonymsMap === 'object') {
      if (Object.hasOwn(synonymsMap, normalizedQuery)) {
        const direct = synonymsMap[normalizedQuery];
        for (let i = 0; i < direct.length; i += 1) {
          expanded.add(direct[i]);
        }
      }
      for (let t = 0; t < tokens.length; t += 1) {
        const tok = tokens[t];
        if (Object.hasOwn(synonymsMap, tok)) {
          const list = synonymsMap[tok];
          for (let j = 0; j < list.length; j += 1) {
            expanded.add(list[j]);
          }
        }
      }
      const keys = Object.keys(synonymsMap);
      for (let k = 0; k < keys.length; k += 1) {
        const key = keys[k];
        if (!isSafeKey(key)) continue;
        const aliases = synonymsMap[key];
        if (!Array.isArray(aliases)) continue;
        if (normalizedQuery.includes(key) || aliases.some(function (a) { return a === normalizedQuery; })) {
          expanded.add(key);
          for (let j = 0; j < aliases.length; j += 1) {
            expanded.add(aliases[j]);
          }
        }
      }
    }

    return {
      normalizedQuery,
      tokens,
      expandedTerms: Array.from(expanded)
    };
  }

  function buildItemHaystack(item) {
    const parts = [
      item.title || '',
      item.summary || '',
      item.contributor && item.contributor.name ? item.contributor.name : '',
      item.resource_type || '',
      item.license_spdx || '',
      item.access_class || '',
      item.search_text || ''
    ];
    if (Array.isArray(item.journeys)) parts.push(item.journeys.join(' '));
    if (Array.isArray(item.categories)) parts.push(item.categories.join(' '));
    if (Array.isArray(item.tags)) parts.push(item.tags.join(' '));
    if (Array.isArray(item.use_cases)) parts.push(item.use_cases.join(' '));
    if (Array.isArray(item.audience)) parts.push(item.audience.join(' '));
    return parts.join(' ').toLowerCase();
  }

  function scoreQueryMatch(item, queryInfo) {
    if (!queryInfo.normalizedQuery) return 1;
    const title = String(item.title || '').toLowerCase();
    const tagsAndUse = ([]
      .concat(Array.isArray(item.tags) ? item.tags : [])
      .concat(Array.isArray(item.categories) ? item.categories : [])
      .concat(Array.isArray(item.use_cases) ? item.use_cases : [])
      .concat(item.summary ? [item.summary] : [])
    ).join(' ').toLowerCase();
    const haystack = buildItemHaystack(item);

    let score = 0;
    if (title.includes(queryInfo.normalizedQuery)) score += 100;
    else if (haystack.includes(queryInfo.normalizedQuery)) score += 45;

    let tokenHits = 0;
    for (let i = 0; i < queryInfo.tokens.length; i += 1) {
      const tok = queryInfo.tokens[i];
      if (title.includes(tok)) {
        score += 25;
        tokenHits += 1;
      } else if (tagsAndUse.includes(tok)) {
        score += 12;
        tokenHits += 1;
      } else if (haystack.includes(tok)) {
        score += 6;
        tokenHits += 1;
      }
    }

    let expandedHits = 0;
    for (let j = 0; j < queryInfo.expandedTerms.length; j += 1) {
      const term = queryInfo.expandedTerms[j];
      if (haystack.includes(term)) {
        expandedHits += 1;
        score += 4;
      }
    }

    if (queryInfo.tokens.length > 0 && tokenHits === queryInfo.tokens.length) {
      return score + 20;
    }
    if (expandedHits > 0 && (tokenHits > 0 || expandedHits >= 1)) {
      return score;
    }
    return 0;
  }

  function isPhoneCompatibleItem(item) {
    if (item.phone_friendly !== true) return false;
    if (Array.isArray(item.os) && item.os.length > 0) {
      return item.os.some(function (o) { return MOBILE_WEB_OS.has(String(o).toLowerCase()); });
    }
    return true;
  }

  function filterCatalogItems(items, state, synonymsMap) {
    const list = Array.isArray(items) ? items : [];
    const s = state || {};
    const allowTrials = s.include_trials === true || s.access === 'free_trial';
    const device = normalizeDeviceFilter(s.device || '');
    const queryInfo = expandQueryTerms(s.q || '', synonymsMap);

    const scored = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      if (!allowTrials && item.access_class === 'free_trial') continue;
      if (s.journey && (!Array.isArray(item.journeys) || !item.journeys.includes(s.journey))) continue;
      if (s.type && item.resource_type !== s.type) continue;
      if (s.access && item.access_class !== s.access) continue;
      if (s.level && item.skill_level !== s.level) continue;
      if (s.effort && (!Array.isArray(item.effort) || !item.effort.includes(s.effort))) continue;
      if (device === 'phone' && !isPhoneCompatibleItem(item)) continue;
      if (device === 'no-gpu' && item.gpu_required !== false) continue;
      if (s.no_account === true && (item.registration_required !== false || item.account_required !== false)) continue;
      if (s.no_code === true && !NO_CODE_SETUPS.has(item.setup) && !NO_CODE_TYPES.has(item.resource_type)) continue;
      if (s.commercial === true && item.commercial_use !== 'allowed') continue;
      if (s.local === true && !LOCAL_SETUPS.has(item.setup)) continue;

      const matchScore = scoreQueryMatch(item, queryInfo);
      if (queryInfo.normalizedQuery && matchScore <= 0) continue;
      scored.push({ item, matchScore });
    }

    if (queryInfo.normalizedQuery) {
      scored.sort(function (a, b) {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        return (b.item.rank_score || 0) - (a.item.rank_score || 0);
      });
    }

    return scored.map(function (entry) { return entry.item; });
  }

  function sortCatalogItems(items, sortBy) {
    const list = Array.isArray(items) ? items.slice() : [];
    const mode = VALID_SORTS.has(sortBy) ? sortBy : 'latest';
    list.sort(function (a, b) {
      if (mode === 'updated') {
        return (Date.parse(b.updated_at || b.first_published_at) || 0) - (Date.parse(a.updated_at || a.first_published_at) || 0);
      }
      if (mode === 'trending') {
        const ma = typeof a.momentum_score === 'number' ? a.momentum_score : -1;
        const mb = typeof b.momentum_score === 'number' ? b.momentum_score : -1;
        if (mb !== ma) return mb - ma;
        return (b.rank_score || 0) - (a.rank_score || 0);
      }
      if (mode === 'useful') {
        return (b.rank_score || 0) - (a.rank_score || 0);
      }
      return (Date.parse(b.first_published_at || b.updated_at) || 0) - (Date.parse(a.first_published_at || a.updated_at) || 0);
    });
    return list;
  }

  function paginateItems(items, page, pageSize) {
    const list = Array.isArray(items) ? items : [];
    const size = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : PAGE_SIZE;
    const totalItems = list.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / size));
    const currentPage = Math.min(Math.max(1, Number.isInteger(page) ? page : 1), totalPages);
    const start = (currentPage - 1) * size;
    return {
      items: list.slice(start, start + size),
      currentPage,
      totalPages,
      totalItems,
      pageSize: size
    };
  }

  function computeNextPollDelayMs(attempt, jitterFn) {
    const rand = typeof jitterFn === 'function' ? jitterFn() : Math.random();
    const safeRand = Number.isFinite(rand) ? Math.min(Math.max(rand, 0), 1) : 0.5;
    const errCount = Number.isInteger(attempt) && attempt > 0 ? attempt : 0;
    if (errCount === 0) {
      return 75000 + Math.floor(safeRand * 30000);
    }
    const backoff = Math.min(600000, 75000 * Math.pow(2, errCount));
    return Math.min(600000, backoff + Math.floor(safeRand * 15000));
  }

  function shouldShowUpdateNotice(currentVersion, remotePayload) {
    if (!remotePayload || typeof remotePayload !== 'object') return false;
    if (!Number.isInteger(remotePayload.catalog_version)) return false;
    if (!Number.isFinite(currentVersion)) return false;
    return remotePayload.catalog_version > currentVersion;
  }

  function normalizeBookmark(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const slug = typeof entry.slug === 'string' ? entry.slug.trim() : '';
    const title = typeof entry.title === 'string' ? entry.title.trim() : '';
    if (!id || !slug || !SLUG_RE.test(slug) || !title) return null;
    return {
      id,
      slug,
      title,
      saved_at: typeof entry.saved_at === 'string' && entry.saved_at ? entry.saved_at : new Date().toISOString()
    };
  }

  function formatSavedText(bookmarks, origin) {
    const base = typeof origin === 'string' && origin ? origin.replace(/\/$/, '') : 'https://cyrusalcala.com';
    const list = Array.isArray(bookmarks) ? bookmarks : [];
    if (list.length === 0) return 'No saved resources.';
    return list
      .map(function (b, idx) {
        return String(idx + 1) + '. ' + b.title + ' — ' + base + '/freebies/r/' + encodeURIComponent(b.slug) + '/';
      })
      .join('\n');
  }

  function computeReturningDiff(lastSeenRaw, currentVersion) {
    const curr = Number.isInteger(currentVersion) ? currentVersion : 0;
    if (!lastSeenRaw) {
      return { changed: false, fromVersion: null, toVersion: curr };
    }
    let parsed = lastSeenRaw;
    if (typeof lastSeenRaw === 'string') {
      try {
        parsed = JSON.parse(lastSeenRaw);
      } catch (_) {
        return { changed: false, fromVersion: null, toVersion: curr };
      }
    }
    if (!parsed || typeof parsed !== 'object' || !Number.isInteger(parsed.catalog_version)) {
      return { changed: false, fromVersion: null, toVersion: curr };
    }
    if (curr > parsed.catalog_version) {
      return { changed: true, fromVersion: parsed.catalog_version, toVersion: curr };
    }
    return { changed: false, fromVersion: parsed.catalog_version, toVersion: curr };
  }

  /* ========================================================================
     Browser Runtime Initialization (DOM)
     ======================================================================== */

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeStorage(key) {
    try {
      window.localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function getSavedBookmarks() {
    const raw = readStorage(SAVED_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const out = [];
      const seen = new Set();
      for (let i = 0; i < parsed.length; i += 1) {
        const norm = normalizeBookmark(parsed[i]);
        if (norm && !seen.has(norm.id)) {
          seen.add(norm.id);
          out.push(norm);
        }
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function setSavedBookmarks(list) {
    writeStorage(SAVED_KEY, JSON.stringify(list));
  }

  function getAccessToneClass(accessClass) {
    if (accessClass === 'osi_open_source' || accessClass === 'free_hosted_no_expiry' || accessClass === 'genuinely_free_membership') {
      return 'river-badge-free';
    }
    if (accessClass === 'free_trial' || accessClass === 'free_credits_expiring' || accessClass === 'time_limited_event' || accessClass === 'application_gated_free') {
      return 'river-badge-limited';
    }
    return 'river-badge-info';
  }

  function getFallbackAssetForItem(item) {
    const type = item.resource_type || 'tool';
    const cats = Array.isArray(item.categories) ? item.categories : [];
    const tags = Array.isArray(item.tags) ? item.tags : [];
    const hasVideo = cats.concat(tags).some(function (t) {
      return /video|film|cinema|storyboard|motion/i.test(String(t));
    });
    if (hasVideo && (type === 'workflow' || type === 'public_creator_resource' || type === 'tool')) {
      return '/freebies/assets/fallback-video.svg';
    }
    if (type === 'repo' || type === 'model') return '/freebies/assets/fallback-repo.svg';
    if (type === 'public_course' || type === 'free_guide' || type === 'free_certification_opportunity' || type === 'professional_pathway' || type === 'tutorial') {
      return '/freebies/assets/fallback-course.svg';
    }
    if (type === 'free_community' || type === 'public_webinar_event') return '/freebies/assets/fallback-community.svg';
    if (type === 'prompt' || type === 'template') return '/freebies/assets/fallback-prompt.svg';
    return '/freebies/assets/fallback-tool.svg';
  }

  function formatHumanDate(iso) {
    if (typeof iso !== 'string' || !iso) return null;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const d = new Date(ms);
    return {
      iso: d.toISOString().slice(0, 10),
      human: months[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear()
    };
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function buildResourceCardElement(item, savedIds) {
    const slug = SLUG_RE.test(item.slug || '') ? item.slug : '';
    const detailHref = '/freebies/r/' + encodeURIComponent(slug) + '/';
    const originalHref = safeClientHref(item.canonical_url, '#');
    const contribHref = safeClientHref(item.contributor && item.contributor.url, '#');
    const shareUrl = 'https://cyrusalcala.com' + detailHref;

    const article = makeEl('article', 'river-card');
    article.setAttribute('data-resource-id', item.stable_id || '');
    article.setAttribute('data-resource-slug', slug);

    const head = makeEl('div', 'river-card-head');
    const thumb = makeEl('img', 'river-card-thumb');
    thumb.src = getFallbackAssetForItem(item);
    thumb.alt = '';
    thumb.width = 120;
    thumb.height = 96;
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    head.appendChild(thumb);

    const heading = makeEl('div', 'river-card-heading');
    const badges = makeEl('div', 'river-card-badges');
    const accessClass = item.access_class || 'unknown';
    const accessLabel = Object.hasOwn(ACCESS_LABELS, accessClass) ? ACCESS_LABELS[accessClass] : accessClass;
    const typeLabel = Object.hasOwn(RESOURCE_TYPE_LABELS, item.resource_type) ? RESOURCE_TYPE_LABELS[item.resource_type] : (item.resource_type || 'Resource');
    badges.appendChild(makeEl('span', 'river-badge ' + getAccessToneClass(accessClass), accessLabel));
    badges.appendChild(makeEl('span', 'river-badge river-badge-neutral', typeLabel));
    heading.appendChild(badges);

    const titleH3 = makeEl('h3', 'river-card-title');
    const titleLink = makeEl('a', '', item.title || 'Untitled');
    titleLink.href = detailHref;
    titleH3.appendChild(titleLink);
    heading.appendChild(titleH3);

    const contribP = makeEl('p', 'river-card-contrib', 'By ');
    const contribLink = makeEl('a', '', (item.contributor && item.contributor.name) || 'Unknown');
    contribLink.href = contribHref;
    contribLink.target = '_blank';
    contribLink.rel = 'noopener noreferrer';
    contribP.appendChild(contribLink);
    heading.appendChild(contribP);

    head.appendChild(heading);
    article.appendChild(head);

    const meta = makeEl('div', 'river-card-meta');
    const termsParts = [];
    if (item.registration_required === true || item.account_required === true) {
      termsParts.push('External account required');
    } else if (item.registration_required === false && item.account_required === false) {
      termsParts.push('No account required');
    }
    const accessLimit = item.access_limits || item.free_portion;
    const showLimitsBeforeAction = accessClass === 'free_trial';
    if (showLimitsBeforeAction && accessLimit) termsParts.push(accessLimit);
    if (termsParts.length > 0) {
      meta.appendChild(makeEl('span', 'river-card-terms', termsParts.join(' · ')));
    }
    if (item.github_stars !== null && item.github_stars !== undefined) {
      meta.appendChild(makeEl('span', 'river-card-stars', 'GitHub stars: ' + Number(item.github_stars).toLocaleString('en-US')));
    }
    if (meta.childElementCount) article.appendChild(meta);

    const dateMeta = makeEl('div', 'river-card-meta');
    const verDate = formatHumanDate(item.last_verified_at);
    if (verDate) {
      const verSpan = makeEl('span', 'river-card-verified', 'Verified ');
      const timeEl = makeEl('time', '', verDate.human);
      timeEl.setAttribute('datetime', verDate.iso);
      verSpan.appendChild(timeEl);
      dateMeta.appendChild(verSpan);
    }

    const actions = makeEl('div', 'river-card-actions');
    const origBtn = makeEl('a', 'river-btn river-btn-primary', 'Open original ');
    origBtn.href = originalHref;
    origBtn.target = '_blank';
    origBtn.rel = 'noopener noreferrer';
    const arrow = makeEl('span', '', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    origBtn.appendChild(arrow);
    actions.appendChild(origBtn);

    const detBtn = makeEl('a', 'river-btn river-btn-secondary', 'Details');
    detBtn.href = detailHref;
    actions.appendChild(detBtn);

    const isSaved = savedIds.has(item.stable_id);
    const saveBtn = makeEl('button', 'river-btn river-btn-ghost', isSaved ? 'Saved' : 'Save');
    saveBtn.type = 'button';
    saveBtn.setAttribute('data-save-id', item.stable_id || '');
    saveBtn.setAttribute('data-save-slug', slug);
    saveBtn.setAttribute('data-save-title', item.title || '');
    saveBtn.setAttribute('aria-pressed', isSaved ? 'true' : 'false');
    actions.appendChild(saveBtn);

    const shareBtn = makeEl('button', 'river-btn river-btn-ghost', 'Share');
    shareBtn.type = 'button';
    shareBtn.setAttribute('data-share-url', shareUrl);
    shareBtn.setAttribute('data-share-title', item.title || '');
    actions.appendChild(shareBtn);

    article.appendChild(actions);
    if (!showLimitsBeforeAction && accessLimit) article.appendChild(makeEl('p', 'river-card-summary', accessLimit));
    article.appendChild(makeEl('p', 'river-card-summary', item.summary || ''));
    if (verDate) article.appendChild(dateMeta);
    return article;
  }

  function syncSaveButtons() {
    const savedIds = new Set(getSavedBookmarks().map(function (b) { return b.id; }));
    const buttons = document.querySelectorAll('[data-save-id]');
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const id = btn.getAttribute('data-save-id') || '';
      const active = savedIds.has(id);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.textContent = active ? 'Saved' : 'Save';
    }
  }

  function renderSavedListPage() {
    const listEl = document.getElementById('river-saved-list');
    if (!listEl) return;
    const bookmarks = getSavedBookmarks();
    listEl.textContent = '';

    if (bookmarks.length === 0) {
      const box = makeEl('div', 'river-quiet-box');
      box.appendChild(makeEl('h2', '', 'No saved resources yet'));
      box.appendChild(makeEl('p', '', 'Click Save on any resource card or detail page to store bookmarks locally in this browser.'));
      const actions = makeEl('div', 'river-quiet-actions');
      const link = makeEl('a', 'river-btn river-btn-primary', 'Browse Full Catalog');
      link.href = '/freebies/catalog/';
      actions.appendChild(link);
      box.appendChild(actions);
      listEl.appendChild(box);
      return;
    }

    for (let i = 0; i < bookmarks.length; i += 1) {
      const b = bookmarks[i];
      const row = makeEl('article', 'river-saved-item');
      const info = makeEl('div', '');
      const titleLink = makeEl('a', 'river-saved-title', b.title);
      titleLink.href = '/freebies/r/' + encodeURIComponent(b.slug) + '/';
      info.appendChild(titleLink);
      const dt = formatHumanDate(b.saved_at);
      if (dt) {
        info.appendChild(makeEl('p', 'river-saved-meta', 'Saved ' + dt.human));
      }
      row.appendChild(info);

      const actions = makeEl('div', 'river-card-actions');
      const openLink = makeEl('a', 'river-btn river-btn-secondary', 'Open details');
      openLink.href = '/freebies/r/' + encodeURIComponent(b.slug) + '/';
      actions.appendChild(openLink);

      const rmBtn = makeEl('button', 'river-btn river-btn-ghost', 'Remove');
      rmBtn.type = 'button';
      rmBtn.setAttribute('data-remove-saved-id', b.id);
      actions.appendChild(rmBtn);
      row.appendChild(actions);
      listEl.appendChild(row);
    }
  }

  function triggerBlobDownload(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return true;
    } catch (_) {
      return false;
    }
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () {
        return legacyTextareaCopy(text);
      });
    }
    return Promise.resolve(legacyTextareaCopy(text));
  }

  function legacyTextareaCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function announceShareStatus(triggerEl, message) {
    const scope = triggerEl.closest('.river-detail-actions, .river-page-header, .river-card, main') || document;
    let statusEl = scope.querySelector('[data-river-share-status]');
    if (!statusEl) {
      statusEl = document.getElementById('river-catalog-live');
    }
    if (!statusEl) {
      statusEl = makeEl('span', 'river-share-status', '');
      statusEl.setAttribute('data-river-share-status', '');
      statusEl.setAttribute('aria-live', 'polite');
      if (triggerEl.parentElement) {
        triggerEl.parentElement.appendChild(statusEl);
      }
    }
    statusEl.textContent = message;
  }

  function initMotionToggle() {
    const toggleBtn = document.getElementById('river-motion-toggle');
    const heroEl = document.querySelector('.river-hero');
    const mql = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    let reducedMotion = mql ? mql.matches : false;
    let userPaused = readStorage(MOTION_KEY) === '1';
    let offscreenPaused = false;
    let tabHiddenPaused = Boolean(document.hidden);

    function applyMotionState() {
      const paused = userPaused || reducedMotion || offscreenPaused || tabHiddenPaused;
      if (paused) {
        document.body.classList.add('river-motion-paused');
      } else {
        document.body.classList.remove('river-motion-paused');
      }
      if (toggleBtn) {
        const userStopped = userPaused || reducedMotion;
        toggleBtn.setAttribute('aria-pressed', userStopped ? 'true' : 'false');
        toggleBtn.disabled = reducedMotion;
        toggleBtn.textContent = reducedMotion ? 'River motion reduced by device' : (userPaused ? 'Resume river motion' : 'Pause river motion');
      }
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        userPaused = !userPaused;
        writeStorage(MOTION_KEY, userPaused ? '1' : '0');
        applyMotionState();
      });
    }

    if (mql && typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', function (e) {
        reducedMotion = e.matches;
        applyMotionState();
      });
    }

    if (heroEl && typeof window.IntersectionObserver === 'function') {
      const io = new IntersectionObserver(function (entries) {
        for (let i = 0; i < entries.length; i += 1) {
          if (entries[i].target === heroEl) {
            offscreenPaused = !entries[i].isIntersecting;
            applyMotionState();
          }
        }
      }, { threshold: 0.05 });
      io.observe(heroEl);
    }

    document.addEventListener('visibilitychange', function () {
      tabHiddenPaused = Boolean(document.hidden);
      applyMotionState();
    });

    applyMotionState();
  }

  function initCatalog() {
    const dataEl = document.getElementById('river-catalog-data');
    const form = document.getElementById('river-catalog-form');
    const resultsEl = document.getElementById('river-catalog-results');
    if (!dataEl || !form || !resultsEl) return;

    let catalogItems = [];
    let synonymsMap = Object.create(null);
    try {
      const parsed = JSON.parse(dataEl.textContent || '[]');
      if (Array.isArray(parsed)) catalogItems = parsed;
    } catch (_) {
      catalogItems = [];
    }
    const synEl = document.getElementById('river-synonyms-data');
    if (synEl) {
      try {
        synonymsMap = normalizeSynonyms(JSON.parse(synEl.textContent || '{}'));
      } catch (_) {
        synonymsMap = Object.create(null);
      }
    }

    const searchInput = document.getElementById('river-catalog-search');
    const journeySelect = document.getElementById('river-filter-journey');
    const typeSelect = document.getElementById('river-filter-type');
    const accessSelect = document.getElementById('river-filter-access');
    const levelSelect = document.getElementById('river-filter-level');
    const deviceSelect = document.getElementById('river-filter-device');
    const effortSelect = document.getElementById('river-filter-effort');
    const sortSelect = document.getElementById('river-filter-sort');
    const trialsCheckbox = document.getElementById('river-filter-trials');
    const noAccountCheckbox = document.getElementById('river-filter-no-account');
    const noCodeCheckbox = document.getElementById('river-filter-no-code');
    const commercialCheckbox = document.getElementById('river-filter-commercial');
    const localCheckbox = document.getElementById('river-filter-local');
    const viewToggleBtn = form.querySelector('[data-river-view-toggle]');
    const filterDisclosure = form.querySelector('.river-filter-disclosure');
    const filterCount = form.querySelector('[data-river-filter-count]');
    const catalogReset = document.querySelector('[data-river-catalog-reset]');
    const countEl = document.getElementById('river-catalog-count');
    const liveEl = document.getElementById('river-catalog-live');
    const emptyEl = document.getElementById('river-catalog-empty');
    const paginationEl = document.getElementById('river-catalog-pagination');
    const indexStatus = document.querySelector('[data-river-index-status]');
    const catalogVersion = Number(document.querySelector('[data-river-update-slot]')?.dataset.catalogVersion);

    let state = parseCatalogQuery(window.location.search);

    function syncControlsFromState() {
      if (searchInput) searchInput.value = state.q;
      if (journeySelect) journeySelect.value = state.journey;
      if (typeSelect) typeSelect.value = state.type;
      if (accessSelect) accessSelect.value = state.access;
      if (levelSelect) levelSelect.value = state.level;
      if (deviceSelect) deviceSelect.value = state.device;
      if (effortSelect) effortSelect.value = state.effort;
      if (sortSelect) sortSelect.value = state.sort;
      if (trialsCheckbox) trialsCheckbox.checked = state.include_trials;
      if (noAccountCheckbox) noAccountCheckbox.checked = state.no_account;
      if (noCodeCheckbox) noCodeCheckbox.checked = state.no_code;
      if (commercialCheckbox) commercialCheckbox.checked = state.commercial;
      if (localCheckbox) localCheckbox.checked = state.local;
      if (viewToggleBtn) {
        const isCompact = state.view === 'compact';
        viewToggleBtn.setAttribute('aria-pressed', isCompact ? 'true' : 'false');
      }
      if (state.view === 'compact') {
        resultsEl.classList.add('is-compact');
      } else {
        resultsEl.classList.remove('is-compact');
      }
    }

    function readStateFromControls(resetPage) {
      state = {
        q: searchInput ? searchInput.value.trim().slice(0, 200) : '',
        journey: journeySelect ? journeySelect.value : '',
        type: typeSelect ? typeSelect.value : '',
        access: accessSelect ? accessSelect.value : '',
        level: levelSelect ? levelSelect.value : '',
        device: deviceSelect ? normalizeDeviceFilter(deviceSelect.value) : '',
        effort: effortSelect ? effortSelect.value : '',
        sort: sortSelect && VALID_SORTS.has(sortSelect.value) ? sortSelect.value : 'latest',
        include_trials: Boolean(trialsCheckbox && trialsCheckbox.checked),
        no_account: Boolean(noAccountCheckbox && noAccountCheckbox.checked),
        no_code: Boolean(noCodeCheckbox && noCodeCheckbox.checked),
        commercial: Boolean(commercialCheckbox && commercialCheckbox.checked),
        local: Boolean(localCheckbox && localCheckbox.checked),
        view: state.view === 'compact' ? 'compact' : 'cards',
        page: resetPage ? 1 : state.page
      };
    }

    function renderPagination(paged) {
      if (!paginationEl) return;
      paginationEl.textContent = '';
      if (paged.totalPages <= 1) {
        paginationEl.setAttribute('hidden', '');
        return;
      }
      paginationEl.removeAttribute('hidden');

      const prevBtn = makeEl('button', 'river-btn river-btn-secondary', 'Previous');
      prevBtn.type = 'button';
      prevBtn.disabled = paged.currentPage <= 1;
      prevBtn.setAttribute('data-river-page', String(paged.currentPage - 1));
      paginationEl.appendChild(prevBtn);

      for (let p = 1; p <= paged.totalPages; p += 1) {
        if (paged.totalPages > 7 && p !== 1 && p !== paged.totalPages && Math.abs(p - paged.currentPage) > 2) {
          if (p === 2 || p === paged.totalPages - 1) {
            paginationEl.appendChild(makeEl('span', 'river-pagination-info', '…'));
          }
          continue;
        }
        const pBtn = makeEl('button', p === paged.currentPage ? 'river-btn river-btn-primary' : 'river-btn river-btn-ghost', String(p));
        pBtn.type = 'button';
        pBtn.setAttribute('data-river-page', String(p));
        if (p === paged.currentPage) pBtn.setAttribute('aria-current', 'page');
        paginationEl.appendChild(pBtn);
      }

      paginationEl.appendChild(makeEl('span', 'river-pagination-info', 'Page ' + paged.currentPage + ' of ' + paged.totalPages));

      const nextBtn = makeEl('button', 'river-btn river-btn-secondary', 'Next');
      nextBtn.type = 'button';
      nextBtn.disabled = paged.currentPage >= paged.totalPages;
      nextBtn.setAttribute('data-river-page', String(paged.currentPage + 1));
      paginationEl.appendChild(nextBtn);
    }

    function applyAndRender(syncUrl) {
      if (filterCount) {
        const activeCount = [
          state.journey, state.type, state.access, state.level, state.device, state.effort,
          state.sort !== 'latest', state.include_trials, state.no_account,
          state.no_code, state.commercial, state.local
        ].filter(Boolean).length;
        filterCount.textContent = activeCount ? ' (' + activeCount + ' active)' : '';
        if (catalogReset) catalogReset.hidden = !activeCount && !state.q && state.view !== 'compact';
      }
      const filtered = filterCatalogItems(catalogItems, state, synonymsMap);
      const sorted = state.q && state.sort === 'latest' ? filtered : sortCatalogItems(filtered, state.sort);
      const paged = paginateItems(sorted, state.page, PAGE_SIZE);
      state.page = paged.currentPage;

      if (syncUrl && window.history && typeof window.history.replaceState === 'function') {
        const nextQs = serializeCatalogQuery(state);
        const nextUrl = window.location.pathname + nextQs;
        window.history.replaceState(null, '', nextUrl);
      }

      const savedIds = new Set(getSavedBookmarks().map(function (b) { return b.id; }));
      resultsEl.textContent = '';
      for (let i = 0; i < paged.items.length; i += 1) {
        const row = document.createElement('li');
        row.appendChild(buildResourceCardElement(paged.items[i], savedIds));
        resultsEl.appendChild(row);
      }

      if (emptyEl) {
        if (paged.totalItems === 0) emptyEl.removeAttribute('hidden');
        else emptyEl.setAttribute('hidden', '');
      }

      const countMsg = 'Showing ' + paged.items.length + ' of ' + paged.totalItems + ' verified resources';
      if (countEl) countEl.textContent = countMsg;
      if (liveEl) liveEl.textContent = countMsg;

      renderPagination(paged);
    }

    let searchTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          readStateFromControls(true);
          applyAndRender(true);
        }, 150);
      });
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearTimeout(searchTimer);
      readStateFromControls(true);
      applyAndRender(true);
      if (e.submitter?.hasAttribute('data-river-show-results') && filterDisclosure) {
        filterDisclosure.open = false;
        countEl?.focus();
      }
    });

    const changeControls = [
      journeySelect, typeSelect, accessSelect, levelSelect, deviceSelect, effortSelect,
      sortSelect, trialsCheckbox, noAccountCheckbox, noCodeCheckbox, commercialCheckbox, localCheckbox
    ];
    for (let i = 0; i < changeControls.length; i += 1) {
      const ctrl = changeControls[i];
      if (ctrl) {
        ctrl.addEventListener('change', function () {
          readStateFromControls(true);
          applyAndRender(true);
        });
      }
    }

    if (viewToggleBtn) {
      viewToggleBtn.addEventListener('click', function () {
        state.view = state.view === 'compact' ? 'cards' : 'compact';
        syncControlsFromState();
        applyAndRender(true);
      });
    }

    const resetBtns = document.querySelectorAll('[data-river-reset]');
    for (let i = 0; i < resetBtns.length; i += 1) {
      resetBtns[i].addEventListener('click', function () {
        state = parseCatalogQuery('');
        syncControlsFromState();
        applyAndRender(true);
        if (searchInput) searchInput.focus();
      });
    }

    if (paginationEl) {
      paginationEl.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-river-page]');
        if (!btn || btn.disabled) return;
        const targetPage = Number.parseInt(btn.getAttribute('data-river-page') || '1', 10);
        if (!Number.isInteger(targetPage) || targetPage < 1) return;
        state.page = targetPage;
        applyAndRender(true);
        if (countEl && typeof countEl.scrollIntoView === 'function') {
          countEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }

    window.addEventListener('popstate', function () {
      state = parseCatalogQuery(window.location.search);
      syncControlsFromState();
      applyAndRender(false);
    });

    syncControlsFromState();
    // Leave the prerendered cards in place while the full static index loads.
    fetch('/freebies/data/catalog.json', { signal: AbortSignal.timeout(10000) })
      .then(function (response) {
        if (!response.ok) throw new Error('Catalog index unavailable');
        return response.json();
      })
      .then(function (index) {
        if (!index || index.catalog_version !== catalogVersion || !Array.isArray(index.resources)) {
          throw new Error('Catalog index does not match this page');
        }
        catalogItems = index.resources;
        applyAndRender(false);
      })
      .catch(function () {
        if (indexStatus) {
          indexStatus.textContent = 'Full search is unavailable. You can still browse the first page of the verified catalog.';
          indexStatus.hidden = false;
        }
      });
  }

  function initReturningAndPolling() {
    const updateSlot = document.querySelector('[data-river-update-slot]');
    const returningSlot = document.querySelector('[data-river-returning-slot]');
    const healthSlot = document.querySelector('[data-river-health-slot]');
    if (!updateSlot && !returningSlot) return;

    const rawVer = updateSlot ? updateSlot.getAttribute('data-catalog-version') : '0';
    const currentVersion = Number.parseInt(rawVer || '0', 10);

    if (returningSlot) {
      const rawLastSeen = readStorage(LAST_SEEN_KEY);
      const diff = computeReturningDiff(rawLastSeen, currentVersion);
      if (diff.changed) {
        const notice = makeEl('div', 'river-live-notice river-returning-notice');
        const msgLink = makeEl('a', 'river-text-link', 'What changed since your last visit (v' + diff.fromVersion + ' → v' + diff.toVersion + ')');
        msgLink.href = '/freebies/latest/';
        notice.appendChild(msgLink);

        const savedImpactEl = makeEl('span', 'river-saved-impact-hint', '');
        notice.appendChild(savedImpactEl);

        const ackBtn = makeEl('button', 'river-btn river-btn-secondary', 'Mark changes seen');
        ackBtn.type = 'button';
        ackBtn.addEventListener('click', function () {
          if (Number.isInteger(currentVersion)) {
            writeStorage(LAST_SEEN_KEY, JSON.stringify({ catalog_version: currentVersion, seen_at: new Date().toISOString() }));
          }
          returningSlot.textContent = '';
        });
        notice.appendChild(ackBtn);

        const resetBtn = makeEl('button', 'river-btn river-btn-ghost', 'Reset cursor');
        resetBtn.type = 'button';
        resetBtn.addEventListener('click', function () {
          removeStorage(LAST_SEEN_KEY);
          returningSlot.textContent = '';
        });
        notice.appendChild(resetBtn);

        returningSlot.appendChild(notice);

        const savedBookmarks = getSavedBookmarks();
        if (savedBookmarks.length > 0 && typeof window.fetch === 'function') {
          const savedIds = new Set(savedBookmarks.map(function (b) { return b.id; }));
          const savedSlugs = new Set(savedBookmarks.map(function (b) { return b.slug; }));
          window.fetch('/freebies/data/changes.json', { signal: AbortSignal.timeout(8000) })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (doc) {
              if (!doc || !Array.isArray(doc.events)) return;
              const hits = doc.events.filter(function (ev) {
                const verOk = !Number.isInteger(ev.catalog_version) || ev.catalog_version > diff.fromVersion;
                return verOk && (savedIds.has(ev.stable_id) || savedSlugs.has(ev.slug));
              });
              if (hits.length > 0) {
                const titles = hits.map(function (h) { return h.title; }).join(', ');
                savedImpactEl.textContent = '';
                const impactLink = makeEl('a', 'river-text-link river-impact-alert', 'Saved tool alert (' + hits.length + '): ' + titles + ' changed — review impact');
                impactLink.href = '/freebies/signal/#saved-impact';
                savedImpactEl.appendChild(impactLink);
              }
            })
            .catch(function () { /* keep cursor untouched on failed fetch */ });
        }
      } else if (!rawLastSeen && Number.isInteger(currentVersion) && currentVersion > 0) {
        writeStorage(LAST_SEEN_KEY, JSON.stringify({ catalog_version: currentVersion, seen_at: new Date().toISOString() }));
      }
    }

    if (!updateSlot || typeof window.fetch !== 'function') return;
    document.body.appendChild(updateSlot);

    let pollTimer = null;
    let errorCount = 0;
    let lastEtag = '';
    let checking = false;

    function renderHealth(status) {
      if (!healthSlot || healthSlot.dataset.status === status) return;
      healthSlot.dataset.status = status;
      healthSlot.replaceChildren();
      const messages = {
        stale: 'Catalog snapshot is stale. Showing the last verified resources.',
        paused: 'Catalog refresh is paused. Showing the last verified snapshot.',
        degraded: 'Catalog refresh is degraded. Showing the last verified snapshot.',
        unavailable: 'Update check unavailable. You can keep using the last verified catalog.'
      };
      if (!Object.hasOwn(messages, status)) return;
      const notice = makeEl('div', 'river-live-notice');
      notice.appendChild(makeEl('span', '', messages[status]));
      if (status === 'unavailable') {
        const retry = makeEl('button', 'river-btn river-btn-secondary', 'Retry update check');
        retry.type = 'button';
        retry.addEventListener('click', checkVersion);
        notice.appendChild(retry);
      }
      healthSlot.appendChild(notice);
    }

    function renderUpdateBanner(remoteVersion) {
      if (updateSlot.querySelector('[data-river-refresh-notice]')) return;
      const refreshBtn = makeEl('button', 'river-btn river-btn-primary river-refresh-button', 'New discoveries available');
      refreshBtn.type = 'button';
      refreshBtn.setAttribute('data-river-refresh-notice', String(remoteVersion));
      refreshBtn.setAttribute('aria-label', 'New discoveries available. Refresh page');
      refreshBtn.addEventListener('click', function () {
        window.location.reload();
      });
      updateSlot.appendChild(refreshBtn);
    }

    function checkVersion() {
      if (document.visibilityState !== 'visible' || checking) return;
      checking = true;
      clearTimeout(pollTimer);
      const headers = {};
      if (lastEtag) headers['If-None-Match'] = lastEtag;

      window.fetch('/freebies/data/version.json', {
        cache: 'no-cache', headers, signal: AbortSignal.timeout(10000)
      })
        .then(function (res) {
          if (res.status === 304) {
            errorCount = 0;
            return null;
          }
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json().then(function (payload) {
            if (!payload || !Number.isInteger(payload.catalog_version) ||
                !['ok', 'stale', 'paused', 'degraded'].includes(payload.pipeline_status)) {
              throw new Error('Invalid version metadata');
            }
            lastEtag = res.headers.get('etag') || '';
            return payload;
          });
        })
        .then(function (payload) {
          if (!payload) return;
          errorCount = 0;
          renderHealth(payload.pipeline_status);
          if (shouldShowUpdateNotice(currentVersion, payload)) {
            renderUpdateBanner(payload.catalog_version);
          } else {
            updateSlot.replaceChildren();
          }
        })
        .catch(function () {
          errorCount += 1;
          lastEtag = '';
          renderHealth('unavailable');
        })
        .finally(function () {
          checking = false;
          scheduleNextPoll();
        });
    }

    function scheduleNextPoll() {
      clearTimeout(pollTimer);
      if (document.visibilityState !== 'visible' || isLiteMode()) return;
      pollTimer = setTimeout(checkVersion, computeNextPollDelayMs(errorCount));
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && !isLiteMode()) {
        clearTimeout(pollTimer);
        checkVersion();
      } else {
        clearTimeout(pollTimer);
      }
    });

    if (!isLiteMode()) checkVersion();
  }

  function detectSaveData() {
    if (typeof navigator === 'undefined') return false;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    return conn.saveData === true || /^(slow-2g|2g)$/i.test(String(conn.effectiveType || ''));
  }

  function isLiteMode() {
    if (typeof window === 'undefined') return false;
    const stored = readStorage(LITE_KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
    return detectSaveData();
  }

  function initLiteToggle() {
    const btns = document.querySelectorAll('[data-river-lite-toggle]');
    function applyLiteState() {
      const lite = isLiteMode();
      if (lite) {
        document.body.classList.add('river-lite-mode');
      } else {
        document.body.classList.remove('river-lite-mode');
      }
      for (let i = 0; i < btns.length; i += 1) {
        btns[i].setAttribute('aria-pressed', lite ? 'true' : 'false');
        btns[i].textContent = lite ? 'Data-saver mode: On' : 'Data-saver mode: Off';
      }
    }
    for (let i = 0; i < btns.length; i += 1) {
      btns[i].addEventListener('click', function () {
        const next = !isLiteMode();
        writeStorage(LITE_KEY, next ? '1' : '0');
        applyLiteState();
      });
    }
    applyLiteState();
  }

  function initDelegatedInteractions() {
    document.addEventListener('click', function (e) {
      const saveBtn = e.target.closest('[data-save-id]');
      if (saveBtn) {
        const id = saveBtn.getAttribute('data-save-id') || '';
        const slug = saveBtn.getAttribute('data-save-slug') || '';
        const title = saveBtn.getAttribute('data-save-title') || '';
        const bookmarks = getSavedBookmarks();
        const existsIdx = bookmarks.findIndex(function (b) { return b.id === id; });
        if (existsIdx >= 0) {
          bookmarks.splice(existsIdx, 1);
        } else {
          const item = normalizeBookmark({ id, slug, title, saved_at: new Date().toISOString() });
          if (item) bookmarks.unshift(item);
        }
        setSavedBookmarks(bookmarks);
        syncSaveButtons();
        renderSavedListPage();
        return;
      }

      const removeBtn = e.target.closest('[data-remove-saved-id]');
      if (removeBtn) {
        const id = removeBtn.getAttribute('data-remove-saved-id') || '';
        const next = getSavedBookmarks().filter(function (b) { return b.id !== id; });
        setSavedBookmarks(next);
        syncSaveButtons();
        renderSavedListPage();
        const statusEl = document.getElementById('river-saved-status');
        if (statusEl) statusEl.textContent = 'Bookmark removed.';
        return;
      }

      const copyTextBtn = e.target.closest('[data-copy-text]');
      if (copyTextBtn) {
        const text = copyTextBtn.getAttribute('data-copy-text') || '';
        const okLabel = copyTextBtn.getAttribute('data-copy-label') || 'Copied to clipboard.';
        copyTextToClipboard(text).then(function (ok) {
          announceShareStatus(copyTextBtn, ok ? okLabel : 'Could not access clipboard. Value: ' + text);
        });
        return;
      }

      const shareBtn = e.target.closest('[data-share-url]');
      if (shareBtn) {
        const rawUrl = shareBtn.getAttribute('data-share-url') || '';
        const shareTitle = shareBtn.getAttribute('data-share-title') || document.title;
        const safeUrl = safeClientHref(rawUrl, window.location.href);
        function copyShareLink() {
          copyTextToClipboard(safeUrl).then(function (ok) {
            announceShareStatus(shareBtn, ok ? 'Link copied to clipboard.' : 'Could not copy the link. Use this URL: ' + safeUrl);
          });
        }
        if (typeof navigator.share === 'function') {
          navigator.share({ title: shareTitle, url: safeUrl })
            .then(function () {
              announceShareStatus(shareBtn, 'Shared.');
            })
            .catch(function (err) {
              if (err && err.name === 'AbortError') return;
              copyShareLink();
            });
        } else {
          copyShareLink();
        }
        return;
      }

      const copyPromptBtn = e.target.closest('[data-copy-prompt]');
      if (copyPromptBtn) {
        const text = copyPromptBtn.getAttribute('data-copy-prompt') || '';
        const panel = copyPromptBtn.closest('.river-prompt-panel');
        const statusEl = panel ? panel.querySelector('[data-copy-status]') : null;
        copyTextToClipboard(text).then(function (ok) {
          if (statusEl) {
            statusEl.textContent = ok ? 'Prompt copied to clipboard.' : 'Could not access clipboard — copy manually from code block.';
          }
        });
      }
    });

    const exportJsonBtn = document.querySelector('[data-river-export-json]');
    if (exportJsonBtn) {
      exportJsonBtn.addEventListener('click', function () {
        const list = getSavedBookmarks();
        const statusEl = document.getElementById('river-saved-status');
        if (list.length === 0) {
          if (statusEl) statusEl.textContent = 'No saved resources to export.';
          return;
        }
        triggerBlobDownload('ai-freebies-river-saved.json', JSON.stringify(list, null, 2) + '\n', 'application/json');
        if (statusEl) statusEl.textContent = 'Exported ' + list.length + ' saved bookmarks as JSON.';
      });
    }

    const exportTxtBtn = document.querySelector('[data-river-export-txt]');
    if (exportTxtBtn) {
      exportTxtBtn.addEventListener('click', function () {
        const list = getSavedBookmarks();
        const statusEl = document.getElementById('river-saved-status');
        if (list.length === 0) {
          if (statusEl) statusEl.textContent = 'No saved resources to export.';
          return;
        }
        triggerBlobDownload('ai-freebies-river-saved.txt', formatSavedText(list, window.location.origin) + '\n', 'text/plain;charset=utf-8');
        if (statusEl) statusEl.textContent = 'Exported ' + list.length + ' saved bookmarks as plain text.';
      });
    }

    const clearSavedBtn = document.querySelector('[data-river-clear-saved]');
    if (clearSavedBtn) {
      clearSavedBtn.addEventListener('click', function () {
        removeStorage(SAVED_KEY);
        syncSaveButtons();
        renderSavedListPage();
        const statusEl = document.getElementById('river-saved-status');
        if (statusEl) statusEl.textContent = 'Cleared all locally saved bookmarks.';
      });
    }
  }

  function initAlternativesSearch() {
    const input = document.querySelector('[data-alt-search]');
    if (!input) return;
    const entries = Array.prototype.slice.call(document.querySelectorAll('[data-alt-entry]'));
    const status = document.querySelector('[data-alt-status]');
    const empty = document.querySelector('[data-alt-empty]');
    function apply() {
      const q = input.value.trim().toLowerCase().slice(0, 100);
      const words = q.split(/\s+/).filter(Boolean);
      let shown = 0;
      entries.forEach(function (el) {
        const terms = el.getAttribute('data-alt-terms') || '';
        const hit = words.every(function (w) { return terms.indexOf(w) !== -1; });
        el.hidden = !hit;
        if (hit) shown += 1;
      });
      if (status) status.textContent = shown + ' of ' + entries.length + ' paid tools shown.';
      if (empty) empty.hidden = shown !== 0;
    }
    input.addEventListener('input', apply);
  }

  function initChangeWindowTabs() {
    const groups = document.querySelectorAll('[data-change-window-group]');
    for (let g = 0; g < groups.length; g += 1) {
      const group = groups[g];
      const section = group.closest('section') || group.parentElement;
      if (!section) continue;
      const list = section.querySelector('[data-change-feed-list]');
      const emptyMsg = section.querySelector('[data-change-empty-msg]');
      if (!list) continue;
      const items = Array.prototype.slice.call(list.querySelectorAll('[data-changed-at]'));
      const buttons = Array.prototype.slice.call(group.querySelectorAll('[data-change-window]'));
      const lastCheckedIso = group.getAttribute('data-last-checked') || '';
      const lastCheckedMs = Date.parse(lastCheckedIso);

      function applyWindow(win) {
        const nowMs = Date.now();
        const horizonMs = win === '24h' ? 86400000 : (win === '7d' ? 7 * 86400000 : (win === '30d' ? 30 * 86400000 : Infinity));
        let shown = 0;
        for (let i = 0; i < items.length; i += 1) {
          const ts = Date.parse(items[i].getAttribute('data-changed-at') || '');
          const match = horizonMs === Infinity || (Number.isFinite(ts) && (nowMs - ts) <= horizonMs);
          items[i].hidden = !match;
          if (match) shown += 1;
        }
        for (let b = 0; b < buttons.length; b += 1) {
          buttons[b].setAttribute('aria-pressed', buttons[b].getAttribute('data-change-window') === win ? 'true' : 'false');
        }
        if (emptyMsg) {
          emptyMsg.hidden = shown > 0;
          if (shown === 0) {
            const checkAgeMs = Number.isFinite(lastCheckedMs) ? nowMs - lastCheckedMs : Infinity;
            if (win === '24h' && checkAgeMs > 86400000 && lastCheckedIso) {
              emptyMsg.textContent = 'Last completed check: ' + lastCheckedIso.slice(0, 10) + ' UTC. Switch to 30d to see the most recent verified changes.';
            } else {
              emptyMsg.textContent = 'No confirmed substantive changes in the last ' + win + '. Routine unchanged checks stay separate.';
            }
          }
        }
      }

      for (let b = 0; b < buttons.length; b += 1) {
        buttons[b].addEventListener('click', function () {
          applyWindow(this.getAttribute('data-change-window') || '30d');
        });
      }
    }
  }

  function initCorrectionForm() {
    const form = document.querySelector('[data-river-correction-form]');
    if (!form) return;
    const itemInput = form.querySelector('#corr-item');
    const reasonSelect = form.querySelector('#corr-reason');
    const noteInput = form.querySelector('#corr-note');
    const copyBtn = form.querySelector('[data-river-copy-correction]');
    const statusEl = form.querySelector('[data-river-correction-status]');

    try {
      const params = new URLSearchParams(window.location.search);
      const qItem = (params.get('item') || '').trim().slice(0, 120);
      const qReason = (params.get('reason') || '').trim().slice(0, 40);
      if (qItem && itemInput) itemInput.value = qItem;
      if (qReason && reasonSelect) {
        for (let i = 0; i < reasonSelect.options.length; i += 1) {
          if (reasonSelect.options[i].value === qReason) {
            reasonSelect.value = qReason;
            break;
          }
        }
      }
    } catch (_) { /* ignore malformed URL params */ }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        const report = [
          'AI Freebies River — Correction Report',
          'Resource: ' + ((itemInput && itemInput.value.trim()) || '(unspecified)'),
          'Reason: ' + ((reasonSelect && reasonSelect.options[reasonSelect.selectedIndex]?.text) || ''),
          'Observation: ' + ((noteInput && noteInput.value.trim()) || '(none added)'),
          'Reported at: ' + new Date().toISOString()
        ].join('\n');
        copyTextToClipboard(report).then(function (ok) {
          if (statusEl) {
            statusEl.textContent = ok
              ? 'Correction report copied. Paste it into the contact form to submit.'
              : 'Could not access clipboard. Copy manually: ' + report;
          }
        });
      });
    }
  }

  let initialized = false;
  function initRiver() {
    if (initialized || typeof document === 'undefined' || typeof window === 'undefined') return;
    initialized = true;
    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      const menu = document.querySelector('.river-mobile-nav[open], .river-home-more[open]');
      if (!menu) return;
      menu.open = false;
      menu.querySelector('summary')?.focus();
    });
    initLiteToggle();
    initMotionToggle();
    initCatalog();
    const backToCatalog = document.querySelector('[data-river-back-catalog]');
    if (backToCatalog && document.referrer) {
      const previousPage = new URL(document.referrer);
      if (previousPage.origin === window.location.origin && previousPage.pathname === '/freebies/catalog/') {
        backToCatalog.href = previousPage.pathname + previousPage.search;
      }
    }
    initAlternativesSearch();
    initChangeWindowTabs();
    initCorrectionForm();
    initDelegatedInteractions();
    syncSaveButtons();
    renderSavedListPage();
    initReturningAndPolling();
  }

  return {
    PAGE_SIZE,
    SAVED_KEY,
    LAST_SEEN_KEY,
    MOTION_KEY,
    LITE_KEY,
    detectSaveData,
    isLiteMode,
    parseCatalogQuery,
    serializeCatalogQuery,
    normalizeDeviceFilter,
    normalizeSynonyms,
    expandQueryTerms,
    filterCatalogItems,
    sortCatalogItems,
    paginateItems,
    computeNextPollDelayMs,
    shouldShowUpdateNotice,
    normalizeBookmark,
    formatSavedText,
    computeReturningDiff,
    safeClientHref,
    initRiver
  };
});
