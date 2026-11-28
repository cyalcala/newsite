'use strict';

/**
 * Shared synthetic test fixture builders (NEVER shipped to data/freebies/ or build/).
 * All objects conform to docs/freebies/schemas/*.schema.json unless overridden for negative tests.
 */

function makeSyntheticResource(overrides = {}) {
  const base = {
    stable_id: 'github:repo:900001',
    slug: 'synthetic-video-toolkit',
    title: 'Synthetic Video Toolkit',
    summary: 'Deterministic synthetic fixture representing an open-source video workflow tool.',
    canonical_url: 'https://github.com/synthetic-org/synthetic-video-toolkit',
    source_id: 'github_topics_ai',
    contributor: {
      name: 'Synthetic Org',
      url: 'https://github.com/synthetic-org'
    },
    resource_type: 'repo',
    journeys: ['create', 'build'],
    categories: ['ai-video'],
    tags: ['video', 'workflow'],
    use_cases: ['Local video frame processing'],
    skill_level: 'intermediate',
    audience: ['creators', 'developers'],
    access: {
      class: 'osi_open_source',
      limits: 'Requires local compute for rendering',
      registration_required: false,
      account_required: false,
      cost_notes: 'Code is free; local electricity/GPU compute applies',
      region: null,
      free_portion: 'Full repository under MIT license',
      upsell: null,
      evidence_url: 'https://github.com/synthetic-org/synthetic-video-toolkit/blob/main/LICENSE'
    },
    license: {
      spdx: 'MIT',
      code: 'MIT',
      weights: null,
      content: 'MIT',
      commercial_use: 'allowed',
      evidence_url: 'https://github.com/synthetic-org/synthetic-video-toolkit/blob/main/LICENSE'
    },
    requirements: {
      os: ['linux', 'macos', 'windows'],
      hardware: '8 GB RAM; optional GPU',
      gpu_required: false,
      phone_friendly: false,
      setup: 'local_cli'
    },
    event: null,
    verification: {
      level: 'source_verified',
      last_verified_at: '2026-11-28T00:00:00Z',
      evidence_urls: ['https://github.com/synthetic-org/synthetic-video-toolkit']
    },
    first_discovered_at: '2026-11-20T00:00:00Z',
    upstream_updated_at: '2026-11-27T12:00:00Z',
    first_published_at: '2026-11-21T00:00:00Z',
    updated_at: '2026-11-28T00:00:00Z',
    metrics: {
      github_stars: 420,
      forks: 35,
      archived: false,
      last_push_at: '2026-11-27T12:00:00Z'
    },
    rank: {
      score: 82.5,
      reasons: ['Verified MIT license', 'Active maintenance']
    },
    related: {
      kits: ['ai-filmmaking-budget'],
      tracks: ['ai-filmmaking'],
      lab: ['shot-list-composer']
    },
    status: 'active',
    suppressed: false,
    content_version: 1,
    safety_flags: []
  };

  return {
    ...base,
    ...overrides,
    contributor: overrides.contributor ? { ...base.contributor, ...overrides.contributor } : base.contributor,
    access: overrides.access ? { ...base.access, ...overrides.access } : base.access,
    license: overrides.license ? { ...base.license, ...overrides.license } : base.license,
    requirements: overrides.requirements ? { ...base.requirements, ...overrides.requirements } : base.requirements,
    verification: overrides.verification ? { ...base.verification, ...overrides.verification } : base.verification,
    rank: overrides.rank ? { ...base.rank, ...overrides.rank } : base.rank,
    related: overrides.related ? { ...base.related, ...overrides.related } : base.related
  };
}

function makeSyntheticSnapshot(overrides = {}) {
  const resources = overrides.resources || [];
  return {
    schema_version: '1.0.0',
    catalog_version: 1,
    generated_at: '2026-11-28T00:00:00Z',
    last_success_at: '2026-11-28T00:00:00Z',
    last_attempt_at: '2026-11-28T00:00:00Z',
    pipeline_status: 'ok',
    counts: {
      active: resources.length,
      fetched: resources.length,
      observed: resources.length,
      qualified: resources.length,
      held: 0,
      quarantined: 0,
      withdrawn: 0,
      expired: 0,
      first_published: resources.length,
      updated: 0,
      replayed: 0
    },
    resources,
    unavailable: [],
    changes: [],
    ...overrides
  };
}

function makeSyntheticSourceRegistry(overrides = {}) {
  return {
    schema_version: '1.0.0',
    updated_at: '2026-11-28T00:00:00Z',
    sources: [
      {
        source_id: 'github_topics_ai',
        name: 'GitHub Public AI Topics',
        kind: 'github_api',
        allowed_hosts: ['api.github.com', 'github.com'],
        terms_evidence: {
          url: 'https://docs.github.com/en/site-policy/github-terms/github-terms-of-service',
          sha256: 'a'.repeat(64),
          captured_at: '2026-11-28T00:00:00Z',
          robots_checked: true
        },
        collection_allowed: true,
        publication_allowed: true,
        compliance_state: 'allowed',
        operational_state: 'active',
        content_scope: 'metadata_only',
        rate_budget: {
          requests_per_hour: 120,
          requests_per_run: 30,
          min_interval_seconds: 1
        },
        cadence: 'hourly',
        kill_switch: false,
        lease_expires_at: '2027-05-27T00:00:00Z'
      }
    ],
    ...overrides
  };
}

