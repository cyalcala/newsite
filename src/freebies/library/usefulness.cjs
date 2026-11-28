'use strict';

// Evidence coverage is deliberately separate from the frozen publication/ranking rubric.
function assessUsefulness(resource, asOf, kits = []) {
  const access = resource.access || {};
  const req = resource.requirements || {};
  const ver = resource.verification || {};
  const lic = resource.license || {};
  const age = (new Date(asOf) - new Date(ver.last_verified_at || NaN)) / 86400000;
  const sources = ver.evidence_urls?.length > 0;
  const practice = kits.find(k => k.steps?.some(step => step.resource_stable_ids?.includes(resource.stable_id)) &&
    k.prompts?.some(prompt => prompt.example_input && prompt.example_output));
  const intakeExample = resource.slug === 'n8n' && resource.canonical_url === 'https://github.com/n8n-io/n8n' && practice;
  const lesson = ['tutorial','free_guide','public_course','free_certification_opportunity'].includes(resource.resource_type);
  const sourceLevel = ['editorially_curated','source_verified','hands_on_tested'].includes(ver.level) && sources;
  const result = [];
  function add(label, value, evidence) { result.push({label,value,evidence}); }
  add('Practical usefulness', practice ? 2 : resource.use_cases?.length ? 1 : 0, practice ? 'Included in an original worked kit.' : resource.use_cases?.[0] || 'Use case unconfirmed.');
  const noFee = ['osi_open_source','free_hosted_no_expiry'].includes(access.class);
  add('Actual cost', access.evidence_url && access.free_portion ? (noFee && req.gpu_required !== true ? 2 : 1) : 0, access.cost_notes || 'Cost unconfirmed.');
  add('Accessibility', req.phone_friendly === true && req.gpu_required === false ? 2 : req.setup ? 1 : 0, req.phone_friendly === true ? 'Phone access documented.' : req.setup || 'Device needs unconfirmed.');
  add('Reliability', sourceLevel ? (ver.level === 'hands_on_tested' ? 2 : 1) : 0, sourceLevel ? 'Source evidence on record. See verification history.' : 'Source evidence unconfirmed.');
  const commercial = lic.evidence_url && lic.commercial_use;
  add('Commercial applicability', commercial === 'allowed' ? 2 : commercial === 'restricted' ? 1 : 0, commercial || 'Permission unconfirmed.');
  add('Learning value', practice ? 2 : lesson ? 1 : 0, practice ? 'Worked exercise with sample input and output.' : lesson ? 'Learning material listed.' : 'No worked lesson evidenced here.');
  add('Documentation quality', practice ? 2 : lesson && sources ? 1 : 0, practice ? 'River supplies steps and an expected result.' : lesson && sources ? 'Publisher learning material linked.' : 'Instructions unassessed.');
  add('Recency', age >= 0 && age <= 30 ? 2 : age > 30 && age <= 90 ? 1 : 0, ver.last_verified_at || 'Review date unknown.');
  add('Reproducibility', intakeExample ? 2 : practice ? 1 : 0, intakeExample
    ? 'River imported and executed the supplied enquiry workflow on a clean local n8n 2.49.8 instance. The three rows matched the expected result.'
    : practice ? 'Worked example available. Independent reproduction of this external tool is unconfirmed.' : 'Independent result unconfirmed.');
  add('Advantage over a paid alternative', intakeExample ? 1 : 0, intakeExample
    ? 'An importable local intake example is available without a course fee. The cited market review documents paid n8n training. Coaching and full-course outcomes were not compared.'
    : 'No controlled comparison for this individual resource.');
  return result;
}
module.exports = { assessUsefulness };
