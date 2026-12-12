# River Next design council

Recorded 5 December 2026 for the additive River Next surfaces: `/freebies/tools/`, the palette, the drop zone, workflows, Canvas, Passport, Compass, Signal and Pocket. The [design review](design-review.md#design-council) holds the earlier council table. This file re-resolves those pins, adds role-scoped guidance, and records which recommendations were accepted and which were rejected. Nothing was cloned, installed or executed. Each instruction file was read through `gh api repos/OWNER/REPO/contents/PATH?ref=SHA` and base64-decoded.

## Decision hierarchy

Recommendations are weighed in this order:

1. Owner requirements
2. Protected River art: the cat, the girl, the river, both About pages, and existing pages unchanged ([visual-audit.md](visual-audit.md))
3. The existing [design system](../design-system.md)
4. Accessibility, security and user needs
5. Measured performance ([quality.md](quality.md))
6. Advisory skills (this council)

A skill rule that conflicts with a higher tier is rejected, whatever its quality.

## Pinned sources

All 7 repositories resolved. None is UNAVAILABLE.

| Repository | Default branch | HEAD SHA (commit date, UTC) | License (API SPDX) | File read |
|---|---|---|---|---|
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill/blob/952435f63acece7d2fcb4b4d3c1786c1c43603e0/skills/taste-skill/SKILL.md) | main | `952435f63acece7d2fcb4b4d3c1786c1c43603e0` (2026-11-26T23:58:09Z) | MIT | `skills/taste-skill/SKILL.md` (tasteskill 2.5) |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark/blob/04977e15f3dfd6ee4b74c887dac3eb52665d6c92/skills/hallmark/SKILL.md) | main | `04977e15f3dfd6ee4b74c887dac3eb52665d6c92` (2026-11-11T11:56:04Z) | MIT | `skills/hallmark/SKILL.md` |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable/blob/fd00b34ef636a3b69b82e500b18370664dc9274e/.agents/skills/impeccable/SKILL.md) | main | `fd00b34ef636a3b69b82e500b18370664dc9274e` (2026-12-05T02:15:03Z) | Apache-2.0 (repo has `NOTICE.md`) | `.agents/skills/impeccable/SKILL.md`; upstream `package.json` = 4.13.1 |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/81926e821c58e2fd2072db285ff21ae68c19d01f/.claude/skills/ui-ux-pro-max/SKILL.md) | main | `81926e821c58e2fd2072db285ff21ae68c19d01f` (2026-12-05T01:04:30Z) | MIT | `.claude/skills/ui-ux-pro-max/SKILL.md` |
| [anthropics/skills](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/frontend-design/SKILL.md) | main | `c82f95bc9d46711013adb11f692bcd915f559ce0` (2026-12-04T17:28:56Z); last commit touching `skills/frontend-design` was `41bbe19d1a1a7eaab5e7bb9050a417e5c6cffc8f` (2026-09-03) | The repo API reports no SPDX. `skills/frontend-design/LICENSE.txt` is Apache License 2.0 (header verified), and SKILL.md says "Complete terms in LICENSE.txt". | `skills/frontend-design/SKILL.md` |
| [emilkowalski/skills](https://github.com/emilkowalski/skills/blob/f2a50de0df80919bea4a498af1c7d2b38bce5ebf/skills/emil-design-eng/SKILL.md) | main | `f2a50de0df80919bea4a498af1c7d2b38bce5ebf` (2026-12-02T15:34:16Z) | MIT | `skills/emil-design-eng/SKILL.md` |
| [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/README.md) | main | `434b7f91364665f2f733b310ec54809bf8f37937` (2026-10-05T20:49:17Z) | MIT | `README.md` |

These SHAs match the pins in design-review.md, so no drift has occurred since that review.

**Impeccable version.** `package.json` pins `"impeccable": "4.11.1"` as a devDependency, and the installed `node_modules/impeccable` is also 4.11.1. The SKILL.md text read here comes from upstream 4.13.1 and is advisory only. Do not upgrade the pin as part of this council; any upgrade is a separate, tested change.

## Role-scoped guidance

### Taste Skill (Leonxlnx): visual editor for first screens

- One idea per screen. For tools, the first viewport is the task: a heading, the drop zone and one primary action.
- "Every visual renders, never an empty ground" at 1440/1024/768/390. Tool previews and empty states must render real content or a designed empty state.
- Keep equal left and right content edges in the tools grid and on tool pages.
- Show the real thing. A tool page previews actual output from the user's input, not decoration.
- **Accepted:** single focal task per screen; checks at multiple widths; real output previews.
- **Rejected:**
  - Mandatory hover micro-animations and dealt "moments": they conflict with Emil's frequency rule and with reduced motion on Operate surfaces.
  - The ban on captions under visuals: accessibility and verification evidence need captions.
  - Photography- and shader-led heroes: they would compete with protected River art.
  - The `deal.mjs` / `gate.mjs` scripts and the Node/Chrome toolchain: no execution, per this brief.

### Hallmark (Nutlope): anti-default floor

- Every color and font goes through tokens. Reuse River's existing custom properties and add no literal colors to new CSS.
- Never use `transition: all`, and never animate `width`/`height`/`top`/`left`.
- Use `overflow-x: clip`, not `hidden`. Use `minmax(0, 1fr)` grid tracks for image-bearing tool cards.
- `:focus-visible` on every interactive element, appearing instantly. Reduced-motion fallbacks. Content visible without script.
- Never invent a metric, testimonial or count. This matches the AGENTS.md no-fabrication rule.
- **Accepted:** items 1–2, 4–8 and 14 of "The Floor" applied to new CSS.
- **Rejected:**
  - "Never one italic word inside a roman heading" and the ban on middle-dot meta strings, where they would alter River's protected wordmark or existing patterns.
  - The required CSS stamp line.
  - `sloplint.mjs` execution.
  - The Together AI comp step.
  - Theme dealing.
  - Its own text limits it to new designs and to runs where the user names Hallmark.

### Impeccable (pbakaus): Operate-mode critic

- Treat `/freebies/tools/` as **Operate** mode: "Scanability, consistency, native expectations… outrank expression." River's brand lives in precise details.
- "Refinement preserves; redesign replaces." River Next is refinement and extension. The incumbent identity, copy and behavior outside scope stay as they are.
- "The brief wins." Owner requirements override pattern warnings.
- Inspect the actual rendered states before editing: empty, loaded, error, done, long filenames, and 390 px.
- **Accepted:** Operate framing, preservation rule, rendered-state critique.
- **Rejected:**
  - Running the `scripts/impeccable context` launcher or downloading its binary. The repo's pinned 4.11.1 CLI stays as it is; it is not upgraded to 4.13.1.
  - Replacing or generating `DESIGN.md`/`PRODUCT.md`, because `docs/freebies/design-system.md` is canonical.

### UI/UX Pro Max (Next Level Builder): accessibility and interaction checklist

- Work through the categories in its stated priority order: accessibility (4.5:1 contrast, labels, keyboard), then touch (44×44 px, 8 px spacing, loading feedback), then performance (CLS < 0.1, reserved space).
- Mobile-first, with no horizontal scroll and zoom never disabled.
- Forms: visible labels, errors next to the field, helper text, progressive disclosure for tool options.
- Navigation: predictable Back, deep links for tool parameters and palette queries.
- Don't rely on color alone. This applies to type-mismatch and incompatibility states.
- **Accepted:** the priority-ordered checklist as review criteria for the tool templates.
- **Rejected:**
  - The Python style/palette search database and CLI.
  - The "Generate Design System" step, because River already has one.
  - Emoji or stock icon sets.
  - The GSAP presets, which would add a runtime dependency.

### Anthropic Frontend Design: subject-grounded composition and copy

- Ground choices in the subject: novice Filipino creators finishing a real deliverable for free. The hero of a tool page is its live result.
- Visual structure is information. Use numbered markers only for real sequences, such as workflow steps, and never decoratively on tool grids.
- Motion only answers user action. No scroll-in fades on tool cards.
- Copy: name things the way users understand them ("Combine photos into a PDF", not "image pipeline"). A CTA says exactly what happens. The action keeps its name throughout ("Download PDF" → "PDF downloaded"). Errors explain and direct, without apology.
- "Spend your boldness in one place." On River that place is the existing illustrated art. Tool surfaces stay quiet.
- **Accepted:** copy rules, structure-as-information, the restraint principle.
- **Rejected:**
  - "Take aesthetic risk" and new typefaces: the existing Bricolage Grotesque / Public Sans families are kept.
  - The two-pass new-palette plan: the palette is fixed by the design system.

### Emil Kowalski: interaction polish

- Frequency decides animation. The palette (opened 100+ times a day) and keyboard-initiated actions get **no animation**.
- Purposeful motion only, for state change or spatial continuity. Use ease-out for entering elements and keep UI animation under 300 ms.
- Buttons give immediate press feedback. Never animate from `scale(0)`.
- Use CSS transitions over keyframes so interruptible UI stays interruptible, for example tray panels.
- Tooltips: delay the first one, then show subsequent ones immediately. Inline help is preferred.
- **Accepted:** the frequency table, the duration and easing caps, and press feedback, all within reduced-motion rules.
- **Rejected:**
  - The "Initial Response" persona script and the mandatory Before/After review table as a process requirement. The table is fine in docs but not required.
  - Spring and blur effects that would need a library or main-thread JS.
  - Any change to the existing homepage water-motion behavior (protected).

### Vercel web-interface-guidelines: interaction contract

- Keyboard works everywhere, following the WAI-ARIA patterns. Move focus into the palette dialog and return it on close.
- URL as state: deep-link the tool, its parameters, the palette query and the workflow selection.
- Mobile `<input>` font ≥ 16 px. Never disable zoom. Don't block paste. Hit targets ≥ 24 px, and ≥ 44 px on mobile.
- Announce async updates through `aria-live` (processing done, errors). Keep loading labels ("Processing…") with the ellipsis character.
- "Don't use the main thread for expensive work": Web Workers. This matches the River contract engine.
- Gestures have alternatives. Drag-and-drop and reordering must also work with click/tap and keyboard.
- Confirm destructive actions or provide Undo (clearing the Canvas tray, favorites, Passport import overwrite).
- **Accepted:** all of the above as acceptance criteria. They overlap competitive-audit.md rows #3, #4, #6 and #11.
- **Rejected:**
  - The `maximum-scale=1` viewport alternative, because zoom must stay enabled.
  - Overscroll suppression on `<html>`, which could alter protected page behavior.
  - React-specific advice (nuqs, React Scan), because River is static Node/CommonJS with no framework.

## Consolidated decisions for River Next surfaces

| Decision | Sources | Tier that settled it |
|---|---|---|
| Tool pages are quiet Operate surfaces; the illustrated art keeps the visual identity | Impeccable, Anthropic, Taste | Protected art > advisory |
| No animation on the palette or keyboard actions; reduced motion completes every task | Emil, Vercel, Hallmark | Accessibility |
| Tokens only and no new fonts in new CSS | Hallmark, Anthropic | Design system |
| Native picker plus drop plus paste, with keyboard and tap alternatives | UI/UX Pro Max, Vercel | Accessibility / user needs |
| Workers for processing, zero runtime third-party requests | Vercel; owner free-tier rule | Owner / security |
| No invented counts, ratings or freshness | Hallmark, AGENTS.md | Owner |
| No skill installers, scripts, binaries or AI comp services executed; impeccable stays at 4.11.1 | All | Owner / security |

## License note

These observations are independently written summaries; no upstream text is redistributed beyond short quotations. Any future redistribution must follow the original licenses:

- MIT: retain the copyright and permission notice.
- Apache-2.0 (impeccable, anthropics/skills frontend-design): include the license, preserve NOTICE text where applicable, and mark modified files.
