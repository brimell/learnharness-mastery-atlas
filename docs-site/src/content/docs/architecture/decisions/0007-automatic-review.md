---
title: 'ADR 0007: Cheap-slot backfill review'
---

Supersedes the human-only restriction in ADR 0006. A user starts a bounded run for one session and concept. Only the host's configured cheap slot may interpret the task and response. Send one eligible response at a time, not the whole chat. Allow abstention. Treat model output as a proposal, never a score or a source of identifiers. Validate the rubric and citation against the native response and leave assistance unknown. Recheck session and concept before atomically saving the batch. Do not replace existing approvals.

The additive `reviews.json` v2 field `reviewer: cheap-v1` identifies automated rubric and observation generation under prompt/contract v1. Missing means human. Older v2 builds cannot display this distinction. Generated rubric text can contain sensitive material. Source validation does not guarantee educational correctness; keep results inspectable and revocable.
