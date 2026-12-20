---
title: Knowledge graph browser
description: Browse graph propositions in the implemented preview.
---

**Implemented preview.** Open Mastery Atlas from the LearnHarness sidebar to browse graph ideas. Search matches names, statements and aliases. Results are paginated; **Refresh ideas** rereads the graph. Selecting an idea shows the source statement as plain text and marks it unassessed.

The backend reconciles on activation, view open and manual refresh. Concurrent syncs within one activation share a request. Failed refreshes retain already-loaded results. A whole graph projection—not a paged change feed—is supplied by the SDK.

The plugin-owned `entities.json` snapshot stores stable host IDs, names, statements, aliases, creation times, and Atlas version/archive metadata. Subsequent writes use `entities.json.bak` as a recovery copy. Missing propositions are archived; reappearing IDs retain identity. Statement changes increment entity version; alias-only changes do not. Without a host update timestamp, Atlas records observation time for edits.

No topic membership or prerequisite links are inferred. Graph arrows are not necessarily prerequisites. The preview does not inspect transcripts, call models, write to the host graph, or assess mastery. See the [retrospective assessment](./retrospective-assessment/) page for planned scope, not current functionality.
