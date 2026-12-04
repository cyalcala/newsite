# Direct resource access review

The user’s mobile screenshots showed that the catalog required scrolling through the whole filter form before seeing a resource. The cards also put the publisher action below access details and secondary text. The revised flow keeps search visible, opens filters on request and puts a direct publisher link near the top of each card. Home discovery cards retain the River detail link and add a separate publisher action.

## Tested journey

A search for “bulk image resizer” placed the direct publisher action completely inside the first viewport at 320 × 568, 390 × 844 and 1280 × 800. Each measured publisher button was 44 pixels high. The 320-pixel render put the button at 516–560 pixels. The detail page put the same action at 486–530 pixels. These positions represent the measured result and viewport. Longer titles and unusually short viewports can change the position.

- [320-pixel catalog](evidence/direct-catalog-320.webp)
- [390-pixel detail](evidence/direct-detail-390.webp)
- [Desktop catalog](evidence/direct-catalog-1280.webp)

The publisher opens in a separate tab. A River detail remains available for cost, account, hardware and licence checks. The “Back to catalog” link reconstructs the previous same-origin catalog query, including its filters. An external landing or direct link falls back to the catalog home.

## Release checks

The revised discovery flows passed 222 browser regression checks. The final build passed 12 direct-flow checks on Chromium, Firefox and WebKit on desktop and mobile, including Axe, keyboard filter activation, state return and one-tap publisher navigation. All 164 repository tests, static validators and CSS lint passed.

The catalog uses the platform font and a small local reset in its River stylesheet. It no longer needs the shared portfolio stylesheet or its fonts. The search index and viewport-appropriate art start loading from the document head. The standard local server transfers 629 KB of uncompressed catalog JSON. The existing production edge transfers about 75 KB with negotiated Brotli. The mobile audit uses the existing thresholds and a local fixture that negotiates Brotli for that endpoint, while using the ordinary server for all other files.

The three-run mobile audit passed. Median performance was 91 on the homepage, 96 on the searched catalog and 95 on the sample detail page. Median accessibility was 100 on all three. Lighthouse measures a simulated phone. The live visitor experience on physical phones and real mobile networks remains unmeasured. [Per-run figures](evidence/direct-access-lighthouse.json).

Cloudflare published the redesigned River on 29 November. The production smoke check matched 34 endpoints to the package, plus the catalog query URL, canonical redirect and missing-route response. The studio homepage matched its pre-release HTML after normalizing edge email encoding. [Production evidence](evidence/direct-access-production.json).
