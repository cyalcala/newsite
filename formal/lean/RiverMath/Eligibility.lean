import Mathlib

/-!
# RIVER-MATH-03 — free-access eligibility (fail-closed)

Abstract model of `explainEligibility` in `river/shared/eligibility.cjs`, the
single predicate shared by snapshot export, the build, the validator, the
feed and the sitemap. URL safety (`isSafePublicHttpsUrl`) is kept abstract as
`safe`; every theorem holds for any `safe`.

Evidence fields are `Option`s: `none` means the record carries no evidence.
-/

namespace RiverMath.Eligibility

inductive Access
  | osiOpenSource | sourceAvailable | freeHostedNoExpiry | freeTierLimited
  | freeCreditsExpiring | freeTrial | selfHostedComputeCost | personalNoncommercial
  | genuinelyFreeMembership | freePublicWithOptionalPaid | applicationGatedFree
  | freemium | timeLimitedEvent | paidOnly | expired | unknown
  deriving DecidableEq

/-- Classes that can never be published (`EXCLUDED_ACCESS_CLASSES`). -/
def excluded : Access → Bool
  | .paidOnly | .expired | .unknown => true
  | _ => false

structure Resource where
  identityOk : Bool                 -- stable_id, slug, title present
  suppressed : Bool
  statusActive : Bool               -- status absent or 'active'
  canonicalUrl : Option String
  contributorUrl : Option String
  access : Option Access
  accessEvidence : Option String
  licenseEvidence : Option String
  verificationLevelOk : Bool
  evidenceUrls : List String
  verifiedAt : Option ℤ             -- verification.last_verified_at (ms); none = missing/invalid
  eventEnd : Option ℤ               -- ms since epoch; none = not an event
  eventStart : Option ℤ
  safetyFlags : Bool                -- true = at least one blocking flag

variable (safe : String → Bool)

/-- Allowed clock skew for verification timestamps: one day in ms. -/
def skew : ℤ := 86400000

def verifiedOk (now : ℤ) (r : Resource) : Bool :=
  match r.verifiedAt with
  | some v => decide (v ≤ now + skew)
  | none => false

def safeOpt : Option String → Bool
  | some u => safe u
  | none => false

def eventOk (now : ℤ) (r : Resource) : Bool :=
  (match r.eventEnd with
   | some e => decide (now < e)
   | none => true) &&
  (match r.eventStart, r.eventEnd with
   | some s, some e => decide (s < e)
   | _, _ => true)

def eligible (now : ℤ) (r : Resource) : Bool :=
  r.identityOk && !r.suppressed && r.statusActive &&
  safeOpt safe r.canonicalUrl && safeOpt safe r.contributorUrl &&
  (match r.access with
   | some a => !excluded a
   | none => false) &&
  safeOpt safe r.accessEvidence && safeOpt safe r.licenseEvidence &&
  r.verificationLevelOk && verifiedOk now r &&
  (!r.evidenceUrls.isEmpty && r.evidenceUrls.all safe) &&
  eventOk now r && !r.safetyFlags

def defaultVisible (now : ℤ) (r : Resource) : Bool :=
  eligible safe now r && r.access != some .freeTrial

/-! ## Missing evidence never becomes eligibility -/

theorem no_access_class {now : ℤ} {r : Resource} (h : r.access = none) :
    eligible safe now r = false := by
  simp [eligible, h]

theorem no_access_evidence {now : ℤ} {r : Resource} (h : r.accessEvidence = none) :
    eligible safe now r = false := by
  simp [eligible, safeOpt, h]

theorem no_license_evidence {now : ℤ} {r : Resource} (h : r.licenseEvidence = none) :
    eligible safe now r = false := by
  simp [eligible, safeOpt, h]

theorem no_verification_evidence {now : ℤ} {r : Resource} (h : r.evidenceUrls = []) :
    eligible safe now r = false := by
  simp [eligible, h]

theorem no_canonical_url {now : ℤ} {r : Resource} (h : r.canonicalUrl = none) :
    eligible safe now r = false := by
  simp [eligible, safeOpt, h]

/-- One unsafe verification URL is enough to block publication. -/
theorem unsafe_evidence_blocks {now : ℤ} {r : Resource} {u : String}
    (hu : u ∈ r.evidenceUrls) (hs : safe u = false) : eligible safe now r = false := by
  have : r.evidenceUrls.all safe = false := by
    rw [List.all_eq_false]; exact ⟨u, hu, by simp [hs]⟩
  simp [eligible, this]

/-- Paid-only, expired and unknown access are never published. -/
theorem excluded_never_eligible {now : ℤ} {r : Resource} {a : Access}
    (ha : r.access = some a) (hx : excluded a = true) : eligible safe now r = false := by
  simp [eligible, ha, hx]

/-- Suppressed or withdrawn (non-active) resources are never published. -/
theorem suppressed_never_eligible {now : ℤ} {r : Resource} (h : r.suppressed = true) :
    eligible safe now r = false := by simp [eligible, h]

theorem inactive_never_eligible {now : ℤ} {r : Resource} (h : r.statusActive = false) :
    eligible safe now r = false := by simp [eligible, h]

