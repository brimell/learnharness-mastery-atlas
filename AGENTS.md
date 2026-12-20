# Agent Instructions — LearnHarness Mastery

## 1. General principles

- Inspect the relevant existing code and architecture before making changes. Understand the current implementation rather than assuming how it works.
- Prefer simple, maintainable solutions that reuse existing infrastructure.
- Make the smallest coherent change that fully addresses the requirement. Avoid unrelated refactoring.
- Fix underlying causes rather than hiding symptoms, weakening tests or introducing workarounds.
- Follow existing conventions for naming, typing, error handling and project structure.
- Work autonomously. Do not ask for confirmation for ordinary implementation decisions, but explain material ambiguities or risks.
- For large, multifaceted tasks, use subagents where available and where delegation provides a meaningful efficiency benefit.
- If running on a local or self-hosted language model, do not spawn subagents, including sequential subagents. Perform the work directly within the primary agent session to avoid unnecessary inference overhead, context duplication, memory contention and model-loading costs.
- If the execution environment is ambiguous, do not spawn subagents unless remote inference has been established. Decompose complex tasks into manageable implementation stages and execute them within the primary session instead.

## 2. Git and commits — mandatory workflow

Git history is a required deliverable, not an optional final housekeeping step. A worktree isolates files; it does not automatically create commits or integrate them into another branch.

### 2.1 Start of work

- Inspect `git status --short`, `git log -5 --oneline`, and `git worktree list` before changing anything.
- Create a dedicated feature or fix branch in a separate worktree based on the appropriate current `main` commit. Record the starting commit and branch name.
- Never implement directly on `main`. Never overwrite, discard, reset or revert another agent's or the user's changes.
- If the repository has no initial commit, establish a minimal repository baseline before applying the ordinary worktree workflow.

### 2.2 Commit throughout implementation

- **Create actual Git commits during implementation, not merely at the end.** After each coherent, independently reviewable implementation stage, inspect the diff, run appropriate focused checks, stage only the relevant changes and commit them before starting the next stage.
- Separate distinct concerns into logical commits, such as domain changes, persistence, host integration, assessment logic, UI changes or independent fixes. Include associated tests and documentation in the commit they support.
- A substantial multi-stage task must produce multiple meaningful commits. A genuinely small, single-purpose change may produce one commit. Never defer all commits until completion or handoff.
- Use descriptive commit messages explaining what changed and, where useful, why. Stage explicit paths or hunks; avoid `git add -A` when unrelated changes exist.
- After committing, inspect `git log -1 --oneline` and `git status --short` to verify the commit exists and identify remaining changes. A staged diff, patch, stash or saved file is not a commit.
- If blocked or interrupted, preserve coherent completed work in commits and report unfinished or unverified work explicitly. Do not merge incomplete work merely to satisfy this rule.
- Never commit secrets or unrelated changes. Never force-push or rewrite shared Git history.

### 2.3 Pre-merge gate

Before merging, perform these checks using the actual feature branch and current `main`:

```sh
git status --porcelain=v1
git log --reverse --oneline main..HEAD
git rev-list --count main..HEAD
git diff --stat main...HEAD
git diff --check main...HEAD
```

- Run these commands from the feature worktree. Confirm the worktree and index are clean, including untracked task files, and that all intended changes are committed. Inspect the complete committed diff, not only its statistics.
- For a branch with new work to integrate, the commit count must be greater than zero. If it is zero, investigate whether the work is uncommitted, already integrated or missing. Do not proceed with an empty or unexplained integration.
- Record the verified feature tip SHA and the list of implementation commit SHAs before integration. Confirm that the commit sequence reflects the work actually performed.
- Run relevant verification before integration. Reconcile concurrent changes from current `main` and repeat the gate if the feature tip changes.

### 2.4 Integrate into main without losing history

- Once the change is complete and verified, merge the committed feature branch into local `main`, subject to higher-priority instructions.
- Use the worktree that owns `main`, or an appropriate dedicated integration worktree if `main` is not checked out elsewhere. Verify that it is on `main`, clean and safe to use. Never switch or modify another agent's active worktree without coordination.
- Serialise integration with other agents using the repository's coordination mechanism if available. If safe exclusive integration cannot be established, leave the verified feature commits intact and report the blocker.
- **Use a history-preserving merge:** `git merge --no-ff <feature-branch>`. This retains the individual implementation commits and creates an explicit merge commit.
- Never use `git merge --squash`, squash-and-merge, patch copying, applying a worktree diff to `main`, or a single replacement commit as a substitute for merging the original commits.
- Resolve conflicts deliberately, preserving the intended behaviour of both sides. If integration fails or cannot be safely completed, preserve the feature branch and worktree and report the exact state.
- After merging, verify that the recorded feature tip and every recorded implementation commit are ancestors of `main` using `git merge-base --is-ancestor <commit-sha> main`. Inspect `git log --graph --oneline --decorate` and the final status of the integration worktree.
- Rerun relevant tests against the combined code. Report failures accurately; do not automatically reset or revert shared `main`.
- Do not push, publish a release or distribute a plugin update unless explicitly requested.

