---
title: Configuration
description: Current plugin configuration and operational boundaries.
---

Backfill uses the LearnHarness cheap model slot by default. **Run automatic review** sends selected task data to that provider and may incur charges. To use local forms instead, enable **Use human review for mastery backfill** in Mastery Atlas settings and start a new selection. The plugin stores this preference in `review-settings.json`.

The supported build is pinned to LearnHarness 0.9.2 (API v1, SDK 1.0.0). Check the exact authoring bundle used to build the package. Do not copy files into host-reserved data paths. The preview reads sessions on demand in History and Jobs. It stores local approvals and discovery checkpoints, but does not mutate the host graph.

For installation commands, see [Installation](./installation/). For the API capability limits, see [Host integration](../development/host-integration/).
