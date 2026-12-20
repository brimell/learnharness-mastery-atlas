---
title: Host integration capability matrix
description: Verified host API coverage, limitations, and current adapter behavior.
---

# Host integration capability matrix

**Status: investigation in progress.** This matrix is based on LearnHarness Community Plugin API v1 authoring documentation, not a disposable-app integration test or a complete source audit. Re-check contracts against the exact target release before declaring compatibility. The graph browser preview targets LearnHarness 0.9.2; this is a build target, not a claim of runtime compatibility.

| Capability | Support / stability | API or source contract | Implementation / fallback |
|---|---|---|---|
| Discovery and loading | Supported, API v1; package layout is strict | `docs/plugin-authoring.md`, Package and installation | Build to `dist/manifest.json` and CommonJS backend; no source fallback |
| Lifecycle | Supported; activation once per enabled plugin per server/window, cleanup on disable | Backend `activate(ctx)`, `ctx.cleanup`, `ctx.signal` | Register lifecycle-owned resources on activation and dispose on cleanup |
| Permissions | Trusted local code, not sandboxed | Plugin authoring guide, opening and good practices | Minimise access; use only public APIs and plugin-owned data directory |
| Graph read | Supported read-only projection | Backend `ctx.learning.graph()` and `readGraphFile(name)`; graph contract | Adapter translates graph projection; fallback: report unavailable, do not read host files directly |
| Graph identity | Stable opaque node IDs (`n_…`) documented | Graph contracts | Persist host ID separately from stable internal ID; never key on title |
| Graph edge meaning | Chains/projections exist; arrows derive from chains, not necessarily prerequisite semantics | Graph contracts | Preserve relationship provenance/type as unknown unless explicitly supported; never infer prerequisite from edge alone |
| Session enumeration | Supported | `ctx.learning.listSessions()` | Incremental index; reconcile on activation/events |
| Session retrieval | Supported, native records/messages | `ctx.learning.getSession(id)` and chat contracts | Extract learner messages from transcripts; preserve original timestamp and source hash |
| Message metadata | Message IDs and timestamps documented; exact subtype projection must use matching SDK | Chat contracts / public type-only SDK | Adapter boundary; skip malformed/unsupported records with diagnostics |
| Questions/grading | Native contracts exist; plugin-specific question grading does not itself establish mastery | Question and chat contracts | Use saved transcript/question metadata where present; otherwise classify cautiously |
| Tutor tools | Supported additive contributions to prober/teacher/practice | `registerTools` / `registerInstructions` | Tools invoke shared application services; omit if capability absent |
| Model invocation | Supported through `ctx.inference`, explicit model and purpose, signal | Inference contract | Explicit model choice and background purpose; no credential fallback; deterministic non-model path if unavailable |
| Background events | Supported events are live notifications, not replay log | `ctx.events.on`, e.g. `turn-settled`, `chats-changed` | Startup/reconnect reconciliation is authoritative fallback |
| Plugin data | Supported under `ctx.dataDirectory`; atomic-write guidance | Backend and data section | Versioned atomic JSON state; avoid host-reserved `data/agents`, `data/tasks`, `data/usage.jsonl` |
| SQLite | Not established by public authoring contract; native dependencies are not built by host | Package/install guidance bundles JS, leaves Node built-ins external; no SQLite guarantee | Start with atomic JSON persistence; evaluate SQLite only in target host runtime |
| UI | Supported views/actions/settings and host UI controls | Frontend extension points | Defer UI until backend vertical slice; no private renderer imports |
| Shutdown/cancellation | Cooperative signal; no forced termination; arbitrary workers can be interrupted | Lifecycle / workers contracts | Persist checkpoints; check abort before side effects; reconcile after restart |

## Version and limitations

The preview build checks the installed authoring bundle for LearnHarness 0.9.2, API v1 and SDK 1.0.0, then compiles against its public declarations. The frontend registers a sidebar action and view. The backend reads `ctx.learning.graph().propositions`, reconciles an entity-only snapshot under the plugin-owned data directory, and returns active entity display fields. It does not write to the host graph, infer topic membership from clusters, read session transcripts, or call models. The snapshot does not establish multi-process writer support or migrations for assessment records. Desktop activation still needs a disposable-profile smoke test. API v1 may gain capabilities without changing its number. The host graph is derived substantially from teacher prose and is not a record of learner knowledge; learner evidence must come from session transcripts.
