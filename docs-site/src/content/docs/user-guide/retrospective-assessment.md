---
title: Backfill mastery from saved sessions
---

1. Open **Mastery Atlas**. In **Concepts**, search by name, alias or statement and select a concept. Or open **Sessions**, search by title or ID and choose a saved session. The list shows the most recently updated sessions first and does not load messages.
2. Click **Backfill mastery from selection**. A session selection reads only that session; choose the concept a task tests. For a concept, optionally expand **Filter sessions by date** before starting (inclusive local modification dates). A concept selection shows up to five sessions at a time in ID order; use **Next sessions** for more. A session can appear even if it has no approved match. Sessions over 2,000 projected messages are deferred.
3. Click **Review tasks** (or **Hide tasks** to collapse without losing edits) and expand a saved question or practice task. If it tests the concept, describe the criterion and an acceptable example, choose a dimension and **Approve scope**. Do not paste transcript text into these stored fields. Approval alone gives no credit.
4. Cite an exact learner excerpt or a verified selection. Choose an outcome. Leave assistance unknown unless you can cite a preceding tutor message. **Check proposal** previews the result without saving. Confirm your judgement and click **Save assessment**. A citation check verifies the source, not the meaning of the answer. Practice working is not a final answer.

**Reviews** shows each task’s original response time, outcome, assistance and criterion level. Unknown or assisted performance is not independent. Missing evidence stays unassessed. This is a guided review, not automatic grading or an overall mastery score. To replace a review, explicitly revoke it first; this deletes the associated assessment. Changed responses or concept versions require fresh review.

Reviews stay local. Back up the plugin data directory before upgrading: the next write upgrades `reviews.json` from v1 to v2, which older versions cannot read. No model or network is used.

**Discovery jobs** are optional counts only. After changing approvals, start a new selection to refresh the counts before queueing. **Jobs** lets you run one due job, start a batch of up to five attempts, or cancel pending work. A batch continues if you close the view. **Stop batch** lets the current job finish, leaving the others queued. Batches never restart automatically. An interrupted job can be reclaimed after 60 seconds, up to three attempts. Changed reviews require a fresh selection.
