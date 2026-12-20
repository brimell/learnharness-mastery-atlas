# Mastery Atlas 0.1.0 — experimental preview

## Functionality

- Read-only graph proposition browser with a LearnHarness sidebar action.
- Experimental saved-task review, citation and projection previews, session-grouped discovery and manually run jobs.
- Experimental, host-independent domain prototypes for evidence-source validation, graph reconciliation, mastery projection, and atomic JSON entity persistence. These prototypes are not integrated into an end-to-end assessment workflow and must not be presented as completed learner assessment functionality.

## Compatibility and installation

- Targets LearnHarness 0.9.2, plugin API v1, SDK 1.0.0; manifest minimum app version is 0.9.2.
- Install the built ZIP into `<plugins-directory>/learnharness-mastery-atlas/dist/`, refresh Community plugins, then enable Mastery Atlas. Preserve sibling `data/` when updating. The packaged artifact still requires disposable-profile host verification before publication.

## Known limitations

- Packaged activation and use in a supported LearnHarness installation have not been verified.
- Evidence capture, transcript processing, model-assisted interpretation, complete persistence/migrations, and end-to-end mastery assessment are incomplete.
- No educational validity claim has been established. The graph is not evidence of learner understanding.

## Privacy

History and review read saved sessions on demand. The plugin stores local graph snapshots, job checkpoints, identifiers, fingerprints and reviewer-supplied rubric fields, not transcripts or checked proposals. It makes no model calls or network requests. Plugins are trusted local code and are not sandboxed.
