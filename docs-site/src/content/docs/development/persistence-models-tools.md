---
title: Persistence, models and tutor tools
---

**Current implementation:** the plugin-owned JSON snapshot supports entity reconciliation and browsing. Internally, schema v2 adds durable job records, idempotent enqueue, atomic claims and checkpoints, cancellation, scheduled retries, and expired-lease recovery. V1 snapshots upgrade on the first successful write. ADR 0002, “Durable jobs in the JSON snapshot,” describes the limits. No worker is wired into the desktop preview; the preview does not store assessment records, transcripts, or model outputs.

**Planned:** broader persistence schemas and migrations; rubric and evidence services; bounded background workers; model orchestration behind a gateway; and tutor tools that share application services. The names and contracts in the [technical specification](./technical-specification/) are proposed design, not registered tools. SQLite support and multi-process writer guarantees are not established by the host contract.

Keep domain logic independent of LearnHarness, persistence, model APIs and UI. Validate external and model input before persistence, preserve provenance and avoid logging learner-sensitive content.
