---
title: 'ADR 0008: Concept checks and review timing'
---

Keep a versioned concept checklist separate from task-specific backfill approvals. A task approval does not certify equivalence to a concept skill. Store checklist history, prerequisites and tutor estimates in a single atomic `concept-checks.json` v1 snapshot. Validate the entire candidate change before replacement. Identify a check by session, answer, concept, rubric version and skill. Store source and quote fingerprints rather than transcripts. Bind to statement content, not display names. Require same-answer direct evidence before accepting a separately quoted prerequisite skill. Never propagate credit along graph edges.

Use Atlas criterion and dimension projections, not the reference plugin's numeric scoring engine. Skills currently form one conceptual checklist, not a full multidimensional profile. Independence is a tutor estimate, never assumed from missing metadata. A 45-day reminder since an independent demonstration is a scheduling convention, not a forgetting prediction or a score penalty. Retain historical checks across rubric changes. Exclude unverifiable sources from current results. No claim of educational validity.
