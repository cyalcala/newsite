# What AI Freebies River demonstrates

Evidence is from the self-directed November 28, 2026 review build. Cyrus Alcala set the brief and owns release approval. Implementation and verification were agent-assisted. The River’s original guides, selection and organization are distinct from the upstream courses, tools and communities they reference.

| Role lens | Inspectable evidence | Demonstrated | Outside this evidence |
| --- | --- | --- | --- |
| Forward Deployed Engineering and AI implementation | [Case study HTML](../../build/work/ai-freebies-river/index.html), [source-to-publication flow](reference-architecture.md), [gateway verification](../../tests/integration/river/publish-and-cli.test.mts), [local benchmark](benchmark.md) | Translating learner and operator needs into a static-first system. Local intake, qualification, receipt-backed publication, browsing and failure recovery. | External enterprise client deployment, stakeholder discovery with a client, adoption or production SLAs. |
| Knowledge management and enablement | [ComfyUI source brief](../../build/freebies/r/comfyui/index.html), [Filipino Starter Path](../../build/freebies/kits/filipino-starter-path/index.html), [source policy](source-policy.md), [data contract](data-contract.md) | Taxonomy, outcome search, practical learning sequence, access and license provenance, correction and withdrawal. The seed includes 162 active records and 27 represented sources. | Organization-wide knowledge governance, staff training results or authorship of upstream courses. |
| Process improvement and operations | [Benchmark and process map](benchmark.md), [operations runbook](runbook.md), [receipt reconciliation tests](../../tests/integration/river/publish-and-cli.test.mts) | Fixing a measured import bottleneck, separating request budgets from local input, tracing exceptions and rerunning without duplicate publication. | Production savings, headcount, ROI, or people management. |
| Product delivery, technical writing and automation | [Live-in-build AI Lab](../../build/freebies/lab/index.html), [browser scenarios](../../tests/e2e/tier4-scenarios.spec.mjs), [sharing pack](sharing/README.md), [setup](setup.md) | Six local tools, mobile pathways, release checks, and steps for independent operation. The choice of deterministic tools keeps automation usable without an inference API. | Paid conversion, external user feedback, or qualification for a particular vacancy. |

The public path runs from the River’s methodology page to the case study. The case study uses the portfolio’s existing inquiry flow.

## Resource-library evidence

- Knowledge curation and research — the [dated public-offer matrix](public-offer-research.md) connects public descriptions to independently written examples and records unknown prices and terms.
- Technical writing and product delivery — six [original practice files](../../assets/freebies-sharing/river-library) pair a worked input with a result that the reader can check. The comparison worksheet uses pesos, and the client brief and subtitles use Taglish or Tagalog.
- Workflow automation — [the restricted public-intake command](../../river/public-intake.ts) detects source changes within a hard budget. The [download checks](../../tests/unit/content/library.test.cjs) exercise the shipped intake logic. Changes must pass the existing publication gateway.
