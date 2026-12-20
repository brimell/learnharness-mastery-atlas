---
title: Development overview
---

Mastery Atlas currently contains a host-independent TypeScript domain foundation, prototypes for graph reconciliation and JSON entity persistence, and a LearnHarness graph browser with local review and discovery controls. The complete implementation specification is preserved at [Technical specification](./technical-specification/).

## Verification

From the repository root, `npm run verify` runs the plugin’s host-independent checks. To build the packaged preview, use `npm run build:plugin -- /path/to/plugin-authoring` and `node --test plugin/*.test.cjs`. A passing fake-host package test is not a substitute for desktop activation in LearnHarness.

Contributions should add focused regression tests and update documentation with consequential behavior changes. See [host integration](./host-integration/) and the [roadmap](../project/roadmap/).
