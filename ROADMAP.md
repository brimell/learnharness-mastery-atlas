# Roadmap

- [x] Record preliminary API v1 host capability investigation.
- [x] Establish domain entity/rubric contracts and deterministic mastery projection prototype.
- [x] Add deterministic evidence-source validation and host-independent graph reconciliation prototypes with focused tests.
- [x] Build a read-only graph browser preview against the LearnHarness 0.9.2 authoring SDK (API v1, SDK 1.0.0).
- [ ] Verify the packaged ZIP (not development-mode code) installs, appears disabled, activates, browses graph propositions, deactivates, restarts, and updates in a disposable LearnHarness 0.9.2 profile.
- [x] Add an injected-filesystem, atomic JSON entity-store prototype with schema-version validation, backup recovery, and focused tests.
- [x] Commit complete graph scans as one atomic entity batch; reject incomplete scans without changing persisted entities.
- [ ] Extend persistence to all required records, ordered migrations, transactions, deletion/export, and host-backed filesystem verification; verify code-only updates preserve plugin data and configuration.
- [ ] Add mock host adapter tests.
- [ ] Implement real graph/session adapter and incremental reconciliation.
- [ ] Build rubric generation, source validation, evidence persistence, and projection rebuild vertical slice.
- [ ] Implement idempotent historical backfill with dry-run, checkpoints, cancellation and recovery.
- [ ] Add tutor tools and useful UI.
- [ ] Add diagnosis, relationship assessment, retention scheduling and recommendation ranking.
- [ ] Add methodology research, evaluation corpus, privacy and operational documentation.
- [x] Add release manifest/version checks, ZIP packaging and bounded archive preflight, release workflow, and publication documentation. Local checks are not an official catalogue validator.
- [ ] Validate the release workflow end-to-end on an authorized private test repository; verify upstream LearnHarness v0.9.2 SDK generation in CI.
- [ ] Before publication: complete functional assessment vertical slice, establish educational validity evidence, finish privacy/operational review, test exact packaged artifact in supported host, and obtain explicit authorization to make the repository public, add topic, push a tag, and publish.

## Status distinctions

**Implemented in source:** read-only graph browser preview; experimental deterministic evidence validation, graph reconciliation, mastery projection and atomic JSON entity-store primitives; release scripts and workflow.

**Verified locally:** current host-independent typecheck/tests/build and synthetic archive validation (see release documentation and CI); official LearnHarness catalogue acceptance is not verifiable locally.

**Not verified / planned:** supported-host package installation and lifecycle, persisted-data preservation across an installed package update, completed end-to-end assessment, release-workflow live execution, and educational validity. None of these are claimed as complete.
