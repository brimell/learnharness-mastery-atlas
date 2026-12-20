---
title: Privacy and security
---

Atlas reads graph propositions and reads saved sessions for review, source verification and optional chat updates. It does not write to the host graph. Automatic review covers every selected item (each selected session against all active concepts, or each selected concept across the filtered sessions). Each eligible task and concept pair can send the concept name and statement, task prompt and context, and learner response or selected options to the LearnHarness cheap model provider. Provider policies and charges apply. Backfill does not call a model on activation, preview, discovery or human review. Separately enabled background drafting can run on activation and graph events. Enable **Use human review for mastery backfill** before selecting a session to keep review local.

The plugin stores review metadata, fingerprints, outcomes and rubric text locally. Generated criteria and examples can include sensitive material even though the plugin does not archive transcripts. Protect backups, use synthetic test data and do not publish private records. Model output is checked for valid references and citations, not semantic correctness.

The host authoring API does not sandbox trusted local plugin code. Restrict plugin access, use public APIs and plugin-owned paths, and inspect generated packages before distribution. See the [host capability matrix](../development/host-integration/) and the [technical specification](../development/technical-specification/).

## Concept checklists

Background drafting is off by default. Enabling it sends up to 12 graph IDs and statements per request to the configured cheap model, subject to host background permission and possible charges. Up to five requests per run on enable, activation or graph-related events. Statements over 1,000 characters are skipped. Disable to cancel. **Draft all now** is a separate one-time run without the five-request limit. Generated skills are untrusted and may contain sensitive content. Check or override them before relying on a tutor estimate.

Tutor tools receive the current session ID from LearnHarness. Pending checks can return short question and response excerpts within the same conversation. Concept records store skills, reasons, links, timestamps, outcomes and source identifiers/fingerprints, not raw quotes. The local snapshot includes graph text, folder names, assessment summaries and evidence identifiers. Treat exports and the data directory as private. A deleted session stops contributing on refresh but does not erase the plugin's history.


**Scan saved chats** sends eligible saved tutor prompts and written learner answers across all sessions to the cheap model with concept IDs, statements and checklist skills. **Update from new chats** separately opts into sending responses dated from activation of this setting, on saved turns in the affected chat. These are background requests, independent of the Backfill human review setting. Each answer may require one call per eight concepts. Provider fees may be substantial. Stop a run to prevent further requests; this cannot recall data already sent. The opt-in timestamp, up to 10,000 completed request fingerprints and cited check metadata are stored locally, not the raw transcripts.
