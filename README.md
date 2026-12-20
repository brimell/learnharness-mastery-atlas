# Mastery Atlas

Mastery Atlas is a **LearnHarness plugin** for reviewing past learning. Select one or more **Concepts** or **Sessions**, then click **Backfill mastery from selection**. Run automatic review with the LearnHarness cheap model, or enable human review in Mastery Atlas settings. See the [workflow guide](docs-site/src/content/docs/user-guide/retrospective-assessment.md).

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
- The current frontend provides a sidebar action and Concepts, Sessions, Mastery, Reviews and Jobs screens. Set `CHROME_BIN` to the Chrome executable to include the browser smoke test in `node --test plugin/*.test.cjs`.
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

## Concept mastery

In **Mastery → Background drafting**, click **Draft all now**, then **Scan saved chats** to check existing learner responses against the checklists. **Update from new chats** separately enables ongoing checks after saved turns. Both scans send prompts, learner text and skills to the cheap model and may incur charges. Refresh Mastery for results.

Open **Mastery** for Bloom’s cognitive processes, relational practice suggestions, concept folders, review reminders, skill evidence, user calibration and Markdown/JSON exports. [How concept checks work](docs-site/src/content/docs/user-guide/mastery-profiles.md). Disable the original LearnHarness Mastery plugin before enabling Atlas: both contribute the same tutor tool names. No data is imported from that plugin.

## Installation and configuration

A future manual package install uses `<plugins-directory>/learnharness-mastery-atlas/dist/`; extract the contents of the release ZIP into that `dist/` directory. Refresh the plugin list and enable it. New Community plugins are expected to be disabled by default. When updating, replace only `dist/`; preserve the sibling `data/` directory and existing configuration. Restart LearnHarness to load changed code. Do not install or enable a release until it has been tested in a disposable profile.

Configure the cheap model in LearnHarness. To review locally without model calls, turn on **Use human review for mastery backfill** in Mastery Atlas settings before selecting a session or concept.

## Privacy and permissions

LearnHarness plugins are trusted local code. Tutor checks can return saved answer excerpts to the current session model. The optional background checklist generator sends graph statements to the cheap model (up to five batches of twelve per run; charges may apply). Concept records, identifiers, rubric history and a snapshot are stored locally. See [privacy](docs-site/src/content/docs/security/privacy.md). Backfill, task review and discovery jobs read saved sessions on demand, not at startup. Running automatic review sends the selected concept, task context and learner response to the configured provider and may incur charges (one request per eligible task and concept pair across the selection). The optional **Also assess approved tasks** checkbox also sends the approved criterion, dimension and example for tasks without outcomes. Plugin-owned JSON stores graph data, job metadata/counts and local approvals (source identifiers, fingerprints, reviewer-written criteria and examples). Do not paste private responses into rubric fields. Validated outcomes, assistance, original response times and citation fingerprints are stored locally in `reviews.json` v3. Generated criteria and examples may contain sensitive text. Back up the data directory before upgrading; v1 and v2 upgrade on the next write; older versions cannot read v3.

Any future transcript analysis, model use, network activity, or persistent evidence collection must be explicitly documented and reviewed before release. Do not infer learner mastery from graph presence or from missing evidence.

## Licence

Licensed under the MIT License; see [LICENSE](LICENSE).
