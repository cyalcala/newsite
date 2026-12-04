# AI Freebies River release review

The review build contains 162 qualified entries, six outcome kits, three learning tracks and six deterministic browser tools. Its portfolio case study and closing QR slide are included for owner review. The checked-in catalog is version 1, published locally at `2026-11-28T08:29:14.835Z`. See the [snapshot](../../data/freebies/catalog.snapshot.json) and [pipeline benchmark](benchmark.md).

## Evidence for the review

- [Actual desktop, mobile, keyboard focus and failure-state captures](evidence/)
- [Sharing links and verified closing slide](sharing/README.md)
- [Role-to-evidence map and limitations](role-evidence.md)
- [Source smoke checks](evidence/source-smoke.md)
- [Verification and reproduction commands](../handoff/VERIFICATION_STATUS.md)

## What the review exercised

| Perspective | Observed behavior | Review limit |
| --- | --- | --- |
| First visit and visual clarity | The desktop illustration remains visible alongside the searchable promise. At 390 px the compact header, search and Start Here are visible before scrolling. | Human five-second comprehension and preference are unmeasured. |
| Beginner | Start Here offers three direct picks and the five journeys. A 390 px scripted visit reached the verified Elements of AI source link in 6.272 s cold and 2.109 s warm under throttling. | The timing is an automated local task. |
| Creator and technical evaluator | Search leads to resource detail with original links, requirements, access and license evidence. Creative and no-GPU filters, share actions and the ComfyUI brief were exercised. | Resource notes reflect source verification. The review did not run each third-party product. |
| Freelancer, educator and founder | The Filipino starter kit links directly to VA Freelance Hub. A share recipient can land on a kit and find a clear next action without a River account. | No job, certification, participation or hiring outcomes were measured. |
| Returning visitor and interruption | Version checks preserve the current query and focus. Stale and failed updates leave the published catalog usable. The gateway tests receipt reconciliation, overlapping runs and recovery after a failed catalog batch. | Provider quota and live recovery timing require the isolated rehearsal. |
| Recruiter or referral recipient | Methodology links to the case study, where actual features and project evidence explain the direction, contributions and limits. The case uses the portfolio contact flow. | External enterprise delivery and real referrals are not demonstrated. |

## Performance and accessibility

Lighthouse CI ran three simulated mobile runs per route using Chromium, with a separate catalog recheck after the heading fix. The configured thresholds were performance 90, accessibility 95 and CLS 0.1. All six routes passed.

| Route | Performance | Accessibility | LCP | TBT | CLS |
| --- | ---: | ---: | ---: | ---: | ---: |
| River home | 92 | 100 | 3,235 ms | 51 ms | 0.0007 |
| Catalog | 97 | 100 | 2,108 ms | 2 ms | 0 |
| Elements of AI detail | 100 | 100 | 1,506 ms | 3 ms | 0.0005 |
| Filipino Starter Path | 100 | 100 | 1,506 ms | 0 ms | 0.0133 |
| AI Lab | 97 | 100 | 1,654 ms | 0 ms | 0.085 |
| Portfolio case study | 100 | 100 | 1,356 ms | 0 ms | 0.0006 |

The home LCP is above 2.5 s in this lab profile. The field p75 LCP, INP and CLS targets require production traffic. The anti-slop pass also found four skipped heading levels. Semantic headings were added to the catalog, release history, and standalone kits and tracks indexes and the targeted recheck passed.

The landing HTML is about 16 KB raw and 4.3 KB when gzip-compressed locally. River CSS is about 39.2 KB raw and 6.2 KB gzip, and River JS is 54.4 KB raw and 13.1 KB gzip. The two AVIF art layers total about 40.5 KB. The 390 KB raw catalog index loads independently of first paint, with a 51.3 KB gzip equivalent and a first-page fallback in the HTML.

## Browser and design audit

The full local matrix passed all 774 cases without retries. The first hosted PR run passed 772 and surfaced two timing issues. Firefox scroll anchoring could shift the catalog when an update arrived, so the update button now appears outside document flow. The motion test now waits for fonts before navigating. Cached 304 responses are checked separately from cold HTTP 200 responses in the accessibility sweep. The 48 affected scenarios passed after the fixes across all six profiles. See the [compiled results](evidence/verification.json) and [hosted run](https://github.com/cyalcala/newsite/actions/runs/46127036788).

Impeccable 4.11.1 reported 789 warnings and 169 advisories with exit 2. The four skipped headings from the first audit were resolved. The largest repeated findings were section-padding detection, the intentional warm paper palette, and glow styles inherited from the shared portfolio stylesheet. The rendered River sections use explicit padding. The inherited glow rule does not appear on the reviewed River pages. The remaining notices cover compact typography and two editorial wording flags. See [the actual render captures](evidence/) and [rule counts](evidence/verification.json).

Wrangler’s local Pages emulator matched route status, MIME types and River cache and security headers. The existing portfolio tree was checked against `main`, including byte identity for the portfolio Lab, shared assets and existing media. The only existing HTML changes were the planned footer link and Work entry.

## Owner sign-off

The local review uses scripted browser scenarios and objective measurements. Independent creative, UX and technical sign-off, human screen-reader and phone-camera checks, and any visitor feedback belong to the owner’s release review. The public portfolio claims, template redistribution rights, remote rehearsals and provider quota remain under the [owner gate](NEXT_STEPS.md).

## Reference-aligned homepage revision

The revised homepage uses the supplied 1280 × 720 composition. Search, eight shortcuts, four verified discovery cards, the publication panel and the featured collection are present in the first desktop view. Mobile uses the same elements in a narrower layout. Publication dates and card details are drawn from the current 162-resource snapshot. The illustration was recreated from the reference, so individual art details differ. See [the desktop and mobile captures](evidence/README.md).

The river now uses one 3.8-second shimmer and a stored preference below the homepage content. Device reduced-motion settings prevent animation. The preference accurately reports when that setting is active. The revised browser tests also check the exact destinations for all eight shortcuts and keep the five canonical journeys reachable.

The standard build, validation, CSS lint, 110 unit/integration tests and eight offline Jev checks passed. The first 252-case browser sweep passed 250 cases and exposed a Firefox crash in a chained test locator. The final affected suite passed all 24 cases across Chromium, Firefox and WebKit desktop and mobile, including Axe scans of 14 routes. The release candidate retains the existing Pages portfolio and API artifacts.

Three mobile Lighthouse runs each scored 90 for performance and 100 for accessibility. Median lab LCP was 3.465 s and median CLS was 0.0077. Field performance is unmeasured. A scoped Impeccable run reported 54 warnings and one advisory after two gradient contrast issues were corrected. The remaining findings largely concern the reference’s edge glow and compact typography. The desktop and mobile captures were examined after the layout and loading changes.
