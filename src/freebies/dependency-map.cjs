'use strict';

/**
 * Dependency Map (Section 12).
 * Maps every catalog offer/stable_id -> affected tasks, alternatives/comparisons,
 * kits, tracks, dossiers, and end-to-end workflows, and recomputes broken paths
 * and verified fallbacks when a provider restricts or withdraws its free tier.
 */

function buildDependencyMap({
  activeResources = [],
  kits = [],
  tracks = [],
  alternatives = [],
  dossiers = [],
  paths = [],
  offers = []
} = {}) {
  const byId = new Map();
  const slugToId = new Map();
  for (const r of activeResources) {
    slugToId.set(r.slug, r.stable_id);
    byId.set(r.stable_id, {
      stable_id: r.stable_id,
      slug: r.slug,
      title: r.title,
      access_class: r.access?.class ?? 'unknown',
      commercial_use: r.license?.commercial_use ?? 'unknown',
      tasks: new Set([...(r.categories || []), ...(r.journeys || [])]),
      kits: new Set(),
      tracks: new Set(),
      alternatives: new Set(),
      dossiers: new Set(),
      paths: new Set(),
      fallbacks: new Set()
    });
  }

  const ensure = (id) => {
    if (!byId.has(id)) {
      byId.set(id, {
        stable_id: id,
        slug: null,
        title: id,
        access_class: 'unavailable',
        commercial_use: 'unknown',
        tasks: new Set(),
        kits: new Set(),
        tracks: new Set(),
        alternatives: new Set(),
        dossiers: new Set(),
        paths: new Set(),
        fallbacks: new Set()
      });
    }
    return byId.get(id);
  };

  for (const o of offers) {
    const entry = ensure(o.stable_id);
    for (const tf of o.task_families || []) entry.tasks.add(tf);
  }

  for (const kit of kits) {
    const refs = new Set([
      ...(kit.resources || []),
      ...(kit.resource_ids || []),
      ...((kit.steps || []).flatMap((s) => s.resources || s.resource_ids || []))
    ]);
    for (const ref of refs) {
      const id = byId.has(ref) ? ref : slugToId.get(ref);
      if (id) ensure(id).kits.add(kit.slug);
    }
  }

  for (const track of tracks) {
    const refs = new Set([
      ...(track.resources || []),
      ...(track.resource_ids || []),
      ...((track.modules || []).flatMap((m) => m.resources || m.resource_ids || []))
    ]);
    for (const ref of refs) {
      const id = byId.has(ref) ? ref : slugToId.get(ref);
      if (id) ensure(id).tracks.add(track.slug);
    }
  }

  for (const alt of alternatives) {
    const items = alt.free_options || alt.alternatives || [];
    for (const opt of items) {
      const slug = typeof opt === 'string' ? opt : opt.slug || opt.resource_slug;
      const id = slugToId.get(slug);
      if (id) ensure(id).alternatives.add(alt.slug || alt.id);
    }
  }

  for (const dos of dossiers) {
    const id = dos.stable_id || slugToId.get(dos.slug);
    if (!id) continue;
    const entry = ensure(id);
    entry.dossiers.add(dos.slug);
    if (dos.task_family) entry.tasks.add(dos.task_family);
    if (dos.competing_alternative_slug) {
      const altId = slugToId.get(dos.competing_alternative_slug);
      if (altId) entry.fallbacks.add(altId);
    }
  }

  for (const wf of paths) {
    for (const step of wf.steps || []) {
      const primaryId = step.stable_id || (step.slug ? slugToId.get(step.slug) : null);
      const fbId = step.fallback_stable_id || (step.fallback_slug ? slugToId.get(step.fallback_slug) : null);
      if (primaryId) {
        const entry = ensure(primaryId);
        entry.paths.add(wf.id);
        if (wf.task_family) entry.tasks.add(wf.task_family);
        if (fbId) entry.fallbacks.add(fbId);
      }
    }
  }

  const nodes = {};
  for (const [id, entry] of byId) {
    nodes[id] = {
      stable_id: entry.stable_id,
      slug: entry.slug,
      title: entry.title,
      access_class: entry.access_class,
      commercial_use: entry.commercial_use,
      tasks: [...entry.tasks].sort(),
      kits: [...entry.kits].sort(),
      tracks: [...entry.tracks].sort(),
      alternatives: [...entry.alternatives].sort(),
      dossiers: [...entry.dossiers].sort(),
      paths: [...entry.paths].sort(),
      fallbacks: [...entry.fallbacks].sort()
    };
  }

  return {
    schema_version: '1.0.0',
    total_tracked_resources: Object.keys(nodes).length,
    nodes,
    paths_index: Object.fromEntries(paths.map((p) => [p.id, p]))
  };
}

