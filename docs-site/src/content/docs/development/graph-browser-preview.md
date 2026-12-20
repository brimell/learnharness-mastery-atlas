---
title: Graph browser preview
description: Current behavior and manual desktop smoke-test procedure.
---

# Graph browser preview

Mastery Atlas appears in the LearnHarness sidebar. Its **Browse ideas → Inspect an idea** flow takes inspiration from [Anki Bridge](https://github.com/Singh-Mehtab/learnharness-anki-bridge): pick from real graph content first, then inspect the source in context. Search matches names, statements and aliases. Results are paginated; **Refresh ideas** rereads the graph on demand.

This preview does not make model calls, read transcripts, or persist data. The graph supplies ideas to browse, not learner evidence. Assessment and retention are not available in this view.

## Build and check

With Node.js 22+ and npm, run `npm install` and `npm run verify` for the host-independent suite. Build the preview with the authoring bundle from LearnHarness 0.9.2 (API v1, SDK 1.0.0):

```sh
npm run build:plugin -- /Applications/LearnHarness.app/Contents/Resources/server/standalone/plugin-authoring
node --test plugin/package.test.cjs
```

On other platforms, substitute the matching authoring bundle root (the folder containing `bundle.json`). The build emits `manifest.json`, `main.js`, `backend.cjs` and `styles.css` under `dist/`.

## Desktop smoke test (pending)

In a disposable LearnHarness 0.9.2 profile, put those four files under `<community plugins directory>/learnharness-mastery-atlas/dist/`. Enable **Mastery Atlas** in Community plugins, then open it from the sidebar. Try an empty graph, a known graph idea, an unmatched search, and enough ideas to paginate. Check that selecting an idea shows its original statement and no mastery claim. Navigate away during refresh and return to confirm that the next mount still works.
