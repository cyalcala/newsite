# AI Freebies River sharing kit

[Download the 1600 × 900 closing slide](../../../assets/freebies-sharing/closing-slide-qr.png). The slide includes a high-contrast QR code, a readable URL and the curator’s name. It fits a standard 16:9 presentation.

Suggested closing line: “If you want a place to start, AI Freebies River collects free AI tools, courses and practical guides. Check the access and device notes before you choose one.”

| When someone asks for… | Share after release approval |
| --- | --- |
| A first resource selected for beginners | [Start Here](https://cyrusalcala.com/freebies/start/) |
| A phone-friendly VA pathway | [Filipino Starter Path](https://cyrusalcala.com/freebies/kits/filipino-starter-path/) |
| A practical video workflow | [AI Filmmaking on a Budget](https://cyrusalcala.com/freebies/kits/ai-filmmaking-on-a-budget/) |
| A repository’s license and setup details | [ComfyUI resource brief](https://cyrusalcala.com/freebies/r/comfyui/) |
| Evidence about how the River was built | [Portfolio case study](https://cyrusalcala.com/work/ai-freebies-river/) |

The slide encodes `https://cyrusalcala.com/freebies/` directly. The offline test decodes the actual PNG at 1600 and 640 px. The browser scenario checks cold 390 px arrival on the same path in the local build. Physical-device QR scanning and a production URL check remain part of the owner’s release gate.

Regenerate and verify with Node 22:

```sh
node scripts/generate-freebies-slide.cjs
node --test tests/unit/freebies/sharing.test.cjs
```
