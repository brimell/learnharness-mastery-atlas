---
title: 'ADR 0001: Plugin-owned JSON entity snapshot'
description: Record why the preview uses a host-independent JSON persistence prototype.
---

- **Status:** Accepted for the current preview; not a decision for future assessment persistence.
- **Context:** LearnHarness’s public authoring contract documents a plugin data directory and atomic-write guidance, but does not establish SQLite support or native dependency behavior.
- **Decision:** Keep host data behind an adapter and persist the preview’s reconciled entity snapshot as versioned JSON in the plugin-owned data directory. Use atomic replacement and a backup recovery copy.
- **Consequences:** The approach is inspectable and portable for the small read-only entity index. It does not provide a complete transactional assessment store, multi-process writer coordination, or deletion/export workflows. ADR 0002, “Durable jobs in the JSON snapshot,” extends this approach for the job-store prototype. Re-evaluate it before implementing evidence persistence.
- **Evidence:** [Host integration capability matrix](../../development/host-integration/) and [technical specification](../../development/technical-specification/).
