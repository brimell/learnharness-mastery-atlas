---
title: Mastery profiles
---

Open **Mastery** to browse all active concepts by graph cluster or source session. Folder counts show assessed concepts out of the total. Search by name, statement, folder or ID. Select **Review due only** to narrow the list. Click a concept for its checklist, confidence, prerequisites and verified evidence. Open the source session from a check or delete that check. **Refresh mastery** rebuilds the display and rechecks saved answers. **Export MD** and **Export JSON** download the entire displayed snapshot, not just filtered results. Exports include private graph information.

During a lesson, the tutor can check observable skills against exact saved learner answers. Tool use is not guaranteed. Continue the same session for newly created concepts or ask for a fresh check. A separate quote is required for prerequisite credit. No credit propagates automatically. Backfill assessments have task-specific criteria; see **Reviews**, not the concept checklist, for those outcomes.

**Background drafting** is optional. It uses the host cheap model with background permission. **Draft all now** runs once even when automatic drafting is off. It processes missing checklists in batches of twelve until done or paused, skipping statements longer than 1,000 characters. Each batch can incur charges. Refresh after enabling to see results. If paused, check the provider and select **Retry drafting**. The tutor can refine an unused draft. To edit or lock skills yourself, expand **Override calibration**. Enter two to six short skills and optionally up to eight real prerequisite IDs. Cycles are rejected. Changing skills starts a new version without deleting old checks. Approving locks the checklist; changing only links does not approve it. A changed proposition statement requires fresh calibration.

### Check past and future answers

1. Under **Background drafting**, use **Draft all now** or configure checklists manually. Enable drafting too if you want new concepts to receive checklists automatically.
2. **Scan saved chats** checks all saved sessions against available checklists. It waits for an active draft run. Use **Refresh mastery** for progress or **Stop chat scan** to interrupt. Run again to resume after a failure or restart. Completed batches are fingerprinted locally.
3. **Update from new chats** checks new responses in both new and existing sessions after a saved turn. It stays enabled across restarts. **Disable chat updates** stops the scan and turns off future checks. If a concept was extracted after the turn, run the historical scan again once it has a checklist.

Atlas checks eligible written answers, including plain text immediately following a completed tutor question with a question mark. It does not treat every chat message as a demonstration. Selection-only answers need task review or a tutor check. Chat scans require exact excerpts, retain the original answer date and mark assistance unknown. They can contribute evidence and Bloom labels, not independent mastery by themselves. Inspect **chat scan** entries on a concept and open the original session to verify the interpretation.

**—** means unassessed, not low knowledge. Atlas reports the deterministic checklist state, coverage and evidence confidence, not an average of ordinal scores. A missing essential skill prevents a complete assessment. Independent successes support competence; repeated distinct successes can support an advanced estimate. Hints, unknown assistance and unresolved misses limit what can be concluded. These are tutor estimates, not certifications. The 45-day reminder does not lower a level.

## What the learner actually did

Instead of a 1–5 rating, the folder list summarizes **independently demonstrated thinking**. Open the concept to see the six processes in Bloom's revised taxonomy: remember, understand, apply, analyze, evaluate and create. These are not prerequisites for one another. The detail panel separates independent, assisted and unknown-assistance demonstrations from unsuccessful checks. Untagged checks still count toward their skills, not toward a thinking process. Task-specific tags appear separately in **Reviews**.

**Try next** suggests a way to study. For example, if you can explain two concepts, compare the underlying principles, group examples by those principles, then predict what changes when one assumption fails. After a worked solution, try a different case without the solution. These prompts encourage connected understanding and transfer; merely seeing a prompt does not count as evidence.
