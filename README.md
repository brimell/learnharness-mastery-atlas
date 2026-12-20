# Mastery Atlas

Mastery Atlas is an **experimental LearnHarness plugin prototype**. Its current shipped UI is a read-only browser for graph propositions; the graph is a source of ideas, not evidence that a learner knows them. The repository also contains host-independent prototypes for evidence validation, graph reconciliation, a mastery projection, and atomic JSON entity persistence. Those domain prototypes are not yet connected into a complete assessment workflow.

No model calls are made by the current graph-browser view. It does not read transcripts or send data over the network. The experimental persistence prototype writes plugin-owned JSON data when its persistence API is used; the current graph preview does not invoke that API. No credentials are required or included. This plugin is trusted local code, not sandboxed; install only code you trust.

**Read the [Mastery Atlas documentation](https://brimell.github.io/learnharness-mastery-atlas/)** for setup, methodology, architecture and project status.

- [Repository](https://github.com/brimell/learnharness-mastery-atlas) · [Releases](https://github.com/brimell/learnharness-mastery-atlas/releases) · [Issues](https://github.com/brimell/learnharness-mastery-atlas/issues)
- [Development guide](https://brimell.github.io/learnharness-mastery-atlas/development/)

## Status and compatibility

- Stable plugin ID: `learnharness-mastery-atlas`
- Current version: `0.1.0` (pre-release readiness; not published)
- Plugin API: v1
- Build and type target: LearnHarness 0.9.2, public plugin SDK 1.0.0
- Minimum LearnHarness version in the manifest: 0.9.2
- The current frontend provides a sidebar action and graph-browser view. The backend reads graph propositions and returns display fields.
- Desktop activation, lifecycle behavior, and packaged install/update have **not** been verified in a disposable LearnHarness profile.

See [ROADMAP.md](ROADMAP.md) for implemented, verified, planned, and blocking work, and [docs/host-integration.md](docs/host-integration.md) for the capability boundary.

## Development

Requires Node.js 22.13+ (or 24+) and npm. Plugin compilation also needs the matching LearnHarness authoring bundle (app 0.9.2, API v1, SDK 1.0.0), whose extracted directory contains `bundle.json` and `types/`.

```sh
npm ci
npm run verify
npm run build:plugin -- /path/to/extracted/learnharness-authoring
npm run check:release
```

`npm run verify` runs formatting checks, linting, TypeScript type checking, and the Node test suite. `build:plugin` bundles the plugin runtime into the repository's `dist/` and refuses a mismatched SDK bundle. No build step cleans the installed plugin's sibling `data/` directory.

To try source in LearnHarness, clone this repository into `<plugins-directory>/learnharness-mastery-atlas`, run the commands above there, refresh Community plugins, and enable **Mastery Atlas**. This workflow has not yet been exercised against an installed host. For packaged releases and the exact archive checks, see [docs/releasing.md](docs/releasing.md).

Documentation commands: `npm run docs:dev`, `npm run docs:check`, and `npm run docs:build`.

## Installation and configuration

A future manual package install uses `<plugins-directory>/learnharness-mastery-atlas/dist/`; extract the contents of the release ZIP into that `dist/` directory. Refresh the plugin list and enable it. New Community plugins are expected to be disabled by default. When updating, replace only `dist/`; preserve the sibling `data/` directory and existing configuration. Restart LearnHarness to load changed code. Do not install or enable a release until it has been tested in a disposable profile.

There are currently no plugin settings or model configuration. The repository's entity-store prototype is not a finished settings or evidence-storage feature. The host's own plugin data directory is used only by future/plugin-owned persistence integrations; the current preview view does not write learner data.

## Privacy and permissions

LearnHarness plugins run as trusted local code rather than in a sandbox. The implementation currently declares no extra permissions and performs no model inference or external network calls. It reads the host's documented graph projection through the plugin API. It does not read chat transcripts. The entity-store prototype uses local JSON storage supplied by the caller and is not currently wired into the graph-browser UI. The repository does not contain credentials, private configuration, real transcripts, or local databases.

Any future transcript analysis, model use, network activity, or persistent evidence collection must be explicitly documented and reviewed before release. Do not infer learner mastery from graph presence or from missing evidence.

## Licence

Licensed under the MIT License; see [LICENSE](LICENSE).
