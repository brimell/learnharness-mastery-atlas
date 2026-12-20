---
title: Evidence interpretation and assessment
---

**Design specification, not implemented workflow.** A future assessment pipeline is intended to extract learner-authored evidence from eligible sources, validate source references and rubric versions, and record specific criterion-level outcomes with provenance. Model interpretation must be constrained to validated structured output; models must not directly decide final mastery scores.

The design distinguishes demonstrated, partial and not-demonstrated outcomes from uncertainty and assistance. Assisted performance must not be credited as independent performance. Contradictory evidence and original timestamps should be preserved. A model’s inability to find evidence does not establish a deficiency.

Guided backfill accepts manual rubric criteria and checks citation provenance. A reviewer must explicitly confirm an outcome to save it. The projection covers only the reviewed task and criterion, not overall mastery. See [ADR 0006](../../architecture/decisions/0006-guided-backfill/).