/-- Trials can be eligible but are never shown by default. -/
theorem trial_not_default {now : ℤ} {r : Resource} (h : r.access = some .freeTrial) :
    defaultVisible safe now r = false := by simp [defaultVisible, h]

theorem defaultVisible_imp_eligible {now : ℤ} {r : Resource} :
    defaultVisible safe now r = true → eligible safe now r = true := by
  simp only [defaultVisible, Bool.and_eq_true]; exact fun h => h.1

/-! ## Temporal behaviour -/

/-- An event that has ended is never eligible. -/
theorem ended_event_ineligible {now e : ℤ} {r : Resource} (he : r.eventEnd = some e)
    (h : e ≤ now) : eligible safe now r = false := by
  have : eventOk now r = false := by
    simp [eventOk, he, not_lt.mpr h]
  simp [eligible, this]

/-- A resource without a verification timestamp is never eligible (no
timestamp is ever invented for it). -/
theorem no_verified_at {now : ℤ} {r : Resource} (h : r.verifiedAt = none) :
    eligible safe now r = false := by
  simp [eligible, verifiedOk, h]

/-- A verification timestamp more than one day in the future blocks publication. -/
theorem future_verified_at {now v : ℤ} {r : Resource} (h : r.verifiedAt = some v)
    (hf : now + skew < v) : eligible safe now r = false := by
  have : verifiedOk now r = false := by simp [verifiedOk, h, not_le.mpr hf]
  simp [eligible, this]

/-- Expiry only moves one way: if a resource is eligible at `t₂`, it was
eligible at every earlier `t₁` at which its verification already existed
(within skew). Nothing becomes publishable by waiting. -/
theorem eligible_antitone_time {t₁ t₂ : ℤ} {r : Resource} (ht : t₁ ≤ t₂)
    (hv : ∀ v, r.verifiedAt = some v → v ≤ t₁ + skew)
    (h : eligible safe t₂ r = true) : eligible safe t₁ r = true := by
  have key : eventOk t₂ r = true → eventOk t₁ r = true := by
    unfold eventOk
    cases he : r.eventEnd with
    | none => simp
    | some e =>
      simp only [Bool.and_eq_true, decide_eq_true_eq]
      exact fun ⟨h1, h2⟩ => ⟨lt_of_le_of_lt ht h1, h2⟩
  have kv : verifiedOk t₂ r = true → verifiedOk t₁ r = true := by
    unfold verifiedOk
    cases hr : r.verifiedAt with
    | none => simp
    | some v => simp only [decide_eq_true_eq]; exact fun _ => hv v hr
  simp only [eligible, Bool.and_eq_true] at h ⊢
  tauto

/-! ## Adding evidence can only help; removing it can only hurt -/

def Option.le : Option String → Option String → Prop
  | none, _ => True
  | some a, some b => a = b
  | some _, none => False

/-- `r₁` carries no evidence that `r₂` lacks; all non-evidence fields agree. -/
structure EvidenceLe (r₁ r₂ : Resource) : Prop where
  same_identity : r₁.identityOk = r₂.identityOk
  same_suppressed : r₁.suppressed = r₂.suppressed
  same_status : r₁.statusActive = r₂.statusActive
  same_access : r₁.access = r₂.access
  same_level : r₁.verificationLevelOk = r₂.verificationLevelOk
  same_verified : r₁.verifiedAt = r₂.verifiedAt
  same_event_end : r₁.eventEnd = r₂.eventEnd
  same_event_start : r₁.eventStart = r₂.eventStart
  same_flags : r₁.safetyFlags = r₂.safetyFlags
  same_urls : r₁.evidenceUrls = r₂.evidenceUrls
  canon : Option.le r₁.canonicalUrl r₂.canonicalUrl
  contrib : Option.le r₁.contributorUrl r₂.contributorUrl
  accEv : Option.le r₁.accessEvidence r₂.accessEvidence
  licEv : Option.le r₁.licenseEvidence r₂.licenseEvidence

theorem safeOpt_mono {a b : Option String} (h : Option.le a b) :
    safeOpt safe a = true → safeOpt safe b = true := by
  cases a <;> cases b <;> simp_all [Option.le, safeOpt]

/-- Monotone in evidence: a resource with less evidence is eligible only if the
fuller record is too. Equivalently, deleting evidence never creates
eligibility. -/
theorem eligible_mono_evidence {now : ℤ} {r₁ r₂ : Resource} (h : EvidenceLe r₁ r₂) :
    eligible safe now r₁ = true → eligible safe now r₂ = true := by
  have e : eventOk now r₁ = eventOk now r₂ := by
    simp [eventOk, h.same_event_end, h.same_event_start]
  have v : verifiedOk now r₁ = verifiedOk now r₂ := by simp [verifiedOk, h.same_verified]
  have c1 := safeOpt_mono safe h.canon
  have c2 := safeOpt_mono safe h.contrib
  have c3 := safeOpt_mono safe h.accEv
  have c4 := safeOpt_mono safe h.licEv
  intro h1
  simp only [eligible, Bool.and_eq_true] at h1 ⊢
  rw [← h.same_identity, ← h.same_suppressed, ← h.same_status, ← h.same_access,
    ← h.same_level, ← h.same_urls, ← e, ← h.same_flags, ← v]
  tauto

end RiverMath.Eligibility
