---
title: Backfill mastery from saved sessions
---

1. Open **Mastery Atlas**. In **Concepts**, search by name, alias, statement or ID. In **Sessions**, search by title or ID. Sessions appear most recently updated first, without loading messages. Click rows to toggle individual checkboxes. **Select all matches** adds every match across pages. Changing the search or page keeps earlier selections, including hidden ones. **Clear selection** resets the current tab.
2. Click **Backfill mastery from selection** to review the checked items in list order, one at a time. Use **Next concept** or **Next session** and the corresponding previous button to move between items. Save edits before switching. **Change selection** returns to the checked list. In human review, for a selected session, choose the concept a task tests. For concepts, optionally set **Filter sessions by date** before starting (inclusive local modification dates for all selected concepts). Each concept shows up to five sessions at a time in ID order; **Next sessions** loads another page for that concept. A session can appear even if it has no approved match. Sessions over 2,000 projected messages are deferred.
3. Click **Run automatic review** once for the entire selection. Selected sessions are checked against every active concept; selected concepts cover all session pages within the date filter. This sends the concept, task context and learner response to your LearnHarness **cheap** model (one request per eligible task and concept pair, in batches of five; charges may apply). No other model is substituted. Existing outcomes are never overwritten. To include tasks you approved but did not assess, check **Also assess approved tasks** before running. This also sends your approved criterion, dimension and example to the model. The model cannot change them. Leave this unchecked to keep those fields local. Use **Stop after batch** to interrupt the run. Skipped or failed tasks receive no assessment. Check the results in **Reviews**; model judgements can be wrong.

## Optional human review

Turn on **Use human review for mastery backfill** in Mastery Atlas settings, then start a new selection. This replaces automatic review with local forms and makes no model calls.

1. Click **Review tasks** (or **Hide tasks** to collapse without losing edits) and expand a saved question or practice task. If it tests the concept, describe the criterion and an acceptable example, choose a dimension and **Approve scope**. Do not paste transcript text into these stored fields. Approval alone gives no credit.
2. Cite an exact learner excerpt or a verified selection. Choose an outcome. Leave assistance unknown unless you can cite a preceding tutor message. **Check proposal** previews the result without saving. Confirm your judgement and click **Save assessment**. A citation check verifies the source, not the meaning of the answer. Practice working is not a final answer.

## Saved results

**Reviews** shows each task’s original response time, outcome, assistance and criterion level. Reviews distinguish human-approved criteria with automatic assessments from fully automatic and fully human reviews. Unknown or assisted performance is not independent. Missing evidence stays unassessed. Results apply only to the cited task and criterion, not overall mastery. To replace a review, explicitly revoke it first; this deletes the associated assessment. Changed responses or concept versions require fresh review.

Reviews stay local. Back up the plugin data directory before upgrading: the next write upgrades `reviews.json` from v1 or v2 to v3, which older versions cannot read. Generated rubric text may contain sensitive details.

**Discovery jobs** are optional counts for the current preview page only. After changing approvals, start a new selection to refresh the counts before queueing. **Jobs** lets you run one due job, start a batch of up to five attempts, or cancel pending work. A batch continues if you close the view. **Stop batch** lets the current job finish, leaving the others queued. Batches never restart automatically. An interrupted job can be reclaimed after 60 seconds, up to three attempts. Changed reviews require a fresh selection.

For a quoted response, choose the Bloom process actually visible in the excerpt. Leave it **Unclassified** if unclear, or for a selected option. Automatic review may also classify the cited thinking. An answer to a question asking for evaluation might only recall a fact. Classification does not imply correctness, independence, or completion of a supposed lower level.
