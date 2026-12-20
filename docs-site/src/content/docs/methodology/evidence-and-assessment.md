---
title: Evidence interpretation and assessment
---

**Implemented for user-initiated backfill.** For eligible saved native responses, automatic review proposes one criterion and a cited outcome, or abstains. With explicit permission it can instead apply an existing human-approved criterion that has no outcome. The plugin checks the task, rubric reference and learner citation before saving an observation with the original response time. Deterministic rules project the criterion level; the model does not assign a mastery score.

The design distinguishes demonstrated, partial and not-demonstrated outcomes from uncertainty and assistance. Assisted performance must not be credited as independent performance. Contradictory evidence and original timestamps should be preserved. A model’s inability to find evidence does not establish a deficiency.

Task backfill checks citation provenance for both model-generated and manually confirmed outcomes. Automatic review leaves assistance unknown. See [ADR 0007](../architecture/decisions/0007-automatic-review/). The projection covers only the reviewed task and criterion, not overall mastery. See [ADR 0006](../architecture/decisions/0006-guided-backfill/).
