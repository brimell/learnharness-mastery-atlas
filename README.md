# Mastery Atlas

Mastery Atlas is an **experimental LearnHarness plugin prototype**. Its current shipped UI is a read-only browser for graph propositions; the graph is a source of ideas, not evidence that a learner knows them. The repository also contains host-independent prototypes for evidence validation, graph reconciliation, a mastery projection, and atomic JSON entity and job persistence. Those domain prototypes are not yet connected into a complete assessment workflow.

No model calls are made by the current graph-browser view. It does not read transcripts or send data over the network. The graph preview caches reconciled propositions as plugin-owned JSON. It does not run job workers or store assessment records. No credentials are required or included. This plugin is trusted local code, not sandboxed; install only code you trust.

**Read the [Mastery Atlas documentation](https://brimell.github.io/learnharness-mastery-atlas/)** for setup, methodology, architecture and project status.

![Mastery Atlas overview: graph propositions are ideas to explore, demonstrated evidence is validated separately, and mastery is a rebuildable projection.](assets/readme/mastery-atlas.png)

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

See [ROADMAP.md](ROADMAP.md) for project status and the [host integration matrix](https://brimell.github.io/learnharness-mastery-atlas/development/host-integration/) for the capability boundary.

## Development

Requires Node.js 22.13+ (or 24+) and npm. Plugin compilation also needs the matching LearnHarness authoring bundle (app 0.9.2, API v1, SDK 1.0.0), whose extracted directory contains `bundle.json` and `types/`.

```sh
npm ci
npm run verify
npm run build:plugin
npm run check:release
```

`npm run verify` runs formatting checks, linting, TypeScript type checking, and the Node test suite. `build:plugin` loads `LEARNHARNESS_PLUGIN_AUTHORING` and `LEARNHARNESS_PLUGIN_OUTPUT` from the ignored `.env.local` file (or accepts the authoring path as its first positional argument). The output defaults to the repository's `dist/`; the local `.env.local` directs it to `<plugins-directory>/learnharness-mastery-atlas/dist/`. The build refuses a mismatched SDK bundle and never cleans the installed plugin's sibling `data/` directory.

To try source in LearnHarness, clone this repository into `<plugins-directory>/learnharness-mastery-atlas`, run the commands above there, refresh Community plugins, and enable **Mastery Atlas**. This workflow has not yet been exercised against an installed host. For packaged releases and the exact archive checks, see [docs/releasing.md](docs/releasing.md).

Documentation commands: `npm run docs:dev`, `npm run docs:check`, and `npm run docs:build`.

## Keeping changes tracked

Git only commits files that are tracked and staged. Before finishing a change, inspect `git status --short` (including both staged and unstaged changes), then run the checks relevant to your change. Stage the intended project files with `git add -A` and inspect `git diff --cached --stat` and `git diff --cached` before committing; staging does not itself create a commit. After committing, run `git status --short` again and confirm it is clean. If work is intentionally left uncommitted, say so explicitly rather than assuming it will be picked up later.

The ignore rules intentionally exclude local secrets/configuration such as `.env.local`, dependencies, caches, and build/release output. Do not force-add those files. Add durable source, tests, documentation, and referenced assets; if a needed file is ignored, first determine whether it is safe and appropriate to track, then adjust the ignore rule narrowly.

## Installation and configuration

A future manual package install uses `<plugins-directory>/learnharness-mastery-atlas/dist/`; extract the contents of the release ZIP into that `dist/` directory. Refresh the plugin list and enable it. New Community plugins are expected to be disabled by default. When updating, replace only `dist/`; preserve the sibling `data/` directory and existing configuration. Restart LearnHarness to load changed code. Do not install or enable a release until it has been tested in a disposable profile.

There are currently no plugin settings or model configuration. The graph preview uses the host-provided plugin data directory for its proposition cache, not for learner responses or evidence.

## Privacy and permissions

LearnHarness plugins run as trusted local code rather than in a sandbox. The implementation currently declares no extra permissions and performs no model inference or external network calls. It reads the host's documented graph projection through the plugin API. It does not read chat transcripts. The graph browser reads the reconciled proposition cache. The experimental session reader is not used by the preview. The repository does not contain credentials, private configuration, real transcripts, or local databases.

Any future transcript analysis, model use, network activity, or persistent evidence collection must be explicitly documented and reviewed before release. Do not infer learner mastery from graph presence or from missing evidence.

## Licence

Licensed under the MIT License; see [LICENSE](LICENSE).
