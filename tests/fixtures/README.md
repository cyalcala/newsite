# Test Fixtures (`tests/fixtures/`)

All fixtures in this directory are **synthetic test data only**. They exist solely to exercise River schemas, eligibility predicates, build contracts, pipeline failure injection (Q1–Q13), and UI edge cases offline without touching production or external APIs.

Rules:
- Never ship `tests/fixtures/` data in `data/freebies/` or `build/`.
- Use clearly synthetic domain names (`*.invalid`, `synthetic-test.example` avoided where placeholder checks run — prefer `synthetic.test` / `river-fixture.org` only in isolated test objects, never in shipped catalog files) or valid structural examples marked `synthetic:*` / `fixture:*`.
- Each milestone owns its own subfolder under `tests/fixtures/` (e.g., `tests/fixtures/m2/`, `tests/fixtures/m4/`) while `tests/fixtures/synthetic.cjs` provides shared contract-compliant builders frozen in M1.
