# Direct resource access review

The user’s mobile screenshots showed that the catalog required scrolling through the whole filter form before seeing a resource. The cards also put the publisher action below access details and secondary text. The revised flow keeps search visible, opens filters on request and puts a direct publisher link near the top of each card. Home discovery cards retain the River detail link and add a separate publisher action.

## Tested journey

A search for “bulk image resizer” placed the direct publisher action completely inside the first viewport at 320 × 568, 390 × 844 and 1280 × 800. Each measured publisher button was 44 pixels high. The 320-pixel render put the button at 520–564 pixels. The detail page put the same action at 486–530 pixels. These positions represent the measured result and viewport. Longer titles and unusually short viewports can change the position.

- [320-pixel catalog](evidence/direct-catalog-320.webp)
- [390-pixel detail](evidence/direct-detail-390.webp)
- [Desktop catalog](evidence/direct-catalog-1280.webp)

The publisher opens in a separate tab. A River detail remains available for cost, account, hardware and licence checks. The “Back to catalog” link reconstructs the previous same-origin catalog query, including its filters. An external landing or direct link falls back to the catalog home.
