---
title: Privacy and security
---

Atlas reads graph propositions and reads saved sessions on demand. It does not write to the host graph. Running automatic review sends the selected concept name and statement, task prompt and context, and learner response or selected options to the LearnHarness cheap model provider. Provider policies and charges apply. No model calls occur on activation, preview, discovery or human review. Enable **Use human review for mastery backfill** before selecting a session to keep review local.

The plugin stores review metadata, fingerprints, outcomes and rubric text locally. Generated criteria and examples can include sensitive material even though the plugin does not archive transcripts. Protect backups, use synthetic test data and do not publish private records. Model output is checked for valid references and citations, not semantic correctness.

The host authoring API does not sandbox trusted local plugin code. Restrict plugin access, use public APIs and plugin-owned paths, and inspect generated packages before distribution. See the [host capability matrix](../development/host-integration/) and the [technical specification](../development/technical-specification/).
