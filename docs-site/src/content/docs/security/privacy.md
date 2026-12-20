---
title: Privacy and security
---

The current preview reads graph propositions and stores an entity snapshot in its plugin-owned data directory. It does **not** read session transcripts, invoke models, or write to the host graph. Use synthetic data for testing. Do not publish private learner data, credentials, transcripts, local environment files or sensitive development artifacts.

Future transcript assessment is not implemented. The design treats graph and transcript text as untrusted input, calls for validating model output and source references, minimizing persisted transcript content, excluding sensitive content from logs, respecting model permissions and resource limits, and preserving evidence provenance. These are requirements for future work, not guarantees of currently available functionality.

The host authoring API does not sandbox trusted local plugin code. Restrict plugin access, use public APIs and plugin-owned paths, and inspect generated packages before distribution. See the [host capability matrix](../development/host-integration/) and the [technical specification](../development/technical-specification/).
