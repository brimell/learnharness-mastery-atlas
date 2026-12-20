---
title: 'ADR 0006: Guided mastery backfill'
---

A discovery match identifies scope, not performance. Keep the read-only check from ADR 0005. Only an explicit local reviewer judgement, rechecked against the saved task, versioned criterion and exact citation, can record a determinate outcome. Assistance cannot be marked independent. Rebuild a single-task criterion projection from the observation, not from activity or discovery counts. This is not an aggregate learner profile or independent assessment.

Read `reviews.json` v1 as approvals without observations. On the next write atomically replace it with v2, adding at most one observation per approval (source digest, original timestamp, task and context fingerprints, outcome, assistance and a citation fingerprint). The latter binds verified selection or quote coordinates and support without copying excerpts. It is not a signature or an excerpt archive. Older readers reject v2. Back up the plugin data directory before upgrading. Revoke explicitly deletes the approval and its observation. Export by copying `reviews.json` while the plugin is stopped. Treat this file as private learner data. Historical reviews remain visible, not reusable on a changed task or concept version.
