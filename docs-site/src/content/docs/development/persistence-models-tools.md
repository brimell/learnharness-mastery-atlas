---
title: Persistence, models and tutor tools
---

**Current implementation:** the plugin-owned JSON snapshot supports entity reconciliation and browsing. Internally, schema v2 adds durable job records, idempotent enqueue, atomic claims and checkpoints, cancellation, scheduled retries, and expired-lease recovery. Schema v3 adds historical discovery jobs and transcript-free per-session result checkpoints, grouping all reviewed concepts from a selected session. V1 and v2 snapshots upgrade to v3 on the first successful write. [ADR 0002](../architecture/decisions/0002-job-snapshot/) and [ADR 0004](../architecture/decisions/0004-concept-selective-historical-discovery/) describe the limits. Jobs supports single scans and user-started batches of up to five due attempts. Local approvals and explicitly confirmed task outcomes use a separate `reviews.json` v2 snapshot. Proposal previews are not saved. See [ADR 0006](../architecture/decisions/0006-guided-backfill/) for the v1 upgrade and privacy limits.

**Concept checks:** see [ADR 0008](../architecture/decisions/0008-concept-checks/) for the separate concept index, archive and recovery procedure. Back up the entire plugin data directory. See [host integration](./host-integration/) for registered tools.

**Planned:** broader persistence schemas and migrations; continuous assessment scheduling; model orchestration behind a gateway. The names and contracts in the [technical specification](./technical-specification/) are proposed design, not registered tools. SQLite support and multi-process writer guarantees are not established by the host contract.

Keep domain logic independent of LearnHarness, persistence, model APIs and UI. Validate external and model input before persistence, preserve provenance and avoid logging learner-sensitive content.
