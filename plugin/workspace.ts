import type { PluginFrontendContext } from "index";
import type { DiscoveryBatch, GraphIdea } from "./backend";
import type { TaskPage } from "./history";
import {
  dimensions,
  type Approval,
  type checkProposal,
  reviewedLevel,
} from "../src/application/assessment/local-review";
import type {
  HistoricalSessionPreview,
  HistoricalDiscoveryPreview,
} from "../src/application/backfill/historical-discovery";
import type { SessionSummary } from "../src/host/adapter";
import type { BackgroundJob } from "../src/application/jobs";

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}
const p = (s: string) => element("p", s);
function label(text: string, field: HTMLElement) {
  const el = element("label", text);
  el.append(field);
  return el;
}
function input(type = "text") {
  const el = element("input");
  el.type = type;
  el.maxLength = 500;
  return el;
}
function select(options: readonly string[]) {
  const el = element("select");
  for (const text of options) el.append(element("option", text));
  return el;
}
const date = (n: number) => new Date(n).toLocaleString();
function counts(
  result: HistoricalSessionPreview["sessions"][number]["result"],
) {
  return result.outcome === "scanned"
    ? `${result.reviewed} reviewed · ${result.deferred} deferred · ${result.excluded} excluded`
    : result.outcome.replaceAll("_", " ");
}
export function workspace(
  ctx: PluginFrontendContext,
  signal: AbortSignal,
  panel: HTMLElement,
  browser: HTMLElement,
  ideas: () => GraphIdea[],
) {
  const nav = element("nav");
  nav.setAttribute("aria-label", "Mastery Atlas");
  const status = p("");
  status.setAttribute("role", "status");
  const view = element("div");
  panel.append(element("h2", "Backfill mastery"), nav, status, browser, view);
  let generation = 0;
  let busy = false;
  function button(
    text: string,
    action: () => void | Promise<void>,
    error = "Could not complete this step. Refresh the preview and try again.",
  ) {
    const el = element("button", text);
    el.type = "button";
    el.onclick = async () => {
      if (busy || signal.aborted) return;
      const current = generation;
      busy = true;
      el.disabled = true;
      status.textContent = "Working…";
      try {
        await action();
        if (current === generation && status.textContent === "Working…")
          status.textContent = "";
      } catch {
        if (!signal.aborted) status.textContent = error;
      } finally {
        busy = false;
        el.disabled = false;
      }
    };
    return el;
  }
  async function call<T>(
    action: string,
    fields: Record<string, unknown> = {},
  ): Promise<T> {
    const start = generation;
    const result = await ctx.call<T>("history", { action, ...fields });
    if (signal.aborted || start !== generation || !panel.parentNode)
      throw Error("Closed");
    return result;
  }
  function open(name: string) {
    generation++;
    status.textContent = "";
    browser.hidden = name !== "Concepts";
    view.replaceChildren();
    for (const tab of Array.from(nav.children))
      tab.setAttribute("aria-pressed", String(tab.textContent === name));
  }
  function backfill(idea?: GraphIdea, session?: SessionSummary) {
    const from = input("date"),
      to = input("date");
    const start = button(
      "Backfill mastery from selection",
      async () => {
        if (!idea && !session) return;
        if (!from.reportValidity() || !to.reportValidity()) return;
        if (from.valueAsNumber > to.valueAsNumber) {
          status.textContent = "Choose an end date on or after the start date.";
          to.focus();
          return;
        }
        await history(idea, session, {
          ...(from.value
            ? { from: new Date(from.value + "T00:00:00").getTime() }
            : {}),
          ...(to.value
            ? { to: new Date(to.value + "T23:59:59.999").getTime() }
            : {}),
        });
      },
      "Could not load this selection. Refresh and try again.",
    );
    start.className = "atlas-primary";
    start.disabled = !idea && !session;
    if (!idea) return start;
    const options = element("details");
    const dates = element("div");
    dates.className = "atlas-dates";
    dates.append(
      label("Updated from (local date)", from),
      label("Through", to),
      button("Clear dates", () => {
        from.value = to.value = "";
        from.focus();
      }),
    );
    options.append(element("summary", "Filter sessions by date"), dates);
    const controls = element("div");
    controls.append(options, start);
    return controls;
  }
  async function sessions() {
    open("Sessions");
    const rows = await call<SessionSummary[]>("sessions");
    if (!rows.length) {
      view.append(p("No saved sessions yet."));
      return;
    }
    const search = input("search");
    const picker = element("select");
    const action = element("div");
    function update() {
      action.replaceChildren(
        backfill(
          undefined,
          rows.find((row) => row.id === picker.value),
        ),
      );
    }
    function filter() {
      const query = search.value.trim().toLowerCase();
      const matches = rows.filter((row) =>
        [row.title, row.id].some((text) => text?.toLowerCase().includes(query)),
      );
      picker.replaceChildren(
        new Option(
          matches.length ? "Choose a session" : "No matching sessions",
          "",
        ),
      );
      for (const row of matches)
        picker.append(
          new Option(`${row.title || row.id} · ${date(row.updatedAt)}`, row.id),
        );
      picker.disabled = !matches.length;
      update();
    }
    search.oninput = filter;
    picker.onchange = update;
    filter();
    view.append(
      label("Search sessions", search),
      label("Saved session", picker),
      action,
    );
  }
  async function history(
    idea: GraphIdea | undefined,
    selected: SessionSummary | undefined,
    bounds: { from?: number; to?: number },
  ) {
    const filters = idea
      ? { concept: idea.id, ...bounds }
      : { sessionId: selected!.id };
    async function preview(cursor?: string) {
      const { token, page, humanReview } = await call<{
        humanReview: boolean;
        token: string;
        page: HistoricalSessionPreview | HistoricalDiscoveryPreview;
      }>("preview", { ...filters, ...(cursor ? { cursor } : {}) });
      open("Backfill");
      const results = element("div");
      results.className = "atlas-results";
      view.append(
        button("Change selection", () =>
          idea ? open("Concepts") : sessions(),
        ),
        element("h2", idea?.name ?? selected?.title ?? selected!.id),
        results,
      );
      if (!page.sessions.length) {
        results.append(p("No saved sessions found."));
        return;
      }
      results.append(
        p(
          !humanReview
            ? "Run automatic review to send up to five eligible tasks, learner responses and the selected concept to your LearnHarness cheap model. Charges may apply. Results are saved in Reviews."
            : idea
              ? "Review saved tasks that test this concept. Only confirmed outcomes are saved."
              : "Choose the concept tested by a task, then review the response.",
        ),
      );
      for (const session of page.sessions) {
        const card = element("section");
        results.append(card);
        const row = element("div");
        row.className = "atlas-session";
        const identity = element("div");
        const updated = new Date(session.updatedAt).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        });
        identity.append(
          element("h3", selected?.title || "Updated " + updated),
          element("code", session.sessionId),
        );
        row.append(identity);
        card.append(row);
        const { result } = session;
        if (result.outcome !== "scanned") {
          row.append(p(counts(result)));
          continue;
        }
        const stats = element("div");
        stats.className = "atlas-stats";
        for (const key of ["reviewed", "deferred", "excluded"] as const) {
          const stat = element("span", ` ${key}`);
          stat.prepend(element("strong", String(result[key])));
          stats.append(stat);
        }
        row.append(stats);
        if ("conceptId" in page && "concepts" in result)
          identity.append(
            element(
              "small",
              `Matches: ${result.concepts[page.conceptId]?.matched ?? 0}`,
            ),
          );
        const review = element("div");
        const available = ideas();
        const picker = select([
          "Choose a concept",
          ...(idea ? [] : available.map((item) => item.name)),
        ]);
        if (!idea) {
          if (!available.length) {
            card.append(
              p(
                "No concepts available. Refresh Concepts before reviewing this session.",
              ),
            );
            continue;
          }
          card.append(label("Concept", picker));
          picker.onchange = () => {
            review.replaceChildren();
            showTasks(false);
            toggle.disabled = !picker.selectedIndex;
          };
        }
        if (!humanReview) {
          let offset = 0;
          const run = button(
            "Run automatic review",
            async () => {
              const current = idea ?? available[picker.selectedIndex - 1];
              if (!current) return;
              picker.disabled = true;
              try {
                const outcome = await call<
                  | { missingModel: true }
                  | {
                      saved: number;
                      skipped: number;
                      failed: number;
                      next: number | null;
                    }
                >("automatic", {
                  token,
                  sessionId: session.sessionId,
                  concept: current.id,
                  offset,
                });
                if ("missingModel" in outcome) {
                  review.textContent =
                    "Configure the cheap model in LearnHarness or enable human review in Mastery Atlas settings.";
                  return;
                }
                const { saved, skipped, failed, next } = outcome;
                review.textContent =
                  saved + skipped + failed === 0
                    ? "No new eligible tasks for this concept."
                    : `${saved} saved · ${skipped} skipped · ${failed} failed` +
                      (failed
                        ? ". Check your cheap model or try human review in settings."
                        : "");
                if (saved) {
                  stats.replaceChildren(p("Select again to refresh counts."));
                  identity.querySelector("small")?.remove();
                }
                offset = next ?? 0;
                run.textContent =
                  next === null ? "Run automatic review" : "Review next tasks";
              } finally {
                picker.disabled = false;
              }
            },
            "Could not review. Check your cheap model and refresh the selection.",
          );
          run.disabled = !idea;
          picker.onchange = () => {
            offset = 0;
            review.replaceChildren();
            run.textContent = "Run automatic review";
            run.disabled = !picker.selectedIndex;
          };
          card.append(run, review);
          continue;
        }
        async function load(reopen?: string) {
          const current = idea ?? available[picker.selectedIndex - 1];
          if (!current) {
            status.textContent = "Choose a concept first.";
            return;
          }
          const base = {
            token,
            sessionId: session.sessionId,
            concept: current.id,
          };
          const data = await call<TaskPage>("tasks", base);
          if (!idea && available[picker.selectedIndex - 1] !== current) return;
          review.replaceChildren(
            p(
              data.candidates.length
                ? `Review for ${current.name} · ${current.statement}`
                : "No eligible native responses with a complete task context.",
            ),
          );
          for (const c of data.candidates) {
            const task = element("details");
            task.open = reopen === c.digest;
            task.append(
              element("summary", c.task.prompt),
              p(`${c.kind} · ${date(c.source.originalTimestamp)}`),
            );
            const context = c.taskContext!;
            if (context.kind === "practice")
              task.append(p("Practice mode: " + context.mode));
            else {
              if (context.details) task.append(p(context.details));
              if (context.kind === "choice")
                task.append(
                  p(
                    (context.multiSelect ? "Multiple" : "Single") +
                      " choice: " +
                      context.options
                        .map((o) => `${o.index}. ${o.label}`)
                        .join(" · "),
                  ),
                );
            }
            const fields = {
              ...base,
              digest: c.digest,
              version: data.version,
            };
            const prior = data.matching.find((a) => a.digest === c.digest);
            if (!prior) {
              const criterion = input(),
                example = input(),
                dimension = select(dimensions),
                confirm = input("checkbox");
              task.append(
                p(
                  "Define what this task asks for, not how well it was answered. Criterion and example are stored locally. Do not paste transcript text.",
                ),
                label("Observable criterion", criterion),
                label("Acceptable evidence example", example),
                label("Dimension", dimension),
                label(
                  "I reviewed the task and it elicits this criterion",
                  confirm,
                ),
                button(
                  "Approve scope",
                  async () => {
                    if (
                      !confirm.checked ||
                      !criterion.value.trim() ||
                      !example.value.trim()
                    )
                      throw Error();
                    await call("approve", {
                      ...fields,
                      confirm: true,
                      criterion: criterion.value,
                      example: example.value,
                      dimension: dimension.value,
                    });
                    await load(c.digest);
                    status.textContent =
                      "Scope approved. Review the learner’s response next.";
                  },
                  "Enter a criterion and example, confirm the scope and check that the task is current.",
                ),
              );
            } else {
              task.append(
                p(`Approved · ${prior.dimension}: ${prior.criterion}`),
                p("Example: " + prior.example),
              );
              if (prior.assessment)
                task.append(
                  p(
                    `Saved: ${prior.assessment.outcome} · criterion level: ${reviewedLevel(prior)}`,
                  ),
                );
              else
                proposal(task, c, data, {
                  ...fields,
                  approval: prior.createdAt,
                });
            }
            review.append(task);
          }
        }
        function showTasks(visible: boolean) {
          review.hidden = !visible;
          toggle.textContent = visible ? "Hide tasks" : "Review tasks";
          toggle.setAttribute("aria-expanded", String(visible));
        }
        const toggle = button("Review tasks", async () => {
          if (!review.hasChildNodes()) await load();
          if (review.hasChildNodes()) showTasks(review.hidden);
        });
        showTasks(false);
        if (idea) row.append(toggle);
        else {
          toggle.disabled = true;
          card.append(toggle);
        }
        card.append(review);
      }
      if (page.nextCursor)
        results.append(button("Next sessions", () => preview(page.nextCursor)));
      const extra = element("details");
      extra.append(
        element("summary", "Discovery jobs"),
        p(
          "Queue a count of reviewed tasks for these sessions. This does not assess responses.",
        ),
        button("Queue discovery", async () => {
          const selection = page.sessions
            .filter((s) => "concepts" in s && s.concepts.length)
            .map((s) => ({ sessionId: s.sessionId }));
          if (!("conceptId" in page) && !selection.length) {
            status.textContent =
              "No reviewed concepts. After reviewing a task, select the session again.";
            return;
          }
          await call("enqueue", { token, selection });
          await jobs();
        }),
      );
      results.append(extra);
    }
    await preview();
  }
  function proposal(
    task: HTMLElement,
    c: TaskPage["candidates"][number],
    data: TaskPage,
    fields: Record<string, unknown>,
  ) {
    const citations: unknown[] = [];
    const names: string[] = [];
    for (const q of c.quoteSources) {
      task.append(p(`${q.channel}: ${q.text}`));
      names.push(q.channel);
      citations.push({ kind: "quote", channel: q.channel });
    }
    if (c.kind === "question-answer")
      for (const s of c.selections) {
        names.push(`Selected ${s.index}: ${s.label}`);
        citations.push({ kind: "selection", index: s.index });
      }
    const source = select(names),
      quote = element("textarea"),
      outcome = select([
        "indeterminate",
        "demonstrated",
        "partial",
        "contradicted",
        "not_demonstrated",
      ]);
    const level = select([
      "unknown",
      "minor_prompt",
      "substantial_hint",
      "worked_solution",
    ]);
    const tutor = select([
        "Choose tutor message",
        ...data.tutors.map((t) => t.id + ": " + t.text),
      ]),
      hint = element("textarea");
    const output = p("");
    output.setAttribute("role", "status");
    task.addEventListener("input", () => {
      output.textContent = "";
    });
    const fieldsForReview = () => ({
      ...fields,
      outcome: outcome.value,
      level: level.value,
      citation: {
        ...(citations[source.selectedIndex] as object),
        quote: quote.value,
      },
      support: {
        messageId: data.tutors[tutor.selectedIndex - 1]?.id ?? "",
        quote: hint.value,
      },
    });
    const assistance = element("div");
    assistance.append(
      label("Preceding tutor message", tutor),
      label("Exact tutor excerpt", hint),
    );
    assistance.hidden = true;
    level.onchange = () => {
      assistance.hidden = level.value === "unknown";
    };
    const confirm = input("checkbox");
    const form = element("div");
    task.append(form, output);
    const error =
      "Check the citation, assistance and task approval. Choose a definite outcome to save.";
    form.append(
      label("Citation source", source),
      label("Exact learner excerpt (not needed for a selection)", quote),
      label("Outcome", outcome),
      label("Assistance", level),
      assistance,
      button(
        "Check proposal",
        async () => {
          const r = await call<ReturnType<typeof checkProposal>>(
            "check",
            fieldsForReview(),
          );
          output.textContent = `Citation checked · criterion level: ${r.projection.level}. Not saved.`;
        },
        error,
      ),
      label("I reviewed the response and confirm this outcome", confirm),
      button(
        "Save assessment",
        async () => {
          if (!confirm.checked || outcome.value === "indeterminate") {
            status.textContent = "Choose and confirm an outcome first.";
            return;
          }
          const result = await call<string>("assess", {
            ...fieldsForReview(),
            confirm: true,
          });
          form.remove();
          output.textContent = `Saved · criterion level: ${result}. See Reviews for details.`;
        },
        error,
      ),
    );
  }
  async function reviews() {
    open("Reviews");
    view.append(element("h2", "Task reviews"));
    const rows =
      await call<(Approval & { key: string; level: string })[]>("reviews");
    if (!rows.length)
      view.append(
        p("No reviews yet. Select a session or concept to get started."),
      );
    for (const row of rows) {
      const card = element("section");
      const confirm = input("checkbox");
      card.append(
        element("h3", row.criterion),
        p(
          `${row.dimension} · ${row.entityId} v${row.version} · ${row.sessionId} / ${row.messageId}`,
        ),
        p(row.reviewer ? "Automatic review · cheap model" : "Human review"),
        p("Example: " + row.example),
        p(
          row.assessment
            ? `${date(row.assessment.timestamp)} · ${row.assessment.outcome} · assistance: ${row.assessment.assistance} · criterion level: ${row.level}`
            : "Not yet assessed",
        ),
        label(
          row.assessment
            ? "Delete this approval and assessment"
            : "Remove this approval",
          confirm,
        ),
        button("Revoke", async () => {
          if (!confirm.checked) {
            status.textContent = "Confirm removal first.";
            return;
          }
          await call("revoke", { key: row.key });
          await reviews();
        }),
      );
      view.append(card);
    }
  }
  async function jobs() {
    open("Jobs");
    const rows = await call<BackgroundJob[]>("jobs");
    const batch = await call<DiscoveryBatch>("batch-status");
    const active = batch.state === "running" || batch.state === "stopping";
    view.append(
      element("h2", "Discovery jobs"),
      p(
        "A batch runs up to five due attempts, one at a time, even if you close this view. Refresh to see progress. Stopping lets the current job finish.",
      ),
      button(active ? "Stop batch" : "Run up to 5 due jobs", async () => {
        await call(active ? "stop-batch" : "start-batch");
        await jobs();
      }),
      button("Refresh jobs", jobs),
    );
    if (!active)
      view.append(
        button("Run next due job", async () => {
          const job = await call<BackgroundJob | null>("run");
          await jobs();
          if (!job) status.textContent = "No jobs due.";
        }),
      );
    if (batch.state !== "idle")
      view.append(
        p(
          `Batch ${batch.state} · ${batch.attempts} attempts. See individual jobs for results.`,
        ),
      );
    if (!rows.length)
      view.append(
        p("No jobs yet. Queue discovery after selecting a concept or session."),
      );
    for (const job of rows) {
      const card = element("section");
      view.append(card);
      card.append(
        element("h3", String(job.payload.sessionId)),
        p(
          `${job.status} · ${date(job.createdAt)} · attempt ${job.attemptCount}/${job.maxAttempts}`,
        ),
      );
      if (job.lastError === "invalid_input")
        card.append(
          p(
            "Invalid job or changed reviews. Select the session or concept again.",
          ),
        );
      else if (job.lastError) card.append(p("Last error: " + job.lastError));
      if (job.status === "retry_wait" || job.status === "running")
        card.append(
          p("Available after " + date(job.leaseExpiresAt ?? job.availableAt)),
        );
      if (["pending", "retry_wait", "running"].includes(job.status))
        card.append(
          button("Cancel job", async () => {
            await call("cancel", { id: job.id });
            await jobs();
          }),
        );
      const r = job.discoveryResult;
      if (r) card.append(p(counts(r)));
      if (r?.outcome === "scanned")
        for (const [name, info] of Object.entries(r.concepts))
          card.append(
            p(`${name} v${info.conceptVersion} · ${info.matched} matches`),
          );
    }
  }
  nav.append(
    button("Concepts", () => open("Concepts")),
    button("Sessions", sessions),
    button("Reviews", reviews),
    button("Jobs", jobs),
  );
  open("Concepts");
  return backfill;
}
