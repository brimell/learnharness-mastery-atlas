---
title: Host integration capability matrix
description: Verified host API coverage, limitations, and current adapter behavior.
---

# Host integration capability matrix

**Status: investigation in progress.** This matrix is based on LearnHarness Community Plugin API v1 authoring documentation, not a disposable-app integration test or a complete source audit. Re-check contracts against the exact target release before declaring compatibility. The graph browser targets LearnHarness 0.9.2; this is a build target, not a claim of desktop runtime compatibility.

| Capability | Support / stability | API or source contract | Implementation / fallback |
|---|---|---|---|
| Discovery and loading | Supported, API v1; package layout is strict | `docs/plugin-authoring.md`, Package and installation | Build to `dist/manifest.json` and CommonJS backend; no source fallback |
| Lifecycle | Supported; activation once per enabled plugin per server/window, cleanup on disable | Backend `activate(ctx)`, `ctx.cleanup`, `ctx.signal` | Register lifecycle-owned resources on activation and dispose on cleanup |
| Permissions | Trusted local code, not sandboxed | Plugin authoring guide, opening and good practices | Minimise access; use only public APIs and plugin-owned data directory |
| Graph read | Supported read-only projection | Backend `ctx.learning.graph()` and `readGraphFile(name)`; graph contract | Adapter translates graph projection; fallback: report unavailable, do not read host files directly |
| Graph identity | Stable opaque node IDs (`n_…`) documented | Graph contracts | Persist host ID separately from stable internal ID; never key on title |
| Graph edge meaning | Chains/projections exist; arrows derive from chains, not necessarily prerequisite semantics | Graph contracts | Preserve relationship provenance/type as unknown unless explicitly supported; never infer prerequisite from edge alone |
| Session enumeration | Full summary list; no host paging | `ctx.learning.listSessions()` | Reader filters inclusive update-time bounds and pages locally by ascending ID; no persisted index yet |
| Session retrieval | On-demand complete native record, or `null` when absent | `ctx.learning.getSession(id)` and chat contracts | Reader projects messages and supported learner submission channels without persisting them; not called by graph browser activation |
| Message metadata | Native message IDs, timestamps and roles | Chat contracts / public type-only SDK | Preserve exact text and original millisecond timestamps; reject invalid metadata and ambiguous IDs |
| Questions/grading | Native contracts exist; plugin-specific question grading does not itself establish mastery | Question and chat contracts | Read built-in question answers from bound saved results; never treat the host’s grade as Atlas evidence |
| Tutor tools | Supported additive contributions to prober/teacher/practice | `registerTools` / `registerInstructions` | Tools invoke shared application services; omit if capability absent |
| Model invocation | Supported through `ctx.inference`, explicit model and purpose, signal | Inference contract | User-initiated `complete` with `catalog().slots.cheap`; no fallback. Human review is opt-in. |
| Background events | Supported events are live notifications, not replay log | `ctx.events.on`, e.g. `turn-settled`, `chats-changed` | Startup/reconnect reconciliation is authoritative fallback |
| Plugin data | Supported under `ctx.dataDirectory`; atomic-write guidance | Backend and data section | Versioned atomic JSON state; avoid host-reserved `data/agents`, `data/tasks`, `data/usage.jsonl` |
| SQLite | Not established by public authoring contract; native dependencies are not built by host | Package/install guidance bundles JS, leaves Node built-ins external; no SQLite guarantee | Start with atomic JSON persistence; evaluate SQLite only in target host runtime |
| UI | Supported views/actions/settings and host UI controls | Frontend extension points | Sidebar graph browser queries the persisted proposition index; backfill mode uses `registerSettings`; no private renderer imports |
| Shutdown/cancellation | Cooperative signal; no forced termination; arbitrary workers can be interrupted | Lifecycle / workers contracts | Persist checkpoints; check abort before side effects; reconcile after restart |

## Version and limitations

The build checks the installed authoring bundle for LearnHarness 0.9.2, API v1 and SDK 1.0.0, then compiles against its public declarations. The frontend registers a sidebar action and a view. For graph sync the backend reads `ctx.learning.graph().propositions`, commits a versioned entity snapshot under `ctx.dataDirectory`, and returns active entity display fields. It never writes to the host graph or infers topic membership from clusters. The API exposes no proposition update timestamp, so Atlas retains host creation time and records when it observes changes. The snapshot format also supports a job queue run on demand from Jobs. The store does not support multiple writers or persist assessment records.

The backfill session reader is checked against the same SDK and tested with mock host contexts (`node --test plugin/session-adapter.test.cjs`). Its cursor is the last returned session ID, not a host snapshot token; new sessions inserted before the cursor require rediscovery. Plain-text projection covers native user and assistant entries with one text block (or string content).

- Built-in `quiz`, `probe`, `explain`, `recall`, and `ask_user_question` results must bind to a unique earlier completed tool-call occurrence. The reader keeps free text, selections, question thinking, and reading thinking separate, and preserves explicit “don’t know” without interpreting it as demonstrated knowledge. It checks selected index, label, and value against the saved display options and the bound call’s authored options. Quiz order can differ from authored order: use the saved map when present, otherwise require unique label matches. Results with selected options but no verifiable display snapshot are omitted. It ignores generated result text, grading fields, dismissals, and errors.
- A `practice-thinking` marker in a practice session must bind to a unique earlier native `problem` call with a successful saved acknowledgement before the marker. The raw `details` fields and null acknowledgement payload were checked against the shipped 0.9.2 build; the public marker declaration types `details` as `unknown`. The reader uses the raw submission, not the model-facing `Your thinking` label, and does not infer whether it is working, a committed answer, or independent performance.

The backfill reader excludes side chats, images, multi-block prose, other custom markers, and plugin-defined submissions. It omits native submissions whose calls or results are ambiguous, including reused call IDs. It does not classify eligibility or assistance itself. History and Jobs call it on demand. The separate application assistance gate can check citations against the tutor text that this reader projects; omitted context cannot justify an independence claim. Saved-record behavior remains unverified in the desktop app.

The host graph is derived substantially from teacher prose and is not a record of learner knowledge; learner evidence must come from session transcripts. API v1 may gain capabilities without changing its number. Desktop activation still needs a disposable-profile smoke test. See [the graph browser guide](graph-browser-preview.md) for the verified coverage and remaining steps.

## Concept check integration (0.9.2)

The teacher, practice and prober contributions register `mastery_query_nodes`, `mastery_list_sources`, `mastery_calibrate_node`, `mastery_record_evidence`, `mastery_assess_answer` and `mastery_pending_assessments`. Do not enable another plugin contributing these names at the same time. The model decides whether to call them. Pending discovery is read-only and uses same-session proposition provenance, not a workspace-wide grading pass. Tutor checks reuse the native source gate and additionally accept plain learner replies immediately following a completed tutor question with a question mark. A host incorrect grade vetoes positive tutor checks; a correct grade alone never creates evidence. Typed-answer relevance and assistance are tutor judgments, not verified facts. Tool results can expose saved excerpts to the current session's model. Reports re-read referenced sessions and omit changed or deleted answers. Cluster labels are presentation folders only, not proof of topic mastery.

The live tutor adapter additionally binds plugin question answers to the saved occurrence and snapshot, and practice submissions to an acknowledged open plugin problem. It uses submitted values, not object keys, generated feedback or model solutions. It does not assess images. Native selected options require a verified display index (`selectionIndex`), not an `observed` quote of the option label. Backfill does not use these plugin-defined submission paths.
