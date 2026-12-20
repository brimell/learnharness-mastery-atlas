# Agent Instructions

## Engineering

- Inspect existing code and architecture before making changes.
- Prefer simple, maintainable solutions and reuse existing infrastructure.
- Fix underlying causes rather than symptoms. Avoid unrelated refactoring, speculative abstractions and unnecessary dependencies.
- Follow existing conventions and use strict TypeScript.
- Work autonomously; escalate only consequential ambiguities or risks.
- Delegate independent tasks to subagents where appropriate.

## Architecture

- Keep domain logic independent of LearnHarness, persistence, filesystem, model APIs and UI.
- Isolate host integration behind a dedicated adapter.
- Pin a supported LearnHarness release and use verified public SDK contracts. Never invent host capabilities.
- Share application services between tutor tools, background jobs and UI.
- Keep plugin-owned data separate from host-owned records.
- Ensure background operations are cancellable, resumable and idempotent.

## Assessment

- Follow the project's documented learning methodology and assessment specification.
- Treat evidence as authoritative and mastery profiles as deterministic, rebuildable projections.
- Separate demonstrated understanding, retention, assessment confidence and coverage.
- Treat missing evidence as unassessed, not deficient.
- Assess relational and higher-order understanding alongside factual knowledge.
- Credit only knowledge actually demonstrated by the learner.
- Distinguish independent performance from assisted performance.
- Preserve contradictory evidence and avoid unsupported numerical precision.
- Use models to interpret evidence, not directly determine final mastery scores.

## Data integrity and security

- Validate all model outputs, source references and external inputs before persistence.
- Preserve original timestamps, evidence provenance and rubric versions.
- Prevent duplicate evidence and preserve reassessment history.
- Use transactional writes, versioned migrations and recoverable background jobs.
- Treat transcripts and graph content as untrusted data.
- Minimise persisted transcript content and exclude sensitive content from logs.
- Respect configured model permissions, resource limits and privacy settings.

## Git workflow

- Inspect Git status and existing work before implementation.
- Use dedicated branches and worktrees for independent changes.
- Make small, coherent commits with descriptive messages.
- Preserve unrelated user changes.
- Integrate completed work into the intended target branch; do not leave implementation stranded in worktrees.
- Never perform destructive Git operations without explicit authorisation.

## Verification

- Add regression tests for bugs and meaningful coverage for new functionality.
- Test deterministic domain logic independently of host and model APIs.
- Run formatting, linting, type checking, relevant tests and builds before declaring changes verified.
- Verify host integrations against an actual supported LearnHarness installation.
- Never weaken tests or suppress errors merely to obtain passing results.
- Distinguish software correctness from educational validity.

## Documentation

- Update the public documentation alongside consequential implementation, architectural, security, workflow, or user-facing changes.
- Keep documentation consistent with the canonical implementation and clearly mark implemented, experimental, and planned functionality.
- Record consequential architectural decisions in `docs-site/src/content/docs/architecture/decisions/`.
- Do not publish private learner data, credentials, transcripts, local environment files, or sensitive development artifacts.
- Run `npm run docs:check` and `npm run docs:build` when documentation changes.

## Completion

- Keep documentation, architectural decisions and the roadmap consistent with implementation.
- Do not stop at scaffolding, mock implementations or proposed solutions.
- Report completed changes, commits, verification results, limitations and outstanding work.
- Never claim functionality is complete or verified without supporting evidence.
