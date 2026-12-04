export type ResourceType =
  | 'public_course'
  | 'free_guide'
  | 'public_creator_resource'
  | 'free_community'
  | 'public_webinar_event'
  | 'professional_pathway'
  | 'free_certification_opportunity'
  | 'repo'
  | 'model'
  | 'tool'
  | 'prompt'
  | 'workflow'
  | 'template'
  | 'tutorial';

export type Journey = 'learn' | 'create' | 'build' | 'earn' | 'connect';

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | 'all_levels' | null;

export type AccessClass =
  | 'osi_open_source'
  | 'source_available'
  | 'free_hosted_no_expiry'
  | 'free_tier_limited'
  | 'free_credits_expiring'
  | 'free_trial'
  | 'self_hosted_compute_cost'
  | 'personal_noncommercial'
  | 'genuinely_free_membership'
  | 'free_public_with_optional_paid'
  | 'application_gated_free'
  | 'freemium'
  | 'time_limited_event'
  | 'paid_only'
  | 'expired'
  | 'unknown';

export type CommercialUse = 'allowed' | 'restricted' | 'noncommercial_only' | 'unknown';

export type OsPlatform =
  | 'linux'
  | 'macos'
  | 'windows'
  | 'web'
  | 'android'
  | 'ios'
  | 'cross_platform';

export type VerificationLevel =
  | 'discovered'
  | 'source_verified'
  | 'editorially_curated'
  | 'hands_on_tested';

export type ResourceStatus = 'active' | 'withdrawn' | 'expired';

export interface ResourceContributor {
  name: string;
  url: string;
}

export interface ResourceAccess {
  class: AccessClass;
  limits: string | null;
  registration_required: boolean | null;
  account_required: boolean | null;
  cost_notes: string | null;
  region: string | null;
  free_portion: string | null;
  upsell: string | null;
  evidence_url: string;
}

export interface ResourceLicense {
  spdx: string | null;
  code: string | null;
  weights: string | null;
  content: string | null;
  commercial_use: CommercialUse;
  evidence_url: string;
}

export interface ResourceRequirements {
  os: OsPlatform[];
  hardware: string | null;
  gpu_required: boolean | null;
  phone_friendly: boolean | null;
  setup: string | null;
}

export interface ResourceEvent {
  starts_at: string | null;
  ends_at: string | null;
  timezone?: string | null;
}

export interface ResourceVerification {
  level: VerificationLevel;
  last_verified_at: string;
  evidence_urls: string[];
}

export interface ResourceMetrics {
  github_stars: number | null;
  forks: number | null;
  archived: boolean | null;
  last_push_at: string | null;
  momentum_score?: number | null;
  momentum_window_days?: number | null;
}

export interface ResourceRank {
  score: number;
  reasons: string[];
}

export interface ResourceRelated {
  kits: string[];
  tracks: string[];
  lab: string[];
}

export interface Resource {
  stable_id: string;
  slug: string;
  title: string;
  summary: string;
  canonical_url: string;
  source_id: string;
  contributor: ResourceContributor;
  resource_type: ResourceType;
  journeys: Journey[];
  categories: string[];
  tags: string[];
  use_cases: string[];
  skill_level: SkillLevel;
  audience: string[];
  access: ResourceAccess;
  license: ResourceLicense;
  requirements: ResourceRequirements;
  event: ResourceEvent | null;
  verification: ResourceVerification;
  first_discovered_at: string;
  upstream_updated_at: string | null;
  first_published_at: string;
  updated_at: string;
  metrics: ResourceMetrics | null;
  rank: ResourceRank;
  related: ResourceRelated;
  status?: ResourceStatus;
  suppressed?: boolean;
  content_version?: number;
  safety_flags?: string[];
}

export type SourceKind =
  | 'github_api'
  | 'curated_allowlist'
  | 'official_docs'
  | 'university_course'
  | 'huggingface'
  | 'rss'
  | 'community'
  | 'other_allowlisted';

export type ComplianceState =
  | 'needs_review'
  | 'allowed'
  | 'conditional'
  | 'awaiting_permission'
  | 'blocked'
  | 'deprecated';

export type OperationalState =
  | 'candidate'
  | 'shadow'
  | 'active'
  | 'review_due'
  | 'degraded'
  | 'quarantined'
  | 'paused'
  | 'retired';

export type Cadence = '30m' | 'hourly' | 'daily' | 'weekly' | 'manual';

export interface TermsEvidence {
  url: string;
  sha256: string;
  captured_at: string;
  robots_checked: boolean;
  notes?: string;
}

export interface RateBudget {
  requests_per_hour: number;
  requests_per_run: number;
  min_interval_seconds?: number;
}

export interface SourceEntry {
  source_id: string;
  name: string;
  kind: SourceKind;
  allowed_hosts: string[];
  allowed_endpoints?: string[];
  terms_evidence: TermsEvidence;
  collection_allowed: boolean;
  publication_allowed: boolean;
  compliance_state: ComplianceState;
  operational_state: OperationalState;
  content_scope: 'metadata_only';
  rate_budget: RateBudget;
  cadence: Cadence;
  kill_switch: boolean;
  lease_expires_at: string;
  opt_out?: boolean;
  notes?: string;
}

export interface SourcesRegistry {
  schema_version: '1.0.0';
  updated_at: string;
  sources: SourceEntry[];
}

export type PipelineStatus = 'ok' | 'stale' | 'paused' | 'degraded';

export interface SnapshotCounts {
  active: number | null;
  fetched: number | null;
  observed: number | null;
  qualified: number | null;
  held: number | null;
  quarantined: number | null;
  withdrawn: number | null;
  expired: number | null;
  first_published: number | null;
  updated: number | null;
  replayed: number | null;
}

