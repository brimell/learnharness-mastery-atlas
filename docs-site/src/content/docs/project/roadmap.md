---
title: Roadmap
---

This status reflects the repository’s [`ROADMAP.md`](https://github.com/brimell/learnharness-mastery-atlas/blob/main/ROADMAP.md), not a promise or release schedule.

- **Implemented:** domain entity/rubric contracts and deterministic mastery projection prototype; source validation and host-independent graph reconciliation prototypes with tests; read-only graph-browser preview against LearnHarness 0.9.2 (API v1, SDK 1.0.0); atomic JSON entity-store prototype; entity reconciliation and browsing; mock-host coverage for graph lifecycle and session reads; SDK-backed session summary discovery and on-demand plain-text lookup; provenance-aware extraction of supported saved question answers and practice-thinking text when records are unambiguous.
- **Not yet verified:** desktop activation and graph browsing in a disposable LearnHarness profile. The session reader is not connected to activation, UI, or background assessment jobs and does not classify evidence eligibility or assistance.
- **Planned:** broader transactional persistence and migrations; bounded scheduling and incremental reconciliation; eligibility and assistance classification; rubric generation, evidence persistence and profile rebuild; idempotent historical backfill; tutor tools and UI; diagnosis, relationship assessment, retention scheduling and recommendations; methodology evaluation and operational documentation.

The graph browser is the only end-user preview feature. No unchecked roadmap item is represented as implemented.
