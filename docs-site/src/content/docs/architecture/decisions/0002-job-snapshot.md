---
title: 'ADR 0002: Durable jobs in the JSON snapshot'
description: Keep job state and entity data in one atomic, single-owner snapshot while assessment is still under development.
---

- **Status:** Accepted for the job-store prototype. No background worker is active in the preview.
- **Decision:** Extend the existing plugin-owned snapshot to schema v2. Decode v1 with an empty job collection and persist v2 only on the first successful mutation, preserving the previous valid primary as a backup. Serialize graph and job writes through the same store instance and publish in-memory changes only after the primary replacement succeeds.
- **Recovery:** Claiming checks expired leases and either makes the job eligible again with its last committed checkpoint or fails it when its attempts are exhausted. An attempt number fences checkpoint, completion, and failure writes. Cancellation clears the lease and persists a terminal state; a future worker must still stop in-flight work cooperatively.
- **Limits:** One open writer per path, with no cross-process lock. Each mutation rewrites the snapshot; this is for small queues, not high-throughput use. Recovering from a corrupt primary may restore the previous snapshot and lose the latest mutation. Enqueue deduplication does not guarantee exactly-once work; workers must make effects idempotent. Evidence, session state, and job completion still need a joint transaction before assessment runs.
- **Data:** Store only small scalar scheduling parameters, references, and checkpoint cursors. Do not put learner text or credentials in these fields. Use fixed failure categories rather than persisting exception messages.
