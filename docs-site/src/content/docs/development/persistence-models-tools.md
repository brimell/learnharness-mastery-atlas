---
title: Persistence, models and tutor tools
---

**Current implementation:** a versioned, plugin-owned JSON entity snapshot with atomic-write/recovery prototype, entity batch reconciliation and active entity browsing. The preview does not store assessment records, transcripts, or model outputs.

**Planned:** broader persistence schemas and ordered migrations; rubric and evidence services; bounded/resumable background jobs; model orchestration behind a gateway; and tutor tools that share application services. The names and contracts in the [technical specification](./technical-specification/) are proposed design, not registered tools. SQLite support and multi-process writer guarantees are not established by the host contract.

Keep domain logic independent of LearnHarness, persistence, model APIs and UI. Validate external and model input before persistence, preserve provenance and avoid logging learner-sensitive content.