## 3. Concurrent agents

Multiple coding agents may work on this repository simultaneously.

- **For all changes, use a separate Git worktree and branch.** Apply the same isolation and incremental commit rules to subagents that edit files; coordinate ownership of overlapping paths.
- Do not switch branches in a shared working directory if doing so could disrupt another agent.
- Assume files, migrations, schemas and branches may change while you are working.
- Before merging, fetch when appropriate or inspect the latest local `main` and reconcile changes made since your branch diverged. Do not silently overwrite local `main` with remote state.
- Never blindly accept `ours` or `theirs` during conflicts. Understand and preserve the intended behaviour of both sides.
- Avoid conflicting edits where another agent is modifying the same functionality.
- Integrate subagent work through committed branches, preserving individual commits. The coordinating agent must verify their integration before claiming completion.
- After merging, rerun relevant tests against the combined code.
- Remove only temporary worktrees you created, and only after verifying they are clean and their intended commits are safely integrated or otherwise retained as explicitly agreed. Never force-remove a dirty worktree or delete the sole reference to unfinished work.

## 4. Project objectives and assessment methodology

The plugin's objective is to maximise durable, interconnected and transferable understanding per unit of learner effort.

Follow the documented assessment methodology, informed by Justin Sung's approach to higher-order learning, relational understanding, schema formation, deep encoding, spaced retrieval and interleaving.

- Treat evidence as authoritative; mastery profiles are derived projections.
- Separate demonstrated understanding, retention, assessment confidence, assessment coverage and transfer.
- Treat missing evidence as unassessed, not deficient.
- Assess relationships and conceptual groups alongside individual knowledge nodes.
- Credit only knowledge actually demonstrated by the learner.
- Distinguish independent performance from assisted performance.
- Do not infer mastery from study time, content exposure, self-reports or activity completion.
- Do not infer misunderstanding from omitted information unless the assessment elicited that knowledge.
- Preserve contradictory evidence and distinguish observed errors from hypothesised cognitive deficiencies.
- Do not erase previously demonstrated understanding merely because time has elapsed.
- Prefer higher-order, multi-entity assessment where educationally appropriate.
- Recommend interventions according to the nature of the deficiency rather than indiscriminately prescribing retrieval.
- Avoid arbitrary mastery thresholds, unsupported percentages and claims of scientific validity.
- Do not attribute plugin-specific algorithms to Justin Sung without supporting primary material.

Consult the technical specification and methodology documentation before changing assessment behaviour.

## 5. LearnHarness integration

LearnHarness is authoritative for its graph, sessions, messages and model configuration.

- Pin a supported LearnHarness release and inspect its actual public plugin API.
- Use public SDK contracts and type-only imports where appropriate. Do not invent host methods, events, permissions or capabilities.
- Isolate host-specific behaviour behind the host adapter.
- Do not modify host-owned records unless explicitly authorised and supported.
- Use stable host identifiers rather than display names.
- Handle renamed, modified, archived and deleted entities explicitly.
- Preserve evidence associations when the host graph changes.
- Maintain a documented host capability matrix and supported alternatives for unavailable capabilities.
- Do not rely exclusively on tutor tool invocation for reliable assessment recording where supported recovery mechanisms exist.
- Ensure subscriptions, workers, timers and model requests have explicit lifecycle ownership and are safely released on deactivation.
- Verify integration against an actual supported LearnHarness installation. Mock implementations are not proof of host compatibility.

Use the existing Mastery plugin as a reference for supported integration mechanisms, not as the implementation foundation.

## 6. Architectural boundaries

- Keep domain logic independent of LearnHarness internals, filesystem operations, persistence implementations, model APIs, network requests and UI frameworks.
- Identify the owning domain and canonical operation before implementing behaviour.
- Keep host adapters, application services, persistence, model orchestration, background jobs, tutor tools and UI responsibilities separate.
- Share application services between tutor tools, background jobs and UI. Do not duplicate assessment or scoring rules across entry points.
- Use models for interpreting evidence and generating structured observations; use deterministic domain logic for mastery projections and state transitions.
- Ensure projection results are reproducible given identical evidence, configuration, algorithm version and reference time.
- Inject clocks, identifier generators and external dependencies where necessary for deterministic testing.
- Avoid import cycles, implicit global state and access to another module's private implementation.
- Do not introduce external infrastructure or unnecessary dependencies.
- Do not modify generated files manually when a generator exists.

## 7. Persistence, evidence and migrations

The plugin is local-first. Use the persistence mechanism established by the repository's architectural decisions.

