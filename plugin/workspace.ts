import { processes } from "../src/domain/thinking";
import { masteryView } from './mastery-view';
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
  type Item = GraphIdea | SessionSummary;
  const title = (item: Item) =>
    "name" in item ? item.name : item.title || item.id;
  function picker(
    container: HTMLElement,
    kind: "concepts" | "sessions",
    selected: Set<string>,
  ) {
    const concepts = kind === "concepts";
    const search = input("search");
    search.placeholder = concepts ? "Search concepts" : "Search sessions";
    search.setAttribute("aria-label", search.placeholder);
    const count = element("span");
    count.setAttribute("role", "status");
    const list = element("div");
    list.className = "atlas-list";
    const heading = element("div");
    heading.className = "atlas-heading";
    heading.append(
      element("span", "Name"),
      element("span", concepts ? "Statement" : "Updated"),
    );
    const tools = element("div");
    tools.className = "atlas-actions";
    const detail = element("div");
    const message = p("");
    message.setAttribute("role", "status");
    let rows: Item[] = [],
      matches: Item[] = [],
      page = 0;
    const size = 30;
    function control(text: string, action: () => void) {
      const el = element("button", text);
      el.type = "button";
      el.onclick = action;
      return el;
    }
    const all = control("Select all matches", () => {
      for (const item of matches) selected.add(item.id);
      render();
    });
    const clear = control("Clear selection", () => {
      selected.clear();
      render();
    });
    const pager = element("div");
    const previous = control("Previous", () => {
      page--;
      render();
      if (previous.disabled) next.focus();
    });
    const next = control("Next", () => {
      page++;
      render();
      if (next.disabled) previous.focus();
    });
    pager.append(previous, next);
    tools.append(search, all, clear, count);
    container.append(tools, message, heading, list, pager, detail);
    const from = input("date"),
      to = input("date");
    const start = button(
      "Backfill mastery from selection",
      async () => {
        const selection = rows.filter((item) => selected.has(item.id));
        if (!selection.length) return;
        if (!from.reportValidity() || !to.reportValidity()) return;
        if (from.valueAsNumber > to.valueAsNumber) {
          status.textContent = "Choose an end date on or after the start date.";
          to.focus();
          return;
        }
        await history(selection, 0, {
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
    if (concepts) container.append(options);
    container.append(start);
    function update() {
      start.disabled = clear.disabled = !selected.size;
      all.disabled = matches.every((item) => selected.has(item.id));
      count.textContent = `${matches.length} ${kind} · ${selected.size} selected`;
      detail.replaceChildren();
      if (concepts && selected.size === 1) {
        const item = rows.find((item) => selected.has(item.id));
        if (item && "statement" in item)
          detail.append(element("h3", item.name), p(item.statement));
      }
    }
    function render() {
      const offset = page * size;
      list.replaceChildren();
      for (const item of matches.slice(offset, offset + size)) {
        const box = input("checkbox");
        box.checked = selected.has(item.id);
        box.value = item.id;
        box.onchange = () => {
          if (box.checked) selected.add(item.id);
          else selected.delete(item.id);
          update();
        };
        const row = element("label");
        const name = element("span", title(item));
        const info = element(
          "small",
          "statement" in item ? item.statement : date(item.updatedAt),
        );
        name.title = `${title(item)} · ${item.id}`;
        info.title = info.textContent ?? "";
        row.append(box, name, info);
        list.append(row);
      }
      if (!matches.length)
        list.append(
          p(
            rows.length
              ? `No matching ${kind}.`
              : concepts
                ? "No concepts in the graph."
                : "No saved sessions yet.",
          ),
        );
      previous.disabled = page === 0;
      next.disabled = offset + size >= matches.length;
      pager.hidden = matches.length <= size;
      update();
    }
    function filter() {
      const query = search.value.trim().toLowerCase();
      matches = rows.filter((item) =>
        [
          title(item),
          item.id,
          ...("statement" in item ? [item.statement, ...item.aliases] : []),
        ].some((text) => text.toLowerCase().includes(query)),
      );
      page = 0;
      render();
    }
    search.oninput = filter;
    return (items: Item[], notice = "") => {
      rows = items;
      const ids = new Set(rows.map((item) => item.id));
      for (const id of selected) if (!ids.has(id)) selected.delete(id);
      message.textContent = notice;
      filter();
    };
  }
  const selectedSessions = new Set<string>();
  async function sessions() {
    open("Sessions");
    const rows = await call<SessionSummary[]>("sessions");
    const container = element("section");
    view.append(container);
    picker(container, "sessions", selectedSessions)(rows);
  }
  async function history(
    selection: Item[],
    index: number,
    bounds: { from?: number; to?: number },
  ) {
    const item = selection[index]!;
    const idea = "name" in item ? item : undefined;
    const selected = "name" in item ? undefined : item;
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
      const actions = element("div");
      actions.className = "atlas-actions";
      actions.append(
        button("Change selection", () =>
          idea ? open("Concepts") : sessions(),
        ),
      );
      if (selection.length > 1) {
        const kind = idea ? "concept" : "session";
        if (index > 0)
          actions.append(
            button(`Previous ${kind}`, () =>
              history(selection, index - 1, bounds),
            ),
          );
        actions.append(element("span", `${index + 1} of ${selection.length}`));
        if (index + 1 < selection.length)
          actions.append(
            button(`Next ${kind}`, () => history(selection, index + 1, bounds)),
          );
      }
      view.append(actions, element("h2", title(item)), results);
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
          const includeApproved = input("checkbox");
          let offset = 0;
          const run = button(
            "Run automatic review",
            async () => {
              const current = idea ?? available[picker.selectedIndex - 1];
              if (!current) return;
              picker.disabled = true;
              includeApproved.disabled = true;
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
                  includeApproved: includeApproved.checked,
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
                includeApproved.disabled = false;
                picker.disabled = false;
              }
            },
            "Could not review. Check your cheap model and refresh the selection.",
          );
          run.disabled = !idea;
          function resetRun() {
            offset = 0;
            review.replaceChildren();
            run.textContent = "Run automatic review";
            run.disabled = !idea && !picker.selectedIndex;
          }
          includeApproved.onchange = resetRun;
          picker.onchange = () => {
            includeApproved.checked = false;
            resetRun();
          };
          card.append(
            label(
              "Also assess approved tasks without outcomes. Send their criteria, dimensions and examples to the cheap model.",
              includeApproved,
            ),
            run,
            review,
          );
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
    const thinking = select(["Unclassified", ...processes]);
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
      ...(thinking.selectedIndex > 0 ? { process: thinking.value } : {}),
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
      label("Bloom process visible in the excerpt (leave selections unclassified)", thinking),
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
        p(
          row.assessment?.reviewer
            ? "Human-approved criterion · automatic assessment by cheap model"
            : row.reviewer
              ? "Automatic review · cheap model"
              : "Human review",
        ),
        p("Example: " + row.example),
        p(
          row.assessment
            ? `${date(row.assessment.timestamp)} · ${row.assessment.outcome} · thinking: ${row.assessment.process ?? "unclassified"} · assistance: ${row.assessment.assistance} · criterion level: ${row.level}`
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
    button("Mastery", async () => {
      open("Mastery");
      const root = element("div");
      view.append(root);
      await masteryView(ctx, root, button, signal);
    }, "Could not load mastery. Check saved sessions and plugin data, then reopen Mastery."),
    button("Reviews", reviews),
    button("Jobs", jobs),
  );
  open("Concepts");
  const concepts = picker(browser, "concepts", new Set());
  return (notice: string) => concepts(ideas(), notice);
}
