---
title: Installation
description: Build and install the current graph-browser preview.
---

## Requirements

The project uses Node.js 22+ and npm. Building the plugin also requires the LearnHarness 0.9.2 plugin-authoring bundle (API v1, SDK 1.0.0). The target is a build target; desktop activation has not yet been verified in a disposable profile.

## Build

From the repository root:

```sh
npm install
npm run verify
npm run build:plugin -- /path/to/plugin-authoring
node --test plugin/package.test.cjs
```

The authoring-bundle path must contain `bundle.json`. The plugin build emits `manifest.json`, `main.js`, `backend.cjs`, and `styles.css` under `dist/`.

## Install preview

Copy those four files into `<community plugins directory>/learnharness-mastery-atlas/dist/`, refresh Community plugins in LearnHarness, enable **Mastery Atlas**, and open it from the sidebar. Use synthetic graph content while evaluating the preview. See the [graph browser guide](../user-guide/knowledge-graph/) for current behavior and [host integration](../development/host-integration/) for verified API coverage.

No assessment, retention or recommendation workflow is currently available.
