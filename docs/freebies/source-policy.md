# AI Freebies River — Source, License & Quality Policy (Deliverable D4)

**Document Status:** Phase-A Frozen Governance Policy  
**Date:** 2026-11-28  
**Registry Schema:** [`docs/freebies/schemas/sources.registry.schema.json`](./schemas/sources.registry.schema.json)  
**Resource Schema:** [`docs/freebies/schemas/resource.schema.json`](./schemas/resource.schema.json)

---

## 1. Source Registry Governance & Content Rights

All automated and curated ingestion lanes are governed by `content/freebies/sources.registry.json` (reviewed via Pull Request in git):

- **`content_scope: "metadata_only"`**: River stores only concise original/attributed summaries, structured requirements, access conditions, license metadata, and canonical provenance URLs.
- **Explicit Prohibitions:**
  - Zero scraping of paid or private materials (paid Discord/Skool vaults, private classrooms, Patreon/member dumps).
  - Zero automated account joins, membership bypass, or member-data harvesting.
  - Zero full-course, full-PDF, or full-README rehosting without verified redistribution rights.
  - Zero execution of code found in discovered repositories.
  - Public availability ≠ authorization for bulk harvesting or republication; every source entry requires a captured `terms_evidence` URL, SHA-256 hash, timestamp, and `robots_checked` record.

---

## 2. Two-Axis Source Permission Model

Collection authority and publication authority are strictly independent:

1. **Axis 1 — Collection (`collection_allowed`, `operational_state`):** Governs whether an adapter may fetch metadata within `rate_budget` and `cadence`.
2. **Axis 2 — Publication (`publication_allowed`, `compliance_state`, `lease_expires_at`, `opt_out`, `kill_switch`):** Governs whether qualified records from that source may enter the D1 catalog.

**Publication Gate Rule (Fail-Closed):**  
A candidate from `source_id` may be published **only** if ALL conditions hold at server time:
- `source_id` exists in `catalog_sources` / `sources.registry.json` (unknown source = **deny**; no legacy fallback).
- `publication_allowed === true`.
- `compliance_state` ∈ `{"allowed", "conditional"}`.
- `operational_state === "active"` (rejects `candidate`, `shadow`, `review_due`, `degraded`, `quarantined`, `paused`, `retired`).
- `kill_switch === false` and `opt_out !== true`.
- `lease_expires_at > server_now` (default evidence lease: **180 days**).

When evidence is valid but any publication-axis check fails, the candidate transitions to **`held`** (not `quarantined`) and is surfaced in honest per-source held-supply notices.

---

## 3. Access & License Classification Policy

### 3.1 Access Classes (16 Valid Values)

| Class | Publicly Eligible? | Default Catalog Visible? | Meaning & Disclosure Rule |
|---|---|---|---|
| `osi_open_source` | Yes | Yes | OSI-approved open-source license verified via `license.evidence_url`. |
| `source_available` | Yes | Yes | Public source code under non-OSI license; disclose commercial/redistribution limits. |
| `free_hosted_no_expiry` | Yes | Yes | Hosted free offering with no stated expiration; disclose account/region/usage terms. |
| `free_tier_limited` | Yes | Yes | Ongoing free tier with documented rate/quota/resolution caps. |
| `free_credits_expiring` | Yes | Yes | Introductory free credits with explicit amount/expiry disclosure. |
| `free_trial` | Yes (opt-in only) | **No** | Excluded from default catalog, Today's Flow, and RSS; visible **only** via explicit `?access=free_trial` opt-in filter. Never presented as a permanent freebie. |
| `self_hosted_compute_cost` | Yes | Yes | Free software requiring user hardware/cloud compute; never labeled zero total cost. |
| `personal_noncommercial` | Yes | Yes | Free for personal/educational use; commercial restrictions prominently disclosed. |
| `genuinely_free_membership` | Yes | Yes | Free public community/membership without paywall; disclose registration/account requirement before click. |
| `free_public_with_optional_paid` | Yes | Yes | Substantive public free tier/content alongside clearly separated optional paid upgrades. |
| `application_gated_free` | Yes | Yes | Free if accepted via public application; never promise acceptance. |
| `freemium` | Yes | Yes | Core workflow usable free with gated pro capabilities disclosed upfront (`free_portion` + `upsell`). |
| `time_limited_event` | Yes (while unexpired) | Yes | Public webinar/workshop/cohort; automatically invalidated when `event.ends_at <= now`. |
| `paid_only` | **No** | **No** | Strictly excluded by `isPublicEligible()`. |
| `expired` | **No** | **No** | Excluded from catalog; shared links render honest `noindex` unavailable notice. |
| `unknown` | **No** | **No** | Quarantined until free-access evidence is verified. |

### 3.2 Licensing Policy
- **Separate Tracking:** `license.code`, `license.weights`, `license.content`, `license.spdx`, and `license.commercial_use` are recorded separately.
- **No Presumed Open Source:** Public GitHub visibility ≠ open source. SPDX tags are a starting point, never proof of weights/dependency licenses. Missing license → `spdx: null`, `commercial_use: "unknown"`.
- **Mandatory Evidence:** Both `access.evidence_url` and `license.evidence_url` must be safe public `https://` URLs.

---

## 4. Verification Levels

Automated metadata checks MUST NEVER be presented as hands-on testing:
1. `discovered` — Automated or initial intake observation; not yet source-verified.
2. `source_verified` — Canonical URL, free-access terms, and license evidence verified from official upstream sources.
3. `editorially_curated` — Reviewed for practical usefulness, prerequisites, limitations, and journey/kit placement.
4. `hands_on_tested` — Directly executed or tested in a documented environment with recorded notes (never assigned automatically).

---

## 5. 100-Point Source Quality Rubric

| Criterion | Weight | Evaluation Focus |
|---|---|---|
| Usefulness | **25** | Solves a concrete visitor outcome (learning, creation, building, earning, connecting). |
| Source credibility | **15** | Official project, university, maintainer, or reputable independent contributor. |
| Documentation quality | **15** | Clear setup instructions, prerequisites, limits, and examples. |
| Genuine free accessibility | **15** | Meaningful value reachable without misleading paywalls or hidden fees. |
| Maintenance evidence | **10** | Recent releases, non-archived status, or active curriculum maintenance. |
| Ease of adoption | **10** | Reasonable onboarding; phone-friendly / low-hardware paths noted accurately. |
| License clarity | **5** | Clear `code` / `weights` / `content` terms and commercial-use evidence. |
| Distinctiveness | **5** | Non-redundant capability or superior accessibility over existing entries. |
| **Total** | **100** | **Critical Override:** Safety, terms, spam, scam, or free-access-truth failures ALWAYS block/quarantine regardless of score. |

---

## 6. Cadence, Revalidation & Takedown Procedure

- **Budget-Calibrated Cadence:** GitHub incremental discovery `30–60m`, official releases `hourly`, educational sources & volatile offers `daily`, established resources `weekly`.
- **Revalidation:** Automated checks expire ended `time_limited_event` entries, mark archived/deleted repos, and re-verify volatile freebies.
- **Corrections & Takedown (`/freebies/about/`):** Any contributor or visitor can request a correction or removal. Verified takedowns insert into `catalog_suppressions` (`reason: "takedown" | "opt_out" | "owner"`), prevent re-activation, bump `catalog_version`, invalidate caches, and leave an honest `noindex` tombstone or alternative link.
