---
title: Roadmap
---

This status reflects the repository’s [`ROADMAP.md`](https://github.com/brimell/learnharness-mastery-atlas/blob/main/ROADMAP.md), not a promise or release schedule.

- **Implemented:** domain entity/rubric contracts and deterministic mastery projection prototype; source validation and host-independent graph reconciliation prototypes with tests; read-only graph-browser preview against LearnHarness 0.9.2 (API v1, SDK 1.0.0); atomic JSON entity-store prototype; entity reconciliation and browsing; mock-host coverage for graph lifecycle and session reads; SDK-backed session summary discovery and on-demand plain-text lookup; provenance-aware extraction and conservative candidate screening for supported saved question answers and practice-thinking text; single-owner job-store prototype with v1→v2→v3 migration, claims, checkpoints, cancellation, retries, and expired-lease recovery.
- **Not yet verified:** installation, activation, browsing, restart persistence, and updates of the exact packaged ZIP in a disposable macOS VM with LearnHarness 0.9.2. Native response compatibility with real desktop records is unverified. Neither the session reader nor the job queue is connected to activation, UI, or background assessment workers. Candidate screening does not produce evidence. Experimental provenance gates check assistance proposals against earlier tutor text and native evidence proposals against verified learner citations. The task-scope resolver requires a separate approval bound to the saved task context (including verified display choices where applicable) and resolves its criteria against exact active rubric versions. These checks do not review tasks automatically, verify what citations demonstrate, or establish independence.
- **Planned:** broader transactional persistence and migrations; bounded scheduling and incremental reconciliation; a trusted task-review workflow and durable approvals, semantic assessment and assistance review, and resolution of ambiguous sources; rubric generation, evidence persistence and profile rebuild; idempotent historical backfill; tutor tools and UI; diagnosis, relationship assessment, retention scheduling and recommendations; methodology evaluation and operational documentation.

### Historical discovery and backfill

- [x] Implement experimental concept-selective historical discovery. It screens a bounded page of saved sessions for one active concept using separately supplied review approvals. Sessions group reviewed concepts; callers can select a concept or the whole session. Deduplicated session jobs are cancellable and recoverable; checkpoints contain counts only.
- [ ] Implement historical evidence backfill. Discovery does not assess responses, produce evidence, or update mastery.

The graph browser is the only end-user preview feature. Historical discovery is not wired into activation or the UI.
