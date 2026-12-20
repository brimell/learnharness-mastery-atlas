---
title: 'ADR 0008: Concept checks and review timing'
---

Keep a versioned concept checklist separate from task-specific backfill approvals. A task approval does not certify equivalence to a concept skill. Store checklist history, prerequisites and tutor estimates in a single atomic `concept-checks.json` v1 snapshot. Validate the entire candidate change before replacement. Identify a check by session, answer, concept, rubric version and skill. Store source and quote fingerprints rather than transcripts. Bind to statement content, not display names. Require same-answer direct evidence before accepting a separately quoted prerequisite skill. Never propagate credit along graph edges.

Use Atlas criterion and dimension projections, not the reference plugin's numeric scoring engine. Skills currently form one conceptual checklist, not a full multidimensional profile. Independence is a tutor estimate, never assumed from missing metadata. A 45-day reminder since an independent demonstration is a scheduling convention, not a forgetting prediction or a score penalty. Retain historical checks across rubric changes. Exclude unverifiable sources from current results. No claim of educational validity.

## v2 archive index

The on-disk v2 index upgrades v1 on the next save. Checks older than 180 days are written to immutable, checksum-named yearly JSONL generations in the plugin data directory. Flush before atomically replacing the live index, then remove superseded generations. An interrupted save may leave an unreferenced generation, never an authoritative partial line. New archive write failures fall back to retaining checks in the atomic index. Referenced files must exist, be regular single-link files and match their checksum. Refuse to project or overwrite incomplete history; restore the index and its referenced files together from backup. The current implementation reads all generations when rebuilding the ledger and assumes one backend writer. It does not implement the reference plugin's rolling score expiry.


## Chat review v1

A separate opt-in worker checks one written answer against up to eight active rubrics at a time. Re-read the answer and rubric versions after inference and validate exact quotes using the same concept assessment operation as tutor tools. Never let the model supply independence, source IDs, timestamps or new skills. The v2 index adds optional `chatSince` (absent means disabled) and `chatReceipts` (bounded completion hashes, saved atomically with the checks). `reviewer: chat-v1` identifies these unknown-assistance observations. An interrupted run is restarted explicitly; recent completed batches including abstentions are skipped. An older plugin may discard these optional preferences and receipts on write. Backfill approvals remain separate.
