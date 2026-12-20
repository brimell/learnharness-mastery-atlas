# Building and releasing Mastery Atlas

## Current release prerequisites

The official LearnHarness plugin authoring guide is the source of truth:

- [Plugin authoring and package/discovery requirements](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-authoring.md)
- [Community package verifier](https://github.com/amosblomqvist/learnharness/blob/main/src/server/community-plugin-package.ts)
- [Community ZIP handling](https://github.com/amosblomqvist/learnharness/blob/main/src/server/community-plugin-zip.ts)
- [Community catalogue discovery](https://github.com/amosblomqvist/learnharness/blob/main/src/server/community-plugin-catalog.ts)

Before a public release, the repository must be public and non-archived and have the GitHub repository topic `learnharness-plugin`. The built manifest must retain the stable ID `learnharness-mastery-atlas`, API v1, plain `x.y.z` version and minimum app version. The ZIP must contain only the built `dist/` contents at its root (this project produces that layout), with a matching stable GitHub Release tag and exactly one uploaded ZIP asset. The ZIP may not contain source, `node_modules`, data, secrets, learner records, symlinks, ZIP64 or unsafe paths. Official limits enforced by this project's local preflight are 16 MiB compressed, 48 MiB expanded, 16 MiB per file, 768 entries and 32 KiB for the manifest.

The package check here is an **equivalent local preflight**, not an official catalogue validator and not a guarantee of catalogue acceptance. The official authoring documentation says the authoring skill has no catalogue validator. Catalogue checks are static; they do not execute the plugin. The trusted-local plugin model is not a security sandbox.

## Reproducible build and local preflight

Use Node.js 22, npm and Python 3. The package ZIP is created with Python's standard library in a deterministic order, with normalized timestamps and file modes. Use the LearnHarness authoring skill/types matching the manifest's pinned target (0.9.2, API v1, SDK 1.0.0):

```sh
npm ci
npm run verify
npm run build:plugin -- /path/to/extracted/authoring-bundle
npm run check:release -- v0.1.0
npm run package:release -- v0.1.0
python3 scripts/validate-archive.py release/learnharness-mastery-atlas-0.1.0.zip
```

`release.mjs check` validates built manifest identity/fields, matching package version, declared entries and unexpected top-level files. `validate-archive.py` checks the exact ZIP's paths, types, layout, sizes, manifest and entries. Inspect the final artifact and install that exact ZIP into a disposable supported LearnHarness profile. Exercise refresh/discovery, disabled default, activation, graph browsing, deactivation, restart, and a code-only update against disposable plugin data. Confirm existing plugin data and configuration are unchanged. None of those host checks have yet been completed for this project.

## GitHub Actions

`.github/workflows/release.yml` runs only for version tags (or an explicitly selected tag via workflow dispatch). It checks out LearnHarness `v0.9.2`, generates the public type declarations from that source, runs repository lint/typecheck/tests/build, builds against the generated SDK, checks tag/package/manifest consistency, creates and preflights the ZIP, then creates a non-draft stable release with exactly that ZIP as its uploaded asset. GitHub's automatically generated source archives are not uploaded plugin assets.

The workflow uses `contents: write` only for the release job. Before tag-triggered publication is authorized, validate the workflow on a private test repository with a disposable test tag and confirm the official LearnHarness `v0.9.2` ref remains the intended supported SDK source. Do not create a tag or release until the project readiness blockers in `ROADMAP.md` are cleared and publication is approved.

## Initial release and subsequent updates

For initial `0.1.0`, after approval and all blockers cleared:

```sh
git checkout main
git pull --ff-only
git tag -a v0.1.0 -m "Mastery Atlas 0.1.0"
git push origin v0.1.0
```

Pushing the version tag triggers the release workflow; it creates the GitHub Release and attaches the one preflighted ZIP. The commands above are documentation only: no tag push or release has been performed. Verify the release is public, non-draft and non-prerelease, and has exactly one safe-named ZIP asset. Add the `learnharness-plugin` topic in repository About settings only after separately authorizing repository visibility/topic changes.

For each later update, keep the repository and manifest ID, bump `package.json` and `plugin/manifest.json` together, update this project's changelog/release notes, run the full verification/build/preflight, merge changes to the release commit, and create/push one matching stable `vX.Y.Z` tag. The tag workflow creates the release. Never replace an already listed release's tag or ZIP bytes; publish a new version instead. Preserve installed sibling `data/` on updates.

## Catalogue discovery and diagnosis

Once the repository is public, non-archived and topic-tagged, LearnHarness automatically discovers candidates daily (at most one eligible release per repository per run). First-time listing requires maintainer approval after a limited review; schedule and approval timing are not guaranteed. Automatic checks do not run plugin code or constitute a security endorsement. Once identity-bound, a listed plugin's newer stable versions may be considered by a separate hourly update check; intermediate versions can be skipped.

No unnecessary manual issue/PR is needed for the documented topic discovery route. Monitor the official catalogue/browse UI and release workflow status. If absent, check in order: public/non-archived repo, exact topic, public stable non-draft release, one uploaded ZIP, tag/manifest/package version agreement, matching ID and ZIP layout, archive size/path/entry limits, and README/release presence at the tagged commit. Inspect action logs and rerun the local archive preflight on the exact uploaded bytes. If all checks pass but the initial listing has not appeared, wait for discovery and maintainer review; timing is not guaranteed. Do not try to force discovery with an unrelated upstream issue.
