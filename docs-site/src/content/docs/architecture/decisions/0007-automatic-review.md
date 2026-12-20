---
title: 'ADR 0007: Cheap-slot backfill review'
---

Supersedes the human-only restriction in ADR 0006. One selection-wide action iterates session and concept pairs, retaining batches of up to five requests, with cancellation between batches. Only the host's configured cheap slot may interpret the task and response. Send one eligible response at a time, not the whole chat. Allow abstention. Treat model output as a proposal, never a score or a source of identifiers. Validate the rubric and citation against the native response and leave assistance unknown. Recheck session and concept before atomically saving the batch. Do not replace existing approvals.

The additive `reviews.json` v2 field `reviewer: cheap-v1` identifies automated rubric and observation generation under prompt/contract v1. Missing means human. Older v2 builds cannot display this distinction. Generated rubric text can contain sensitive material. Source validation does not guarantee educational correctness; keep results inspectable and revocable.

For a human-approved scope without an outcome, require explicit opt-in before sending its criterion, dimension and example to the cheap model. The approved-scope v1 contract accepts only abstention or an outcome and citation. Preserve the human rubric and approval time. Record `assessment.reviewer: cheap-scope-v1` on the observation, not the approval, so rubric origin remains human. Older v2 readers can mislabel these mixed reviews as human. Never replace an existing assessment.
