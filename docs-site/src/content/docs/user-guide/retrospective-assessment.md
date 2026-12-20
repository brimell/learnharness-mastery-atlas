---
title: Retrospective assessment
---

**Implemented as an experiment; not available in the plugin UI.** Historical discovery groups reviewed concepts beneath each saved session. A caller can select an individual concept or the whole session (all reviewed concepts shown for that session). It is not historical assessment or evidence backfill.

- **Dry-run preview** lists a bounded page of summaries and reads only those saved sessions without writing anything. It checks candidate eligibility and only reports concept membership when a separately supplied reviewer approval matches the saved task and resolves against the active rubrics for the selected concept. It does not automatically approve tasks, call models, or create evidence. Candidates whose review cannot be resolved are deferred, not treated as gaps in understanding.
- **Plan and enqueue** pin the concept version, selected session IDs, their saved modification timestamps, and an explicit review revision. Each session is one job, whether selected as a whole or through one or more of its concepts. The job scans and checkpoints the reviewed concepts together, so selecting both does not duplicate session work. Repeating the same request does not duplicate jobs. Missing or changed saved sessions are deferred; changed sessions, new session IDs, and changed review revisions require fresh discovery.
- **Completion** saves transcript-free counts (such as review-matched versus deferred) together with job status as a single checkpoint. Cancelled jobs and workers with expired leases cannot commit results.

The experiment does not add an activation hook, UI, or durable approval storage. It does not verify what a response demonstrates, create evidence, or update mastery. Full historical evidence backfill remains planned. See the [technical specification §15](../development/technical-specification/#15-historical-assessment) for the distinction between discovery and backfill.