export interface UnavailableEntry {
  stable_id: string;
  slug: string;
  title: string;
  reason: 'withdrawn' | 'expired';
  alternative_stable_id: string | null;
  at: string;
}

export interface CatalogChange {
  stable_id: string;
  action: 'published' | 'updated' | 'withdrawn' | 'expired';
  at: string;
  catalog_version: number;
}

export interface CatalogSnapshot {
  schema_version: '1.0.0';
  catalog_version: number;
  generated_at: string;
  last_success_at: string | null;
  last_attempt_at: string | null;
  pipeline_status: PipelineStatus;
  counts: SnapshotCounts;
  resources: Resource[];
  unavailable: UnavailableEntry[];
  changes: CatalogChange[];
}

export interface CatalogVersionInfo {
  catalog_version: number;
  generated_at: string;
  last_success_at: string | null;
  pipeline_status: PipelineStatus;
}

export type CandidateState =
  | 'fetched'
  | 'observed'
  | 'candidate'
  | 'qualified'
  | 'quarantined'
  | 'held'
  | 'rejected'
  | 'published'
  | 'updated'
  | 'withdrawn'
  | 'expired';

export type IntentAction = 'publish' | 'update' | 'withdraw' | 'expire';
export type IntentState = 'staged' | 'sent' | 'confirmed' | 'uncertain' | 'blocked';
export type RunStatus =
  | 'ok'
  | 'partial'
  | 'failed'
  | 'skipped_not_configured'
  | 'lock_held'
  | 'paused';

export interface LakeSourceRow {
  source_id: string;
  kind: string;
  endpoint: string | null;
  collection_allowed: number;
  rate_budget_per_hour: number;
  cursor_json: string | null;
  etag: string | null;
  cursor_updated_at: string | null;
  health: string;
  consecutive_failures: number;
  paused: number;
  updated_at: string;
}

export interface LakeFetchRow {
  id: number;
  source_id: string;
  fetch_url: string;
  http_status: number | null;
  fetched_at: string;
  etag: string | null;
  payload: string;
  payload_sha256: string;
  upstream_body_sha256: string | null;
  truncated: number;
  bytes: number;
  expires_at: string | null;
}

export interface LakeCandidateRow {
  id: number;
  stable_id: string;
  canonical_url: string;
  canonical_url_hash: string;
  source_id: string;
  upstream_id: string | null;
  title: string;
  summary: string;
  resource_type: string;
  access_class: string;
  license_spdx: string | null;
  license_evidence_url: string | null;
  free_access_evidence_url: string | null;
  first_discovered_at: string;
  upstream_updated_at: string | null;
  last_verified_at: string;
  first_published_at: string | null;
  sighting_count: number;
  last_seen_at: string;
  state: CandidateState;
  state_reason: string | null;
  policy_version: string;
  content_version: number;
  metadata_json: string;
}

export interface LakeSightingRow {
  id: number;
  candidate_id: number;
  fetch_id: number | null;
  source_id: string;
  seen_at: string;
}

export interface LakeDecisionRow {
  id: number;
  candidate_id: number;
  from_state: string | null;
  to_state: string;
  policy_version: string;
  reason: string;
  decided_at: string;
  run_id: string | null;
}

export interface LakePublicationIntentRow {
  intent_key: string;
  candidate_id: number;
  stable_id: string;
  content_version: number;
  action: IntentAction;
  payload_json: string;
  payload_sha256: string;
  state: IntentState;
  attempts: number;
  last_error_redacted: string | null;
  staged_at: string;
  sent_at: string | null;
  confirmed_at: string | null;
  catalog_version: number | null;
}

export interface LakeRunRow {
  id: string;
  job: string;
  started_at: string;
  finished_at: string | null;
  status: RunStatus;
  stats_json: string | null;
}

export interface LakeLeaseRow {
  name: string;
  holder: string;
  fencing_token: number;
  expires_at: string;
}

export interface LakeCursorRow {
  cursor_key: string;
  cursor_value: string;
  updated_at: string;
}

export interface LakeMigrationRow {
  id: string;
  applied_at: string;
}

export interface RawCandidateInput {
  stable_id?: string;
  upstream_id?: string | null;
  slug?: string;
  title: string;
  summary: string;
  canonical_url: string;
  source_id: string;
  contributor: ResourceContributor;
  resource_type: ResourceType;
  journeys?: Journey[];
  categories?: string[];
  tags?: string[];
  use_cases?: string[];
  skill_level?: SkillLevel;
  audience?: string[];
  access: Partial<ResourceAccess> & { class?: AccessClass; evidence_url?: string };
  license?: Partial<ResourceLicense>;
  requirements?: Partial<ResourceRequirements>;
  event?: ResourceEvent | null;
  verification?: Partial<ResourceVerification>;
  first_discovered_at?: string;
  upstream_updated_at?: string | null;
  first_published_at?: string;
  updated_at?: string;
  metrics?: Partial<ResourceMetrics> | null;
  related?: Partial<ResourceRelated>;
  status?: ResourceStatus;
  suppressed?: boolean;
  content_version?: number;
  safety_flags?: string[];
  conflicts?: string[];
  evidence_history?: Array<{
    observed_at: string;
    stars?: number | null;
    forks?: number | null;
    release_count?: number;
  }>;
  documentation_signals?: {
    has_readme?: boolean;
    has_quickstart?: boolean;
    has_examples?: boolean;
    has_limits_documented?: boolean;
  };
  adoption_signals?: {
    phone_friendly?: boolean;
    gpu_required?: boolean;
    web_accessible?: boolean;
  };
  distinctiveness_score?: number;
}
