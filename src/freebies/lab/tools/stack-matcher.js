(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./common.js'));
  } else {
    root.RiverLab = root.RiverLab || {};
    root.RiverLab.StackMatcher = factory(root.RiverLab.Common);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Common) {
  'use strict';

  var MAX_QUERY_LENGTH = 200;

  var JOURNEY_VALUES = ['all', 'learn', 'create', 'build', 'earn', 'connect'];
  var ACCESS_VALUES = ['all', 'osi_open_source', 'free_hosted', 'free_tier', 'community_course'];
  var HARDWARE_VALUES = ['all', 'phone_friendly', 'no_gpu', 'desktop_gpu'];
  var SKILL_VALUES = ['all', 'beginner', 'intermediate', 'advanced'];
  var COMMERCIAL_VALUES = ['all', 'allowed', 'noncommercial_only'];

  var ELIGIBLE_ACCESS_CLASSES = {
    osi_open_source: true,
    source_available: true,
    free_hosted_no_expiry: true,
    free_tier_limited: true,
    free_credits_expiring: true,
    free_trial: true,
    self_hosted_compute_cost: true,
    personal_noncommercial: true,
    genuinely_free_membership: true,
    free_public_with_optional_paid: true,
    application_gated_free: true,
    freemium: true,
    time_limited_event: true
  };

  var ACCESS_GROUPS = {
    osi_open_source: ['osi_open_source', 'source_available', 'self_hosted_compute_cost', 'personal_noncommercial'],
    free_hosted: ['free_hosted_no_expiry'],
    free_tier: ['free_tier_limited', 'free_credits_expiring', 'freemium'],
    community_course: ['genuinely_free_membership', 'free_public_with_optional_paid', 'application_gated_free', 'time_limited_event']
  };

  function inList(list, val) {
    return list.indexOf(val) !== -1;
  }

  function normalizeCriteria(raw) {
    var input = raw && typeof raw === 'object' ? raw : {};
    var q = typeof input.q === 'string' ? input.q.trim().slice(0, MAX_QUERY_LENGTH) : '';
    var journey = typeof input.journey === 'string' && inList(JOURNEY_VALUES, input.journey) ? input.journey : 'all';
    var access = typeof input.access === 'string' && inList(ACCESS_VALUES, input.access) ? input.access : 'all';
    var hardware = typeof input.hardware === 'string' && inList(HARDWARE_VALUES, input.hardware) ? input.hardware : 'all';
    var skill = typeof input.skill === 'string' && inList(SKILL_VALUES, input.skill) ? input.skill : 'all';
    var commercial = typeof input.commercial === 'string' && inList(COMMERCIAL_VALUES, input.commercial) ? input.commercial : 'all';
    var includeTrials = input.includeTrials === true || input.includeTrials === '1' || input.includeTrials === 'true';

    return {
      q: q,
      journey: journey,
      access: access,
      hardware: hardware,
      skill: skill,
      commercial: commercial,
      includeTrials: includeTrials
    };
  }

  function extractResourceList(catalogOrArray) {
    if (Array.isArray(catalogOrArray)) {
      return catalogOrArray;
    }
    if (catalogOrArray && typeof catalogOrArray === 'object' && Array.isArray(catalogOrArray.resources)) {
      return catalogOrArray.resources;
    }
    return [];
  }

  function normalizeResourceRecord(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

    var acc = raw.access && typeof raw.access === 'object' && !Array.isArray(raw.access) ? raw.access : null;
    var lic = raw.license && typeof raw.license === 'object' && !Array.isArray(raw.license) ? raw.license : null;
    var req = raw.requirements && typeof raw.requirements === 'object' && !Array.isArray(raw.requirements) ? raw.requirements : null;
    var ver = raw.verification && typeof raw.verification === 'object' && !Array.isArray(raw.verification) ? raw.verification : null;
    var metrics = raw.metrics && typeof raw.metrics === 'object' && !Array.isArray(raw.metrics) ? raw.metrics : null;
    var rank = raw.rank && typeof raw.rank === 'object' && !Array.isArray(raw.rank) ? raw.rank : null;
    var contrib = raw.contributor && typeof raw.contributor === 'object' && !Array.isArray(raw.contributor) ? raw.contributor : null;

    var accessClass = acc && typeof acc.class === 'string' && acc.class
      ? acc.class
      : (typeof raw.access_class === 'string' && raw.access_class ? raw.access_class : null);

    var registrationRequired = acc && acc.registration_required !== undefined
      ? acc.registration_required
      : (raw.registration_required !== undefined ? raw.registration_required : null);

    var accountRequired = acc && acc.account_required !== undefined
      ? acc.account_required
      : (raw.account_required !== undefined ? raw.account_required : null);

    var costNotes = acc && acc.cost_notes
      ? String(acc.cost_notes)
      : (raw.cost_notes ? String(raw.cost_notes) : null);

    var upsell = acc && acc.upsell
      ? String(acc.upsell)
      : (raw.upsell ? String(raw.upsell) : null);

    var licenseSpdx = lic && lic.spdx
      ? String(lic.spdx)
      : (raw.license_spdx ? String(raw.license_spdx) : null);

    var commercialUse = lic && lic.commercial_use
      ? String(lic.commercial_use)
      : (typeof raw.commercial_use === 'string' && raw.commercial_use ? raw.commercial_use : 'unknown');

    var gpuRequired = req && req.gpu_required !== undefined
      ? req.gpu_required
      : (raw.gpu_required !== undefined ? raw.gpu_required : null);

    var phoneFriendly = req && req.phone_friendly !== undefined
      ? req.phone_friendly
      : (raw.phone_friendly !== undefined ? raw.phone_friendly : null);

    var verificationLevel = ver && ver.level
      ? String(ver.level)
      : (typeof raw.verification_level === 'string' && raw.verification_level ? raw.verification_level : null);

    var contributorName = contrib && contrib.name
      ? String(contrib.name)
      : (typeof raw.contributor_name === 'string' && raw.contributor_name ? raw.contributor_name : null);

    var contributorUrl = contrib && contrib.url
      ? String(contrib.url)
      : (typeof raw.contributor_url === 'string' && raw.contributor_url ? raw.contributor_url : null);

    var githubStars = metrics && typeof metrics.github_stars === 'number' && Number.isFinite(metrics.github_stars)
      ? metrics.github_stars
      : (typeof raw.github_stars === 'number' && Number.isFinite(raw.github_stars) ? raw.github_stars : null);

    var rankScore = rank && typeof rank.score === 'number' && Number.isFinite(rank.score)
      ? rank.score
      : (typeof raw.rank_score === 'number' && Number.isFinite(raw.rank_score) ? raw.rank_score : 0);

    return {
      raw: raw,
      stableId: typeof raw.stable_id === 'string' ? raw.stable_id : '',
      slug: typeof raw.slug === 'string' ? raw.slug : '',
      title: typeof raw.title === 'string' ? raw.title : '',
      summary: typeof raw.summary === 'string' ? raw.summary : '',
      canonicalUrl: typeof raw.canonical_url === 'string' ? raw.canonical_url : '',
      contributorName: contributorName,
      contributorUrl: contributorUrl,
      resourceType: typeof raw.resource_type === 'string' ? raw.resource_type : null,
      journeys: Array.isArray(raw.journeys) ? raw.journeys : [],
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      useCases: Array.isArray(raw.use_cases) ? raw.use_cases : [],
      skillLevel: raw.skill_level ? String(raw.skill_level) : null,
      accessClass: accessClass,
      registrationRequired: registrationRequired,
      accountRequired: accountRequired,
      costNotes: costNotes,
      upsell: upsell,
      licenseSpdx: licenseSpdx,
      commercialUse: commercialUse,
      gpuRequired: gpuRequired,
      phoneFriendly: phoneFriendly,
      verificationLevel: verificationLevel,
      githubStars: githubStars,
      rankScore: rankScore,
      searchText: typeof raw.search_text === 'string' ? raw.search_text : '',
      suppressed: raw.suppressed === true,
      status: raw.status,
      safetyFlags: Array.isArray(raw.safety_flags) ? raw.safety_flags : [],
      eventEndsAt: raw.event && typeof raw.event === 'object' && raw.event.ends_at ? raw.event.ends_at : null
    };
  }

  function isResourceEligible(resource, nowMs) {
    var norm = resource && resource.raw ? resource : normalizeResourceRecord(resource);
    if (!norm) return false;
    if (norm.suppressed) return false;
    if (norm.status !== undefined && norm.status !== null && norm.status !== 'active') return false;
    if (norm.safetyFlags.length > 0) return false;
    if (!Common.isSafePublicHttpsUrl(norm.canonicalUrl)) return false;

    if (!norm.accessClass || !Common.hasOwn(ELIGIBLE_ACCESS_CLASSES, norm.accessClass)) return false;

    if (norm.eventEndsAt) {
      var endsMs = Date.parse(norm.eventEndsAt);
      if (!Number.isFinite(endsMs) || endsMs <= nowMs) return false;
    }
    return true;
  }

  function matchesQuery(norm, query) {
    if (!query) return true;
    var qLower = query.toLowerCase();
    var tokens = qLower.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;

    var haystackParts = [
      norm.title,
      norm.summary,
      norm.tags.join(' '),
      norm.useCases.join(' '),
      norm.categories.join(' '),
      norm.contributorName || '',
      norm.searchText || ''
    ];
    var haystack = haystackParts.join(' ').toLowerCase();
    for (var i = 0; i < tokens.length; i++) {
      if (haystack.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  function formatDisplayFields(norm) {
    var gpuLabel = norm.gpuRequired === true ? 'GPU required' : (norm.gpuRequired === false ? 'No GPU required' : 'Unknown');
    var phoneLabel = norm.phoneFriendly === true ? 'Phone friendly' : (norm.phoneFriendly === false ? 'Desktop recommended' : 'Unknown');
    var skillLabel = norm.skillLevel ? norm.skillLevel : 'Unknown';
    var spdxLabel = norm.licenseSpdx ? norm.licenseSpdx : 'Unknown';
    var commercialLabel = norm.commercialUse && norm.commercialUse !== 'unknown' ? norm.commercialUse : 'Unknown';
    var registrationLabel = norm.registrationRequired === true
      ? 'Registration required'
      : (norm.registrationRequired === false ? 'No registration required' : 'Unknown');
    var accountLabel = norm.accountRequired === true
      ? 'Account required'
      : (norm.accountRequired === false ? 'No account required' : 'Unknown');

    var githubStarsLabel = typeof norm.githubStars === 'number'
      ? 'GitHub stars: ' + norm.githubStars
      : null;

    return {
      accessClass: norm.accessClass || 'Unknown',
      gpuRequired: gpuLabel,
      phoneFriendly: phoneLabel,
      skillLevel: skillLabel,
      licenseSpdx: spdxLabel,
      commercialUse: commercialLabel,
      registrationRequired: registrationLabel,
      accountRequired: accountLabel,
      costNotes: norm.costNotes || 'None disclosed',
      upsell: norm.upsell || null,
      upsellLabel: norm.upsell || 'None disclosed',
      verificationLevel: norm.verificationLevel || 'Unknown',
      contributorName: norm.contributorName || 'Unknown',
      contributorUrl: norm.contributorUrl || null,
      canonicalUrl: norm.canonicalUrl || '',
      slug: norm.slug || '',
      title: norm.title || '',
      summary: norm.summary || '',
      githubStarsLabel: githubStarsLabel,
      rankScore: norm.rankScore
    };
  }

  function buildMatchReasons(norm, criteria) {
    var reasons = [];
    if (criteria.journey !== 'all') {
      reasons.push('Deterministic journey filter matched "' + criteria.journey + '"');
    }
    if (criteria.access !== 'all') {
      reasons.push('Access class "' + norm.accessClass + '" matched "' + criteria.access + '"');
    } else if (norm.accessClass === 'free_trial') {
      reasons.push('Included via opt-in "Include free trials" toggle');
    }
    if (criteria.hardware === 'phone_friendly') {
      reasons.push('Verified phone_friendly=true');
    } else if (criteria.hardware === 'no_gpu') {
      reasons.push('Verified gpu_required=false (no GPU needed)');
    } else if (criteria.hardware === 'desktop_gpu') {
      reasons.push('Requires desktop/dedicated GPU (gpu_required=true)');
    }
    if (criteria.skill !== 'all') {
      if (norm.skillLevel === 'all_levels') {
        reasons.push('Skill level "all_levels" covers "' + criteria.skill + '"');
      } else {
        reasons.push('Skill level matched "' + criteria.skill + '"');
      }
    }
    if (criteria.commercial !== 'all') {
      reasons.push('License commercial_use is "' + norm.commercialUse + '"');
    }
    if (criteria.q) {
      reasons.push('Lexical text match for "' + criteria.q + '"');
    }
    if (reasons.length === 0) {
      reasons.push('Active public-eligible catalog entry (deterministic filter, non-AI)');
    }
    return reasons;
  }

  function filterResources(catalogOrArray, rawCriteria, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var nowMs = opts.now ? Date.parse(opts.now) : Date.now();
    if (!Number.isFinite(nowMs)) nowMs = Date.now();

    var criteria = normalizeCriteria(rawCriteria);
    var allItems = extractResourceList(catalogOrArray);
    var eligibleCount = 0;
    var hiddenTrialCount = 0;
    var matches = [];

    for (var i = 0; i < allItems.length; i++) {
      var item = allItems[i];
      var norm = normalizeResourceRecord(item);
      if (!isResourceEligible(norm, nowMs)) continue;
      eligibleCount += 1;

      if (norm.accessClass === 'free_trial' && !criteria.includeTrials) {
        hiddenTrialCount += 1;
        continue;
      }

      if (criteria.journey !== 'all') {
        if (norm.journeys.indexOf(criteria.journey) === -1) {
          continue;
        }
      }

      if (criteria.access !== 'all') {
        var group = ACCESS_GROUPS[criteria.access] || [];
        if (group.indexOf(norm.accessClass) === -1 && norm.accessClass !== criteria.access) {
          continue;
        }
      }

      if (criteria.hardware === 'phone_friendly' && norm.phoneFriendly !== true) {
        continue;
      }
      if (criteria.hardware === 'no_gpu' && norm.gpuRequired !== false) {
        continue;
      }
      if (criteria.hardware === 'desktop_gpu' && norm.gpuRequired !== true) {
        continue;
      }

      if (criteria.skill !== 'all') {
        if (norm.skillLevel !== criteria.skill && norm.skillLevel !== 'all_levels') {
          continue;
        }
      }

      if (criteria.commercial === 'allowed' && norm.commercialUse !== 'allowed') {
        continue;
      }
      if (criteria.commercial === 'noncommercial_only' && norm.commercialUse !== 'noncommercial_only') {
        continue;
      }

      if (!matchesQuery(norm, criteria.q)) {
        continue;
      }

      matches.push({
        resource: item,
        display: formatDisplayFields(norm),
        matchReasons: buildMatchReasons(norm, criteria)
      });
    }

    matches.sort(function (a, b) {
      var scoreA = a.display && typeof a.display.rankScore === 'number' ? a.display.rankScore : 0;
      var scoreB = b.display && typeof b.display.rankScore === 'number' ? b.display.rankScore : 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return String(a.display.title || '').localeCompare(String(b.display.title || ''));
    });

    return {
      criteria: criteria,
      totalInputCount: allItems.length,
      eligibleCount: eligibleCount,
      hiddenTrialCount: hiddenTrialCount,
      matchCount: matches.length,
      matches: matches
    };
  }

  function parseQueryParams(searchOrParams) {
    var params;
    if (typeof URLSearchParams === 'function' && searchOrParams instanceof URLSearchParams) {
      params = searchOrParams;
    } else if (typeof searchOrParams === 'string') {
      var cleaned = searchOrParams.charAt(0) === '?' ? searchOrParams.slice(1) : searchOrParams;
      params = new URLSearchParams(cleaned);
    } else {
      params = new URLSearchParams();
    }

    return normalizeCriteria({
      q: params.get('q') || '',
      journey: params.get('journey') || 'all',
      access: params.get('access') || 'all',
      hardware: params.get('hardware') || 'all',
      skill: params.get('skill') || 'all',
      commercial: params.get('commercial') || 'all',
      includeTrials: params.get('trials') === '1' || params.get('trials') === 'true'
    });
  }

  function serializeQueryParams(rawCriteria) {
    var c = normalizeCriteria(rawCriteria);
    var params = new URLSearchParams();
    if (c.q) params.set('q', c.q);
    if (c.journey !== 'all') params.set('journey', c.journey);
    if (c.access !== 'all') params.set('access', c.access);
    if (c.hardware !== 'all') params.set('hardware', c.hardware);
    if (c.skill !== 'all') params.set('skill', c.skill);
    if (c.commercial !== 'all') params.set('commercial', c.commercial);
    if (c.includeTrials) params.set('trials', '1');
    return params.toString();
  }

  function getSampleCatalog() {
    return {
      schema_version: '1.0.0',
      catalog_version: 1,
      generated_at: '2026-11-28T00:00:00Z',
      pipeline_status: 'sample_preview',
      resources: [
        {
          stable_id: 'sample:course:cs50-ai',
          slug: 'cs50-introduction-to-ai-with-python',
          title: 'CS50’s Introduction to Artificial Intelligence with Python',
          summary: 'Open university course covering search, knowledge, uncertainty, optimization, and neural networks with Python projects.',
          canonical_url: 'https://cs50.harvard.edu/ai/',
          source_id: 'harvard_cs50_open',
          contributor: { name: 'Harvard University CS50', url: 'https://cs50.harvard.edu/' },
          resource_type: 'public_course',
          journeys: ['learn', 'build'],
          categories: ['ai-foundations'],
          tags: ['python', 'curriculum', 'university', 'open-course'],
          use_cases: ['Learn core AI algorithms from scratch'],
          skill_level: 'intermediate',
          audience: ['students', 'developers'],
          access: {
            class: 'free_public_with_optional_paid',
            limits: 'Full lectures, notes, and problem sets are free; verified certificate via edX is optional paid.',
            registration_required: false,
            account_required: false,
            cost_notes: 'Open courseware free without account; optional certificate fee.',
            region: null,
            free_portion: '100% of lectures, slides, and assignments',
            upsell: 'Optional verified edX certificate',
            evidence_url: 'https://cs50.harvard.edu/ai/'
          },
          license: {
            spdx: null,
            code: 'MIT / Course Terms',
            weights: null,
            content: 'CC BY-NC-SA 4.0',
            commercial_use: 'noncommercial_only',
            evidence_url: 'https://cs50.harvard.edu/ai/license/'
          },
          requirements: {
            os: ['web', 'linux', 'macos', 'windows'],
            hardware: 'Standard laptop or browser sandbox',
            gpu_required: false,
            phone_friendly: true,
            setup: 'web_and_python'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://cs50.harvard.edu/ai/']
          },
          metrics: null,
          rank: { score: 92, reasons: ['Complete free public lectures and projects'] },
          status: 'active',
          suppressed: false
        },
        {
          stable_id: 'sample:repo:microsoft-ai-beginners',
          slug: 'microsoft-ai-for-beginners',
          title: 'Microsoft AI for Beginners Curriculum',
          summary: '24-lesson open-source curriculum introducing neural networks, computer vision, NLP, and ethics with PyTorch and TensorFlow labs.',
          canonical_url: 'https://github.com/microsoft/AI-For-Beginners',
          source_id: 'github_curated',
          contributor: { name: 'Microsoft Cloud Advocates', url: 'https://github.com/microsoft' },
          resource_type: 'public_course',
          journeys: ['learn', 'build'],
          categories: ['ai-foundations'],
          tags: ['beginner', 'pytorch', 'curriculum', 'open-source'],
          use_cases: ['Structured 12-week AI study plan'],
          skill_level: 'beginner',
          audience: ['students', 'beginners', 'educators'],
          access: {
            class: 'osi_open_source',
            limits: 'Free MIT-licensed repository; cloud notebook GPU usage depends on your chosen host.',
            registration_required: false,
            account_required: false,
            cost_notes: 'Repository is free; running heavy notebooks may need local Python or hosted free tiers.',
            region: null,
            free_portion: 'All 24 lessons and notebooks',
            upsell: null,
            evidence_url: 'https://github.com/microsoft/AI-For-Beginners/blob/main/LICENSE'
          },
          license: {
            spdx: 'MIT',
            code: 'MIT',
            weights: null,
            content: 'MIT',
            commercial_use: 'allowed',
            evidence_url: 'https://github.com/microsoft/AI-For-Beginners/blob/main/LICENSE'
          },
          requirements: {
            os: ['web', 'linux', 'macos', 'windows'],
            hardware: 'Browser for reading; Python 3 for notebooks',
            gpu_required: false,
            phone_friendly: true,
            setup: 'git_or_web'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://github.com/microsoft/AI-For-Beginners']
          },
          metrics: { github_stars: 34000, forks: 5800, archived: false, last_push_at: '2026-11-20T00:00:00Z' },
          rank: { score: 90, reasons: ['MIT license', 'Beginner-friendly structure'] },
          status: 'active',
          suppressed: false
        },
        {
          stable_id: 'sample:repo:n8n-workflow-engine',
          slug: 'n8n-workflow-automation',
          title: 'n8n Workflow Automation (Self-Hosted Community Edition)',
          summary: 'Visual node-based workflow automation tool for connecting webhooks, spreadsheets, APIs, and AI steps.',
          canonical_url: 'https://github.com/n8n-io/n8n',
          source_id: 'github_curated',
          contributor: { name: 'n8n GmbH', url: 'https://github.com/n8n-io' },
          resource_type: 'workflow',
          journeys: ['build', 'earn'],
          categories: ['automation'],
          tags: ['automation', 'webhooks', 'va-workflow', 'self-hosted'],
          use_cases: ['Automate client intake and lead routing', 'Build repeatable VA operations workflows'],
          skill_level: 'all_levels',
          audience: ['virtual-assistants', 'founders', 'developers'],
          access: {
            class: 'source_available',
            limits: 'Fair-code Sustainable Use License; self-hosted community edition is free while commercial hosted cloud is paid.',
            registration_required: false,
            account_required: false,
            cost_notes: 'Self-hosting requires your own server/machine; n8n Cloud is optional paid.',
            region: null,
            free_portion: 'Self-hosted Community Edition',
            upsell: 'n8n Cloud / Enterprise plans',
            evidence_url: 'https://github.com/n8n-io/n8n/blob/master/LICENSE.md'
          },
          license: {
            spdx: null,
            code: 'Sustainable Use License (source-available)',
            weights: null,
            content: null,
            commercial_use: 'restricted',
            evidence_url: 'https://github.com/n8n-io/n8n/blob/master/LICENSE.md'
          },
          requirements: {
            os: ['linux', 'macos', 'windows'],
            hardware: '2 GB RAM Node.js or Docker host',
            gpu_required: false,
            phone_friendly: false,
            setup: 'docker_or_npm'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://github.com/n8n-io/n8n']
          },
          metrics: { github_stars: 50000, forks: 8200, archived: false, last_push_at: '2026-11-27T00:00:00Z' },
          rank: { score: 88, reasons: ['Active maintenance', 'Works across all skill levels'] },
          status: 'active',
          suppressed: false
        },
        {
          stable_id: 'sample:repo:llama-cpp',
          slug: 'llama-cpp-local-inference',
          title: 'llama.cpp Local Model Inference',
          summary: 'C/C++ engine for running quantized open-weight language models locally on CPU or desktop GPU.',
          canonical_url: 'https://github.com/ggerganov/llama.cpp',
          source_id: 'github_curated',
          contributor: { name: 'Georgi Gerganov & Contributors', url: 'https://github.com/ggerganov' },
          resource_type: 'tool',
          journeys: ['build', 'create'],
          categories: ['local-ai'],
          tags: ['local-models', 'cpp', 'offline', 'gpu'],
          use_cases: ['Run offline models on workstation GPU or Apple Silicon'],
          skill_level: 'advanced',
          audience: ['developers', 'researchers'],
          access: {
            class: 'osi_open_source',
            limits: 'Code is MIT; downloaded model weights carry separate upstream licenses.',
            registration_required: false,
            account_required: false,
            cost_notes: 'Software is free; requires local hardware RAM/VRAM.',
            region: null,
            free_portion: 'Full MIT inference engine',
            upsell: null,
            evidence_url: 'https://github.com/ggerganov/llama.cpp/blob/master/LICENSE'
          },
          license: {
            spdx: 'MIT',
            code: 'MIT',
            weights: 'Depends on chosen model',
            content: null,
            commercial_use: 'allowed',
            evidence_url: 'https://github.com/ggerganov/llama.cpp/blob/master/LICENSE'
          },
          requirements: {
            os: ['linux', 'macos', 'windows'],
            hardware: '16 GB RAM and 8+ GB VRAM recommended for larger models',
            gpu_required: true,
            phone_friendly: false,
            setup: 'local_binary'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://github.com/ggerganov/llama.cpp']
          },
          metrics: { github_stars: 68000, forks: 9800, archived: false, last_push_at: '2026-11-27T00:00:00Z' },
          rank: { score: 87, reasons: ['MIT open source', 'Local offline execution'] },
          status: 'active',
          suppressed: false
        },
        {
          stable_id: 'sample:learn:huggingface-learn',
          slug: 'huggingface-learn-hub',
          title: 'Hugging Face Learn Courses',
          summary: 'Free interactive courses covering NLP, diffusion, agents, and open-source ML tooling.',
          canonical_url: 'https://huggingface.co/learn',
          source_id: 'huggingface_official',
          contributor: { name: 'Hugging Face', url: 'https://huggingface.co/' },
          resource_type: 'public_course',
          journeys: ['learn', 'create', 'connect'],
          categories: ['ai-foundations', 'agents'],
          tags: ['nlp', 'agents', 'diffusion', 'community'],
          use_cases: ['Build foundational skills in transformers and open agents'],
          skill_level: null,
          audience: ['beginners', 'developers'],
          access: {
            class: 'free_hosted_no_expiry',
            limits: 'Course readings are open; optional Spaces/GPU notebooks require free account.',
            registration_required: false,
            account_required: false,
            cost_notes: 'Free reading material; optional hosted GPU upgrades cost extra.',
            region: null,
            free_portion: 'All published course chapters',
            upsell: 'Optional Pro Spaces compute',
            evidence_url: 'https://huggingface.co/learn'
          },
          license: {
            spdx: 'Apache-2.0',
            code: 'Apache-2.0',
            weights: null,
            content: 'Apache-2.0',
            commercial_use: 'allowed',
            evidence_url: 'https://github.com/huggingface/course/blob/main/LICENSE'
          },
          requirements: {
            os: ['web'],
            hardware: null,
            gpu_required: null,
            phone_friendly: null,
            setup: 'browser'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://huggingface.co/learn']
          },
          metrics: null,
          rank: { score: 85, reasons: ['Open interactive chapters'] },
          status: 'active',
          suppressed: false
        },
        {
          stable_id: 'sample:trial:runpod-credits-trial',
          slug: 'cloud-gpu-starter-trial-sample',
          title: 'Hosted Cloud GPU Starter Trial (Sample Opt-In Trial)',
          summary: 'Illustrative time-limited trial entry demonstrating opt-in free_trial filtering.',
          canonical_url: 'https://runpod.io/pricing',
          source_id: 'vendor_pricing_sample',
          contributor: { name: 'RunPod', url: 'https://runpod.io/' },
          resource_type: 'tool',
          journeys: ['create', 'build'],
          categories: ['compute'],
          tags: ['gpu', 'cloud', 'trial'],
          use_cases: ['Short-term GPU rendering evaluation'],
          skill_level: 'intermediate',
          audience: ['creators', 'developers'],
          access: {
            class: 'free_trial',
            limits: 'Time-limited or credit-capped trial; billing applies afterward.',
            registration_required: true,
            account_required: true,
            cost_notes: 'Requires account sign-up and ongoing hourly rates after trial credits expire.',
            region: null,
            free_portion: 'Introductory trial credits when offered',
            upsell: 'Pay-as-you-go GPU pods',
            evidence_url: 'https://runpod.io/pricing'
          },
          license: {
            spdx: null,
            code: null,
            weights: null,
            content: null,
            commercial_use: 'unknown',
            evidence_url: 'https://runpod.io/pricing'
          },
          requirements: {
            os: ['web'],
            hardware: 'Any browser',
            gpu_required: false,
            phone_friendly: true,
            setup: 'cloud_account'
          },
          event: null,
          verification: {
            level: 'source_verified',
            last_verified_at: '2026-11-28T00:00:00Z',
            evidence_urls: ['https://runpod.io/pricing']
          },
          metrics: null,
          rank: { score: 65, reasons: ['Shown only when Include free trials is enabled'] },
          status: 'active',
          suppressed: false
        }
      ]
    };
  }

  return {
    MAX_QUERY_LENGTH: MAX_QUERY_LENGTH,
    JOURNEY_VALUES: JOURNEY_VALUES,
    ACCESS_VALUES: ACCESS_VALUES,
    HARDWARE_VALUES: HARDWARE_VALUES,
    SKILL_VALUES: SKILL_VALUES,
    COMMERCIAL_VALUES: COMMERCIAL_VALUES,
    ELIGIBLE_ACCESS_CLASSES: ELIGIBLE_ACCESS_CLASSES,
    normalizeCriteria: normalizeCriteria,
    normalizeResourceRecord: normalizeResourceRecord,
    extractResourceList: extractResourceList,
    isResourceEligible: isResourceEligible,
    filterResources: filterResources,
    parseQueryParams: parseQueryParams,
    serializeQueryParams: serializeQueryParams,
    getSampleCatalog: getSampleCatalog
  };
}));
