---
title: Configuration
description: Current plugin configuration and operational boundaries.
---

The current preview has no end-user settings for assessment, model selection, retention or recommendations. It reads the graph through the LearnHarness public API and stores its entity snapshot beneath the plugin-owned data directory.

The supported build is pinned to LearnHarness 0.9.2 (API v1, SDK 1.0.0). Check the exact authoring bundle used to build the package. Do not copy files into host-reserved data paths. The preview reads sessions on demand in History and Jobs. It stores local approvals and discovery checkpoints, but does not call models or mutate the host graph.

For installation commands, see [Installation](./installation/). For the API capability limits, see [Host integration](../development/host-integration/).
