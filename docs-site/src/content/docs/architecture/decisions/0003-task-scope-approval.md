---
title: 'ADR 0003: Separate task approval from evidence proposals'
description: Require an independently reviewed task-to-criterion binding before checking native evidence proposals.
---

- **Status:** Accepted for the experimental native provenance gate. The graph browser remains the only active preview feature.
- **Decision:** An explicit approval from a trusted caller identifies the session, exact prompt, tool occurrence and reconstructed native task context, and the elicited criterion references. Resolve each reference against a unique item in the specified active rubric version. Do not infer elicitation from catalog membership, tutor prose, or an evidence model's targets.
- **Failure behavior:** Defer when native task context is missing or changed, there is no matching approval, or any approved reference cannot be resolved unambiguously. Bind choice tasks to the verified display order, not just the selected options; bind saved details and practice mode where applicable. An exact match does not establish which surrounding lesson materials the learner saw. Use the rubric's dimension, and pass the approval ID to the provenance-checked result. An approval does not validate a learner response, show that a hint applied, or establish independence.
- **Limits:** Issued scopes are immutable and process-local. This guards against accidental use of raw model output as a scope; it is not authentication or a sandbox. A future review workflow must authorize approvals, provide full task context where available, track approval changes durably, and re-resolve against the applicable catalog before committing evidence. Do not serialize an issued scope or retain learner response text in approvals.