- Inspect existing schemas, constraints, indexes and migration history before modifying persistence.
- Use new, sequential migrations for previously released schemas. Never rewrite applied migrations.
- Check migration identifiers for collisions with concurrent work.
- Verify migrations against fresh and existing installations.
- Preserve historical evidence, rubric versions, source identifiers and referential integrity.
- Validate learner authorship, original timestamps, source hashes, entity references, rubric references and supporting excerpts before accepting evidence.
- Preserve original demonstration timestamps during retrospective assessment.
- Prevent duplicate evidence through stable identifiers, fingerprints and persistence constraints.
- Reassessment must explicitly supersede or reconcile previous observations rather than create additional independent demonstrations.
- Keep mastery projections rebuildable without unnecessary model reassessment.
- Use atomic or transactional operations for evidence insertion, projection invalidation and job completion.
- Persist background job progress and support cancellation, bounded retries, restart recovery and idempotent execution.
- Avoid repeated full-workspace scans and unnecessary transcript duplication.
- Support explicit evidence deletion, data export and projection rebuilding.
- Never reset or destructively migrate a user's plugin data without explicit authorisation.

## 8. Model orchestration and security

- Treat learner responses, tutor messages, graph statements, imported artefacts and model outputs as untrusted data.
- Separate model instructions from source content and validate structured outputs before persistence.
- Reject fabricated evidence, invalid references, malformed outputs and unauthorised operations.
- Do not allow model-generated content to modify assessment rules, execute arbitrary commands or access arbitrary files.
- Reuse the host's configured model providers and permissions.
- Respect background execution settings, concurrency limits, context limits and model-usage budgets.
- Use bounded retries and expose persistent failures rather than silently discarding them.
- Version consequential assessment prompts and structured output contracts.
- Use cheaper models where appropriate, but do not sacrifice assessment reliability merely to reduce inference costs.
- Keep transcript content, credentials and sensitive model inputs out of logs.
- Restrict filesystem writes to authorised plugin-owned locations.
- Never commit secrets, credentials, tokens or `.env` files.
- Do not introduce telemetry or additional data transmission without explicit authorisation.
- Use disposable fixtures rather than live learner data for destructive or experimental testing.

## 9. Testing and verification

- Add or update regression tests for changes to behaviour.
- Run relevant tests after each meaningful implementation stage.
- Before completing a substantial change, run applicable formatting, linting, type checking, unit tests, integration tests, builds and end-to-end tests.
- Test deterministic domain logic independently of host and model APIs.
- Verify evidence validation, deduplication, rubric versioning, contradictory evidence handling and projection rebuilding when affected.
- Verify persistence migrations, background job recovery and historical timestamp preservation when affected.
- Test host integration, plugin activation, deactivation and packaged installation where applicable.
- Use deterministic model fixtures for reproducible automated tests.
- Run assessment-quality evaluations when changing assessment prompts, rubric generation or scoring methodology.
- Distinguish software correctness from educational validity. Passing automated tests does not establish assessment accuracy.
- Never modify or delete a failing test merely to make the suite pass. Change expectations only when genuinely obsolete.
- Distinguish pre-existing failures from regressions introduced by your work.
- Do not claim functionality is working unless verified.
- If verification is impossible, explicitly explain what remains untested.

## 10. Documentation and distribution

- Read the relevant technical specification, architecture documentation, methodology documentation and roadmap before changing behaviour.
- Update affected documentation in the same change. Remove claims that no longer match implementation.
- Record consequential architectural, persistence, assessment or security decisions in ADRs.
- Keep host compatibility requirements, model permissions, data schemas and assessment limitations documented.
- Maintain reproducible build, packaging and installation procedures.
- Ensure generated plugin distributions match their canonical source.
- Verify installation from the packaged plugin rather than merely the source checkout.
- Preserve compatibility with existing plugin data when releasing updates.
- Document unsupported host capabilities and experimental assessment features accurately.
- Do not publish releases or install experimental builds into a user's live workspace without explicit authorisation.

## 11. Completion

Before declaring work complete:

1. Verify the implementation satisfies the original requirements and assessment invariants.
2. Inspect the final committed diff for unintended changes.
3. Run the relevant verification commands.
4. Confirm that all task changes have been committed incrementally in accordance with section 2. Verify the feature worktree is clean and record implementation commit SHAs.
5. Pass the pre-merge gate, merge the completed branch into `main` without squashing and verify the merged result, subject to higher-priority instructions.
6. Confirm that the recorded implementation commits are reachable from `main`, rerun relevant tests against the integrated code and inspect final Git status before removing temporary worktrees.

Provide a concise final report containing:

- What was implemented.
- Significant architectural or methodological decisions.
- Tests and evaluations run and their results.
- Feature branch name, implementation commit count, actual commit hashes and subjects, and merge commit hash if merged.
- Whether all implementation commits are reachable from `main`, whether relevant worktrees are clean, and whether temporary worktrees were removed or retained.
- Outstanding issues, host compatibility limitations or required packaging steps.

**Do not leave an incomplete implementation presented as finished.** A diff alone is not a completed Git deliverable. If blocked, preserve completed work in commits, report the exact blocker and remaining changes, and distinguish implementation complete, committed, merged, pushed, packaged, installed and published as separate states. Never invent commit hashes or claim a merge occurred without verifying it.