/**
 * Recomputes affected recommendations and workflow paths when an offer becomes
 * paid_only, loses commercial_use, drops its limit, or is retired.
 */
function recomputeRestrictionImpact(depMap, input) {
  const {
    stable_id,
    change_type, // 'paid_only' | 'retired' | 'limit_reduced' | 'commercial_use_lost' | 'card_required'
    before = null,
    after = null,
    effective_at = null
  } = input;

  const node = depMap.nodes[stable_id];
  if (!node) {
    return {
      stable_id,
      found: false,
      affected_kits: [],
      affected_tracks: [],
      affected_alternatives: [],
      affected_dossiers: [],
      broken_paths: [],
      remediated_paths: [],
      recommended_fallbacks: []
    };
  }

  const removesFromFree = change_type === 'paid_only' || change_type === 'retired';
  const removesFromCommercial = change_type === 'commercial_use_lost' || removesFromFree;
  const brokenPaths = [];
  const remediatedPaths = [];

  for (const pathId of node.paths) {
    const wf = depMap.paths_index[pathId];
    if (!wf) continue;
    const affectedSteps = (wf.steps || []).filter((s) => s.stable_id === stable_id);
    const stepAssessments = affectedSteps.map((s) => {
      const fbId = s.fallback_stable_id || node.fallbacks[0] || null;
      const fbNode = fbId ? depMap.nodes[fbId] : null;
      const fallbackViable = Boolean(
        fbNode &&
        fbNode.access_class !== 'paid_only' &&
        fbNode.access_class !== 'unavailable' &&
        (!removesFromCommercial || fbNode.commercial_use === 'allowed')
      );
      return {
        step_index: s.step,
        step_title: s.title,
        broken: removesFromFree || (removesFromCommercial && Boolean(wf.requires_commercial_use)) || change_type === 'limit_reduced',
        fallback_stable_id: fbId,
        fallback_slug: fbNode?.slug || s.fallback_slug || null,
        fallback_viable: fallbackViable
      };
    });
    const allHaveFallback = stepAssessments.every((a) => a.fallback_viable);
    const entry = { path_id: pathId, title: wf.title, steps: stepAssessments };
    if (allHaveFallback) remediatedPaths.push(entry);
    else brokenPaths.push(entry);
  }

  const recommendedFallbacks = node.fallbacks
    .map((id) => depMap.nodes[id])
    .filter((n) => n && n.access_class !== 'paid_only' && n.access_class !== 'unavailable')
    .filter((n) => !removesFromCommercial || n.commercial_use === 'allowed')
    .map((n) => ({ stable_id: n.stable_id, slug: n.slug, title: n.title, access_class: n.access_class, commercial_use: n.commercial_use }));

  return {
    stable_id,
    slug: node.slug,
    title: node.title,
    found: true,
    change_type,
    before,
    after,
    effective_at,
    exits_free_recommendations: removesFromFree,
    exits_commercial_recommendations: removesFromCommercial,
    affected_tasks: node.tasks,
    affected_kits: node.kits,
    affected_tracks: node.tracks,
    affected_alternatives: node.alternatives,
    affected_dossiers: node.dossiers,
    broken_paths: brokenPaths,
    remediated_paths: remediatedPaths,
    recommended_fallbacks: recommendedFallbacks
  };
}

module.exports = {
  buildDependencyMap,
  recomputeRestrictionImpact
};
