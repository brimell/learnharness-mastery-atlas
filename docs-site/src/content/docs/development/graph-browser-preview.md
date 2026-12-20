---
title: Graph browser preview
description: Current behavior and manual desktop smoke-test procedure.
---

# Graph browser preview

Mastery Atlas appears in the LearnHarness sidebar. Its **Browse concepts → Inspect a concept** flow takes inspiration from [Anki Bridge](https://github.com/Singh-Mehtab/learnharness-anki-bridge): pick from real graph content first, then inspect the source in context. Search matches names, statements and aliases. Results are paginated; **Refresh concepts** rereads the graph on demand.

The plugin reconciles the current propositions on backend activation, when the view opens, and on refresh. Concurrent requests in one activation share a sync. The browser queries active nodes after the batch succeeds; a failed refresh leaves the last loaded results visible if the view already had results. The SDK supplies a whole graph projection, not a paged change feed. A failed startup scan is retried when the view opens or is refreshed.

The entity index stores stable host IDs, names, statements, aliases, creation times, and Atlas version/archive metadata in `entities.json` under the plugin-owned data directory, with `entities.json.bak` as a recovery copy after subsequent writes. Missing propositions are archived, not deleted, and reappearing IDs retain their identity. A changed statement increments the entity version; alias changes keep the version. With no host update timestamp, edits use the time Atlas observed them. No topic or prerequisite links are inferred. The Concepts screen does not store graph provenance, read session transcripts, call models, or mutate the host graph. Assessment and retention are not available in this view.

## Build and check

With Node.js 22+ and npm, run `npm install` and `npm run verify` for the host-independent suite. Build the preview with the authoring bundle from LearnHarness 0.9.2 (API v1, SDK 1.0.0):

```sh
npm run build:plugin -- /Applications/LearnHarness.app/Contents/Resources/server/standalone/plugin-authoring
node --test plugin/*.test.cjs
```

On other platforms, substitute the matching authoring bundle root (the folder containing `bundle.json`). The build emits `manifest.json`, `main.js`, `backend.cjs` and `styles.css` under `dist/`. Copy only those four files; the core test build may also leave a `dist/build/` directory. The package tests exercise the built entries with fake host contexts and a real temporary filesystem. The bundled SDK installer also copied the exact four files into a temporary plugins directory. Neither check verifies desktop runtime activation.

## Desktop smoke test (pending)

Use a disposable macOS VM with LearnHarness 0.9.2 and no regular learner data or provider credentials. Do not rely on `--user-data-dir` alone to isolate the desktop app from the regular macOS login: its updater also uses a cache outside that directory.

1. Find the guest's community plugins directory in LearnHarness Settings. Put the four files under `<community plugins directory>/learnharness-mastery-atlas/dist/`.
2. Refresh Community plugins, confirm the plugin appears disabled, then enable **Mastery Atlas** and open it from the sidebar. Check the empty graph state.
3. With synthetic graph ideas in the guest, test a known statement, alias search, a query with no matches, and more than 30 ideas. Selecting an idea should show its source statement as plain text and mark it unassessed.
4. Restart the guest app and verify the plugin data survives. Refresh after editing a synthetic graph idea, then navigate away during another refresh and reopen the view. Confirm that the view remains usable and that only plugin-owned data was written by Atlas.