function makeSyntheticKit(overrides = {}) {
  return {
    schema_version: '1.0.0',
    slug: 'synthetic-starter-kit',
    title: 'Synthetic Starter Kit',
    summary: 'Step-by-step synthetic kit fixture for schema contract testing.',
    goal: 'Validate kit schema constraints deterministically.',
    audience: ['beginners'],
    journeys: ['learn'],
    prerequisites: ['Browser access'],
    editorial_origin: 'editorial',
    authored_by: 'Cyrus Alcala',
    update_policy: {
      cadence: 'monthly',
      last_reviewed_at: '2026-11-28T00:00:00Z'
    },
    resource_choices: [
      {
        stable_id: 'github:repo:900001',
        role_in_kit: 'Primary workflow tool',
        why_chosen: 'Open-source MIT reference',
        fallback_alternative: null
      }
    ],
    steps: [
      {
        step_number: 1,
        title: 'Inspect the source',
        instruction: 'Review documentation and hardware requirements.',
        resource_stable_ids: ['github:repo:900001'],
        actionable_output: 'Verified checklist',
        next_action: 'Move to step 2',
        phone_no_gpu_alternative: 'Use the web-based prompt guide instead.'
      }
    ],
    free_limitations: ['Self-hosted compute requires local hardware'],
    alternatives: [
      {
        name: 'Web Sandbox',
        stable_id: null,
        when_to_use: 'When no desktop GPU is available',
        limitations: 'Daily session cap applies'
      }
    ],
    phone_no_gpu_options: [
      {
        title: 'Mobile-friendly prompt planning',
        stable_id: null,
        notes: 'Runs in any mobile browser without installation'
      }
    ],
    prompts: [
      {
        id: 'brief-check',
        title: 'Project Scope Brief',
        prompt_text: 'Summarize {{goal}} for {{audience}} in 3 bullets.',
        placeholders: [
          { name: 'goal', description: 'Outcome to achieve', example: 'produce a 30s product clip' },
          { name: 'audience', description: 'Target viewer', example: 'small café owners' }
        ],
        example_input: 'goal=produce a 30s product clip, audience=small café owners',
        example_output: '- Hook: morning pour\n- Demo: espresso shot\n- CTA: visit today',
        origin: 'original_river'
      }
    ],
    ...overrides
  };
}

function makeSyntheticTrack(overrides = {}) {
  return {
    schema_version: '1.0.0',
    slug: 'ai-filmmaking',
    title: 'Synthetic AI Filmmaking Track',
    summary: 'Deterministic synthetic learning track fixture.',
    topic: 'ai_filmmaking',
    journeys: ['create', 'learn'],
    skill_level: 'beginner',
    prerequisites: ['No prior editing experience required'],
    lessons: [
      {
        lesson_number: 1,
        title: 'Visual framing basics',
        objective: 'Plan a 3-shot sequence before opening any tool.',
        duration_estimate: '20 minutes',
        resource_stable_ids: ['github:repo:900001'],
        official_sources: [
          {
            label: 'Synthetic Org Repository',
            url: 'https://github.com/synthetic-org/synthetic-video-toolkit'
          }
        ],
        checklist: ['Write a 3-shot list', 'Verify tool license'],
        phone_no_gpu_note: 'Draft the shot list using the mobile AI Lab composer.'
      }
    ],
    project: {
      title: '15-Second Silent Ad Concept',
      brief: 'Assemble a storyboard and shot list.',
      deliverables: ['3-shot prompt sheet'],
      verification_checklist: ['No unverified commercial claims']
    },
    checklists: ['Confirm commercial license on assets'],
    official_sources: [
      {
        label: 'Synthetic Org',
        url: 'https://github.com/synthetic-org/synthetic-video-toolkit',
        attribution: 'Synthetic Org contributors'
      }
    ],
    limitations: ['Free hosted video tiers cap daily exports'],
    next_actions: [
      {
        label: 'Open Shot-List Composer',
        href: '/freebies/lab/shot-list/',
        kind: 'lab'
      }
    ],
    editorial_origin: 'editorial',
    last_reviewed_at: '2026-11-28T00:00:00Z',
    ...overrides
  };
}

module.exports = {
  makeSyntheticResource,
  makeSyntheticSnapshot,
  makeSyntheticSourceRegistry,
  makeSyntheticKit,
  makeSyntheticTrack
};
