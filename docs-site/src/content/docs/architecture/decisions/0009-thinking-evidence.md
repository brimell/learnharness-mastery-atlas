---
title: 'ADR 0009: Cognitive processes are evidence labels, not ranks'
---

Use the revised Bloom taxonomy (Anderson and Krathwohl, eds., *A Taxonomy for Learning, Teaching, and Assessing*, 2001). Remember, understand, apply, analyze, evaluate and create describe different thinking processes, not a numerical mastery ladder. The taxonomy is not Justin Sung’s invention. Relational practice and higher-order prompts are Atlas design choices informed by the project's learning goals, not a validated diagnostic method.

A skill check or task observation may add one `process` to the existing record, without changing its identity. No tag means unclassified. Never infer a process from a rubric verb, check mode, answer length or selection. Require a learner-authored citation. Preserve evidence IDs by process, outcome and assistance. A process does not certify others. Keep review timing and deterministic criterion confidence separate. Suggested practice is not evidence, and a missed check is not a diagnosis. Backfill remains task-specific rather than silently mapping prior approvals onto a different rubric.

The next backfill write migrates v1 or v2 `reviews.json` to v3. Existing rows keep their original timestamps, reviewer versions and missing process tags. The v2 prompts use `cheap-v2` and `cheap-scope-v2` to distinguish them from pre-classification prompts. A model can abstain from classification separately from assessment. The v2 tutor and drafting instructions encourage comparison, integration and application where appropriate. Concept ledger checks accept an optional process, and existing checks are never regraded on load.
