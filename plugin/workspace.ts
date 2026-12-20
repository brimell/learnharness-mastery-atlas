import type { PluginFrontendContext } from "index";
import type { DiscoveryBatch, GraphIdea } from "./backend";
import type { TaskPage } from "./history";
import {
  dimensions,
  type Approval,
  type checkProposal,
} from "../src/application/assessment/local-review";
import type {
  HistoricalSessionPreview,
  HistoricalDiscoveryPreview,
  HistoricalSessionSelection,
} from "../src/application/backfill/historical-discovery";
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
  selected: () => GraphIdea | undefined,
) {
  const nav = element("nav");
  nav.setAttribute("aria-label", "Mastery Atlas");
  const status = p("");
  status.setAttribute("role", "status");
  const view = element("div");
  panel.append(nav, status, browser, view);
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
  function history() {
    open("History");
    const idea = selected();
    const from = input("date"),
      to = input("date");
    const results = element("div");
    const controls = element("section");
    controls.className = "atlas-discovery";
    results.className = "atlas-results";
    const scope = p(
      idea
        ? "Selected concept: "
        : "Choose a concept in Concepts to review tasks.",
    );
    if (idea) scope.append(element("strong", idea.name));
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
    const actions = element("div");
    actions.className = "atlas-actions";
    controls.append(
      element("h2", "Historical discovery"),
      scope,
      p(
        "Preview up to five saved sessions locally without saving changes. Only approved tasks count as matches.",
      ),
      dates,
      actions,
    );
    view.append(controls, results);
    const bounds = () => ({
      ...(!from.value
        ? {}
        : { from: new Date(from.value + "T00:00:00").getTime() }),
      ...(!to.value
        ? {}
        : { to: new Date(to.value + "T23:59:59.999").getTime() }),
    });
    async function preview(filters: Record<string, unknown>, cursor?: string) {
      const { token, page } = await call<{
        token: string;
        page: HistoricalSessionPreview | HistoricalDiscoveryPreview;
      }>("preview", { ...filters, ...(cursor ? { cursor } : {}) });
      const heading = element(
        "h2",
        "conceptId" in page ? "Concept dry run" : "Sessions",
      );
      heading.append(element("span", String(page.sessions.length)));
      results.replaceChildren(heading);
      if (!page.sessions.length) {
        results.append(p("No saved sessions in this range."));
        return;
      }
      const choices: {
        box: HTMLInputElement;
        value: HistoricalSessionSelection;
      }[] = [];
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
          element("h3", "Updated " + updated),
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
        if ("concepts" in session) {
          function choice(text: string, value: HistoricalSessionSelection) {
            const box = input("checkbox");
            choices.push({ box, value });
            card.append(label(text, box));
          }
          if (session.concepts.length)
            choice("Whole session", { sessionId: session.sessionId });
          else identity.append(element("small", "No approved concepts yet."));
          for (const c of session.concepts)
            choice(`${c.title} · ${c.matched} matches`, {
              sessionId: session.sessionId,
              conceptId: c.conceptId,
            });
        } else if ("conceptId" in page && "concepts" in session.result) {
          card.append(
            p(
              `Matches: ${session.result.concepts[page.conceptId]?.matched ?? 0}`,
            ),
          );
        }
        if (idea) {
          const review = element("div");
          const base = {
            token,
            sessionId: session.sessionId,
            concept: idea.id,
          };
          async function load() {
            const data = await call<TaskPage>("tasks", base);
            review.replaceChildren(
              p(
                data.candidates.length
                  ? `Review for ${idea!.name} · ${idea!.statement}`
                  : "No eligible native responses with a complete task context.",
              ),
            );
            for (const c of data.candidates) {
              const task = element("details");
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
                      await load();
                      status.textContent =
                        "Scope approved. Reopen the task to check a proposal. Run a new preview before queueing.";
                    },
                    "Enter a criterion and example, confirm the scope and check that the task is current.",
                  ),
                );
              } else {
                task.append(
                  p(`Approved · ${prior.dimension}: ${prior.criterion}`),
                  p("Example: " + prior.example),
                );
                proposal(task, c, data, {
                  ...fields,
                  approval: prior.createdAt,
                });
              }
              review.append(task);
            }
          }
          review.hidden = true;
          const toggle = button("Review tasks", async () => {
            if (!review.hasChildNodes()) await load();
            review.hidden = !review.hidden;
            toggle.textContent = review.hidden ? "Review tasks" : "Hide tasks";
            toggle.setAttribute("aria-expanded", String(!review.hidden));
          });
          toggle.setAttribute("aria-expanded", "false");
          row.append(toggle);
          card.append(review);
        }
      }
      if ("conceptId" in page || choices.length)
        results.append(
          p(
            "Queueing scans every reviewed concept in each chosen session once. It does not award credit.",
          ),
          button(
            "conceptId" in page
              ? "Queue scanned sessions on this page"
              : "Queue selected sessions",
            async () => {
              const selection = choices
                .filter((c) => c.box.checked)
                .map((c) => c.value);
              if (!("conceptId" in page) && !selection.length) {
                status.textContent = "Select a session or concept first.";
                return;
              }
              await call("enqueue", { token, selection });
              await jobs();
            },
          ),
        );
      if (page.nextCursor)
        results.append(
          button("Next sessions", () => preview(filters, page.nextCursor)),
        );
    }
    function startPreview(concept?: string) {
      if (!from.reportValidity() || !to.reportValidity()) return;
      if (from.valueAsNumber > to.valueAsNumber) {
        status.textContent = "Choose an end date on or after the start date.";
        to.focus();
        return;
      }
      return preview({ ...bounds(), ...(concept ? { concept } : {}) });
    }
    if (idea)
      actions.append(
        button("Dry run for selected concept", () => startPreview(idea.id)),
      );
    actions.append(button("Preview by session", () => startPreview()));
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
    task.append(
      label("Citation source", source),
      label("Exact learner excerpt (not needed for a selection)", quote),
      label("Proposed outcome", outcome),
      label("Assistance", level),
      label("Tutor message (must precede response)", tutor),
      label("Exact tutor excerpt for assistance", hint),
      button(
        "Check proposal",
        async () => {
          output.textContent = "";
          const r = await call<ReturnType<typeof checkProposal>>("check", {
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
          output.textContent = `Source checked · assistance: ${r.assistance}. What-if projection for this proposal only: ${r.projection.level} · confidence: ${r.dimension.confidence} · ${r.dimension.assessedCriteria}/${r.dimension.applicableCriteria} criteria. Not saved or verified mastery.`;
        },
        "Check the exact learner citation, any preceding tutor quote, and the current task approval.",
      ),
      output,
    );
  }
  async function reviews() {
    open("Reviews");
    view.append(element("h2", "Local task approvals"));
    const rows = await call<(Approval & { key: string })[]>("reviews");
    if (!rows.length)
      view.append(
        p(
          "No approvals. Choose a concept, open History and review a saved task.",
        ),
      );
    for (const row of rows) {
      const card = element("section");
      const confirm = input("checkbox");
      card.append(
        element("h3", row.criterion),
        p(
          `${row.dimension} · ${row.entityId} v${row.version} · ${row.sessionId} / ${row.messageId}`,
        ),
        p("Example: " + row.example),
        label("Remove this approval", confirm),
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
      view.append(p("No jobs yet. Queue sessions from History."));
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
        card.append(p("Invalid job or changed reviews. Preview again in History and queue a new selection."));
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
    button("History", history),
    button("Reviews", reviews),
    button("Jobs", jobs),
  );
  open("Concepts");
  return () => button("Explore history", history);
}
