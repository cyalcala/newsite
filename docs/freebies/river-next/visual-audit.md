# River visual preservation

The reference is the tracked artifact from main commit `34af74d6604f141ea46646b977921fc0cde4657f` on 5 December 2026. Its homepage serves snapshot v17 and shows 277 source-checked resources. A read-only public request on the audit date found snapshot v15 with 262 resources on the live homepage. The live River About HTML differed only in its deployment-specific portfolio stylesheet URL. Compare this branch with its actual main ancestor.

## What the baseline protects

| Surface | Existing design and behavior |
| --- | --- |
| River home | The headphone-wearing explorer sits beside the sleeping orange-and-white cat on the left bank. Pink blossom branches frame the skyline. A bright mountain sits behind the updates rail. The turquoise water carries the discovery grid into the foreground. The search occupies quiet sky in the middle. Preserve the original desktop and mobile compositions, including the existing phone crop. |
| Hero interactions | Search, category links, eight shortcuts, card saving, contributor links, responsive menus and a subtle finite water shimmer. The device motion preference and explicit pause setting act on the original water layer. |
| Catalog and resource detail | Deep-blue scenic masthead, search before filters, collapsed native disclosures and pale reading surfaces. Category illustrations, account and access disclosures, verification dates and primary publisher actions belong together. |
| River About | Bricolage Grotesque display, Public Sans body, blue headings and ivory reading surface. Preserve all copy, links, navigation, disclosures, shared typography and page interactions. |
| Portfolio About, portfolio and case study | Preserve existing rhythm, portrait, narratives, media, font files, accessible menu and contact flow. The River case study remains in its portfolio context. |
| Learning, discovery, Field Kit, Pocket Guide and Lab | Preserve journey artwork, category silhouettes, visual evidence, editorial layouts and existing local controls. The gallery script also captures catalogue emptiness, stale and unavailable data, keyboard focus, expanded menus and default-motion rendering. |

The machine inventory names each of the 375 existing HTML outputs and stores its SHA-256 digest. It includes 46 source files, 116 emitted visual or behavioral assets and 56 generated Open Graph images. Original artwork, local fonts, styles, scripts, media and downloads have separate entries. Static source references are recorded when filenames occur literally. Some templates construct their filenames from resource types. The original asset provenance and design system describe those roles and the five riverside journey motifs.

[Machine inventory](protected-baseline.json) · [Art provenance](../../../assets/freebies/provenance.md) · [Design system](../design-system.md)

## Review the protected compositions

| Surface | Desktop | Mobile |
| --- | --- | --- |
| River | [1280 px](river-desktop.webp) | [390 px](river-mobile.webp) |
| River About | [1280 px](river-about-desktop.webp) | [390 px](river-about-mobile.webp) |
| Portfolio About | [1280 px](portfolio-about-desktop.webp) | [390 px](portfolio-about-mobile.webp) |
| River case study | [1280 px](case-study-desktop.webp) | [390 px](case-study-mobile.webp) |

## Reproduce

Run with the repository's locked dependencies, Node 22 and matching Playwright Chromium.

```sh
mkdir -p /tmp/river-next-reference
git archive 34af74d6604f141ea46646b977921fc0cde4657f build | tar -xf - -C /tmp/river-next-reference
node scripts/river-visual-baseline.mjs capture /tmp/river-next-reference/build /tmp/river-next-gallery
npm run build
node --test tests/unit/freebies/visual-preservation.test.cjs
node scripts/river-visual-baseline.mjs compare /tmp/river-next-reference/build build
```

Capture records use viewport snapshots on both sizes for each HTML page except the résumé redirect. The inventory covers that redirect's bytes and the destination PDF. Twelve anchor routes receive full-page captures. Fixture responses exercise catalog health states without contacting a provider. The clock, device scale, loaded fonts, motion preference and browser engine are controlled. Full-page screenshots and raw RGBA SHA-256 digests are indexed by route and device in the generated gallery. Compressed WebP copies support human review. Pixel comparisons run against the immutable reference in the same browser process. They compare raw pixels before WebP encoding, with zero tolerance.

The home menu comparison checks every original link and its order and permits the single Flow entry appended to each device's menu. The closed homepage and both About pages retain strict pixel checks. The byte guard covers all pre-existing HTML and the recorded assets. The asset guard includes the 56 emitted Open Graph PNGs.

## Capture evidence, December 5

Chromium 159.0.8154.6 produced 384 captures per device. That includes 374 page entries, nine named state fixtures and one open home menu. The anchored full pages include both About pages and the River case study. The 768 route/state receipts include dimensions, device and raw pixel hash. The large review gallery is reproducible with the command above. Its first pass used natural lazy-image loading. For the zero-tolerance full-page comparisons, the harness subsequently waits for all images, including below-the-fold images, to decode before comparison. A comparison of the immutable baseline with itself then passed every visual and menu check.

[Capture receipts](baseline-captures.json)

The separate home and Flow screenshots show two contexts for the same characters. On desktop the original homepage places them beside the search and category links. On the new workspace the artwork sits in its own frame, leaving the photo chooser unobstructed. On the 390 px workspace the frame, heading and chooser fit within one viewport. The existing phone home retains its original responsive artwork and navigational hierarchy.

[Flow at 390 px](flow-390.webp) · [Flow at 1280 px](flow-1280.webp)
