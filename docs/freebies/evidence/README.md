# Rendered review evidence

Captured from the local generated site with the 162-record snapshot on November 28, 2026. The desktop viewport is 1280 × 720 and the mobile viewport is 390 × 844. Capture mode uses reduced motion for repeatable rendering.

| View | Desktop | Mobile |
| --- | --- | --- |
| River home, reference-aligned revision | [Home](river-reference-desktop.webp) | [Home](river-reference-mobile.webp) |
| River home, initial release | [Home](river-desktop.webp) | [Home](river-mobile.webp) |
| Discovery and navigation | [Learn](learn-desktop.webp) | [Keyboard focus and open menu](mobile-menu-focus.webp) |
| Catalog | [Video search](catalog-video-desktop.webp) | [No results](catalog-empty-mobile.webp), [stale with usable catalog](catalog-stale-mobile.webp), [update error and retry](catalog-error-mobile.webp), [available update](catalog-update-mobile.webp) |
| Resource and pathway | [ComfyUI brief](detail-desktop.webp) | [Filipino Starter Path](kit-mobile.webp) |
| AI Lab | | [Tools](lab-mobile.webp) |
| Portfolio case study | [Case study](case-study-desktop.webp) | [Case study](case-study-mobile.webp) |

The stale, update-error and available-update views deliberately intercept the local version response. Other captures use the checked-in catalog. To regenerate the screenshots, build and run `node scripts/capture-freebies-evidence.mjs`.

## Review observations

- **Visual.** The reference-aligned desktop revision places the full scene, search, shortcuts, live discovery cards and the sidebar in the first 1280 × 720 view. At 390 px the hero crop preserves the explorer and four shortcuts fit per row. The remaining captures show the initial release and its still-current catalog, Lab, and case study surfaces.
- **Task flow.** The mobile slow-connection run used a Pixel 7 profile at 390 × 844, 180 ms latency, 768 kbps download, and 4× CPU slowdown. It followed Home → Start Here → Elements of AI. The verified original-source link was ready at 6.272 s cold and 2.109 s warm. These are scripted local timings.
- **Accessibility.** The browser capture verified keyboard opening and Escape closure with restored menu focus. The cross-engine suite covers mobile tap sizes, zoom-width equivalents, document landmarks, focus and reduced motion. A human screen-reader review is part of the independent release review.
- **Data and safety.** The stale capture shows publication status alongside existing rows. The error fixtures exercise request failure without blanking the catalog. The staged catalog pipeline checks source authority, eligibility and the schema before writing, and verifies eligible data again on export.

See [the release review](../final-review.md) for the test and audit outcomes, and [the closing slide](../sharing/README.md) for QR verification.
