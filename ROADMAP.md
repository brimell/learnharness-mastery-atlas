# Roadmap

- [x] Record preliminary API v1 host capability investigation.
- [x] Establish domain entity/rubric contracts and deterministic mastery projection prototype.
- [x] Add deterministic evidence-source validation and host-independent graph reconciliation prototypes with focused tests.
- [x] Build a read-only graph browser preview against the LearnHarness 0.9.2 authoring SDK (API v1, SDK 1.0.0).
- [ ] Verify the exact packaged ZIP (not development-mode code) installs, appears disabled, activates, browses graph propositions, deactivates, restarts, and updates in a disposable macOS VM with LearnHarness 0.9.2.
- [x] Add an injected-filesystem, atomic JSON entity-store prototype with schema-version validation, backup recovery, and focused tests.
- [x] Commit complete graph scans as one atomic entity batch; reject incomplete scans without changing persisted entities.
- [ ] Extend persistence to all required records, ordered migrations, transactions, deletion/export, and host-backed filesystem verification; verify code-only updates preserve plugin data and configuration.
- [x] Cover graph lifecycle and session reads with mock LearnHarness contexts.
- [x] Connect the LearnHarness 0.9.2 proposition adapter to the entity store; browse active entities after startup/on-demand reconciliation.
- [x] Add the SDK-backed session reader prototype for summary discovery and on-demand plain-text message lookup; used for local review and discovery, not assessment jobs.
- [x] Add provenance-aware extraction prototypes for built-in question answers and native practice-thinking text from unambiguous saved records; cover with mock SDK fixtures.
- [x] Add a conservative eligibility gate for projected session sources; verify native selections against the bound call and saved display snapshot, keep selections separate from quotes, and default assistance to unknown.
- [ ] Verify native answer and practice records against real saved desktop sessions.
- [x] Add an assistance-review provenance gate for native response candidates; require an exact preceding tutor quote and never infer independence from missing context.
- [x] Check native evidence proposals against separately reviewed, task-bound rubric criteria and exact saved learner citations; return provenance-checked proposals, not evidence.
- [x] Resolve separately authorized task approvals into immutable, occurrence-bound criterion scopes against an explicit active rubric catalog; defer for absent or unresolved approvals.
- [x] Project saved native task context for review and require matching task details, verified display choices, or practice mode as applicable; defer when context cannot be reconstructed.
- [ ] Provide a trusted review workflow and durable approval records; verify the meaning of cited responses and assistance, establish conditions for independent performance, and resolve ambiguous source types.
- [x] Add a single-owner durable job-store prototype with schema migration, idempotent enqueue, atomic claims/checkpoints, cancellation, retry scheduling, and expired-lease recovery.
- [ ] Wire session reads into assessment jobs after context checks and job persistence are in place.
- [x] Run opt-in discovery batches with a five-attempt limit, priority aging and cooperative cancellation.
- [ ] Implement continuous scheduling and incremental reconciliation where the host supports it.
- [ ] Build rubric generation, source validation, evidence persistence, and projection rebuild vertical slice.
- [x] Implement concept-selective historical discovery: a bounded dry run for one active concept, separately reviewed task scopes, and session-grouped previews with individual concept or whole-session selection, deduplicated cancellable session jobs, and restart recovery and transcript-free checkpoints.
- [x] On-demand cheap-model task assessment, including opt-in use of approved criteria, with a local human review alternative.
- [x] Guided session or concept backfill with locally confirmed criterion outcomes.
- [ ] Implement automated idempotent historical backfill with dry-run, checkpoints, cancellation and recovery (select individual concepts to backfill).
- [x] Connect concept browsing, native task review, durable local scopes, hypothetical proposal checks, session previews and manually run discovery jobs to desktop controls (mock SDK and browser verification only).
- [x] Add tutor checks, versioned concept checklists, opt-in background drafting, profiles, review reminders and exports.
- [ ] Verify tool use with real models, evaluate assessment quality and implement multidimensional learner profiles.
- [ ] Add diagnosis, relationship assessment, retention scheduling and recommendation ranking.
- [ ] Add methodology research, evaluation corpus, privacy and operational documentation.
- [x] Add release manifest/version checks, deterministic ZIP packaging and bounded archive preflight, release workflow, and publication documentation. Local checks are not an official catalogue validator.
- [ ] Validate the release workflow end-to-end on an authorized private test repository; verify upstream LearnHarness v0.9.2 SDK generation in CI.
- [ ] Before publication: complete the functional assessment vertical slice, establish educational validity evidence, finish privacy/operational review, test the exact packaged artifact in a supported host, and obtain explicit authorization to make the repository public, add the topic, push a tag, and publish.

## Status distinctions

**Implemented in source:** graph browser, historical discovery, local review and job controls; experimental deterministic evidence validation, graph reconciliation, mastery projection, source eligibility, session-projection, and atomic JSON entity/job-store primitives; release scripts and workflow. User-initiated backfill automatically assesses eligible native responses with the cheap model, optionally using human-approved criteria. Continuous assessment is not implemented.

**Verified locally:** formatting, linting, type checking, host-independent tests, public SDK-targeted compilation, and synthetic release-archive validation (see release documentation and CI); official catalogue acceptance is not verifiable locally.

**Not verified / planned:** supported-host package installation and lifecycle, persisted-data preservation across an installed package update, real saved-session projection compatibility, completed end-to-end assessment, release-workflow live execution, and educational validity. None of these are claimed as complete.
