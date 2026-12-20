import type { PluginFrontendContext } from "index";
import type { ConceptReport } from "./concepts";
type NodeProfile = ConceptReport["snapshot"]["nodes"][number];
type Button = (
  name: string,
  action: () => void | Promise<void>,
  error?: string,
) => HTMLButtonElement;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const result = document.createElement(tag);
  result.textContent = text;
  return result;
}
const date = (time: number | null) =>
  time === null ? "—" : new Date(time).toLocaleDateString();
function thinkingSummary(node: NodeProfile) {
  if (node.level === "unassessed") return "—";
  const independent = node.thinking
    .filter((t) => t.independent.length)
    .map((t) => t.process);
  return independent.length
    ? independent.join(", ")
    : "No independent process recorded";
}
function download(name: string, content: string, type: string) {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function markdown(nodes: NodeProfile[]) {
  const safe = (s: string) =>
    s.replace(/[\r\n]+/g, " ").replace(/[\\`*_{}[\]()<>|#!]/g, "\\$&");
  return [
    "# Mastery Atlas",
    "",
    "Tutor estimates only. — means unassessed.",
    "",
    "| Folder | Concept | Independent thinking | Skills assessed | Last check | Review due |",
    "|---|---|---|---|---|---|",
    ...nodes.map((n) =>
      [
        "",
        safe(n.folder),
        safe(n.name),
        thinkingSummary(n),
        n.assessedCriteria + "/" + n.applicableCriteria,
        date(n.lastStudiedAt),
        n.reviewDue ? "Yes" : "No",
        "",
      ].join(" | "),
    ),
  ].join("\n");
}
export async function masteryView(
  ctx: PluginFrontendContext,
  root: HTMLElement,
  button: Button,
  signal: AbortSignal,
) {
  const search = el("input");
  search.type = "search";
  search.placeholder = "Find a concept, folder or ID";
  search.setAttribute("aria-label", search.placeholder);
  const due = el("input");
  due.type = "checkbox";
  const dueLabel = el("label", " Review due only");
  dueLabel.prepend(due);
  const list = el("div"),
    detail = el("section");
  detail.hidden = true;
  detail.tabIndex = -1;
  const controls = el("div");
  controls.className = "atlas-mastery-controls";
  const columns = el("div");
  columns.className = "atlas-mastery-columns";
  columns.append(list, detail);
  const settings = el("details");
  const notice = el("p");
  notice.setAttribute("role", "status");
  root.append(
    el("h2", "Concept mastery"),
    el(
      "p",
      "Thinking shown independently in saved answers · tutor estimates. — means unassessed. Task-specific backfill results remain in Reviews.",
    ),
    controls,
    settings,
    notice,
    columns,
  );
  let report: ConceptReport;
  function show(n: NodeProfile) {
    detail.hidden = false;
    detail.replaceChildren(
      button("Close details", () => {
        detail.hidden = true;
        search.focus();
      }),
      el("h3", n.name),
      el("code", n.id),
      el("p", n.statement),
      el(
        "p",
        n.level.replaceAll("_", " ") +
          " · " +
          n.confidence +
          " confidence · " +
          n.assessedCriteria +
          " of " +
          n.applicableCriteria +
          " skills assessed",
      ),
      el(
        "p",
        "Only independent demonstrations support competence. Missing skills limit coverage; assistance and unresolved misses are shown separately.",
      ),
    );
    detail.append(
      el("h3", "Bloom’s taxonomy"),
      el(
        "p",
        "These describe kinds of thinking, not a ladder. Only the cited process is counted.",
      ),
    );
    for (const row of n.thinking) {
      const counts = [
        ["independent", row.independent.length],
        ["assisted", row.assisted.length],
        ["assistance unknown", row.unknown.length],
        ["not demonstrated", row.other.length],
      ] as const;
      const summary = counts
        .filter(([, count]) => count)
        .map(([name, count]) => count + " " + name)
        .join(" · ");
      detail.append(el("p", row.process + " — " + (summary || "unassessed")));
    }
    detail.append(el("h3", "Try next"), el("p", n.practice));
    if (n.reviewDue)
      detail.append(
        el(
          "p",
          "Review due: at least one skill has gone 45 days without a fresh independent demonstration.",
        ),
      );
    detail.append(
      el(
        "h3",
        n.origin
          ? "Checklist · " + n.origin + " v" + n.version
          : "No checklist yet",
      ),
    );
    for (const item of n.items)
      detail.append(
        el(
          "p",
          item.criterionId +
            " — " +
            item.level.replaceAll("_", " ") +
            " · " +
            item.confidence +
            " confidence",
        ),
      );
    const nodes = report.snapshot.nodes;
    if (n.prerequisites.length) detail.append(el("h3", "Prerequisites"));
    for (const id of n.prerequisites) {
      const linked = nodes.find((p) => p.id === id);
      detail.append(
        linked
          ? button(linked.name, () => show(linked))
          : el("p", id + " (unavailable)"),
      );
    }
    const override = el("details");
    const facets = el("textarea");
    facets.rows = 6;
    facets.value = n.items.map((x) => x.criterionId).join("\n");
    const links = el("input");
    links.value = n.prerequisites.join(", ");
    const approve = el("input");
    approve.type = "checkbox";
    const lock = el("label", " Approve and lock this checklist");
    lock.prepend(approve);
    const skills = el(
      "label",
      "2–6 observable skills, one per line (120 characters each)",
    );
    skills.append(facets);
    const ids = el("label", "Prerequisite IDs, comma separated (up to 8)");
    ids.append(links);
    override.append(
      el("summary", "Override calibration"),
      skills,
      ids,
      lock,
      el(
        "p",
        "Changing skills locks the new checklist and starts a new assessment history. Old checks are retained.",
      ),
      button(
        "Save calibration",
        () =>
          load(
            {
              action: "configure",
              nodeId: n.id,
              revision: n.revision,
              facets: facets.value
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean),
              prerequisites: links.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              approve: approve.checked,
            },
            n.id,
          ),
        "Check skill wording, prerequisite IDs and cycles, or refresh a stale checklist.",
      ),
    );
    detail.append(override, el("h3", "Evidence"));
    if (!n.evidence.length)
      detail.append(
        el(
          "p",
          "No verified checks for this checklist. Continue the teaching session or ask for a fresh check.",
        ),
      );
    for (const c of n.evidence) {
      const remove = el("details");
      remove.append(
        el("summary", "Delete check"),
        button("Confirm deletion", () =>
          load({ action: "delete-check", id: c.id }, n.id),
        ),
      );
      detail.append(
        el(
          "p",
          date(c.timestamp) +
            " · " +
            c.criterionId +
            " · " +
            (c.process ?? "unclassified") +
            " · " +
            c.outcome.replaceAll("_", " ") +
            " · " +
            (c.reviewer ? "chat scan · " : "") +
            c.assistance.replaceAll("_", " ") +
            (c.fromNode ? " · via advanced work: " + c.fromNode : ""),
        ),
        button("Open session " + c.sessionId, () =>
          ctx.app.openSession(c.sessionId),
        ),
        remove,
      );
    }
    detail.focus();
  }
  function render() {
    const filter = search.value.toLowerCase().trim();
    const folders = new Map<string, NodeProfile[]>();
    for (const n of report.snapshot.nodes) {
      if (
        (due.checked && !n.reviewDue) ||
        ![n.id, n.name, n.statement, n.folder]
          .join(" ")
          .toLowerCase()
          .includes(filter)
      )
        continue;
      const rows = folders.get(n.folder) ?? [];
      rows.push(n);
      folders.set(n.folder, rows);
    }
    list.replaceChildren();
    if (!folders.size) list.append(el("p", "No matching concepts."));
    for (const [name, rows] of [...folders].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const folder = el("details");
      folder.open = !!filter || due.checked;
      const assessed = rows.filter((n) => n.lastStudiedAt !== null);
      const latest = assessed.reduce(
        (last, n) => Math.max(last, n.lastStudiedAt!),
        0,
      );
      folder.append(
        el(
          "summary",
          name +
            " · " +
            assessed.length +
            "/" +
            rows.length +
            " assessed · " +
            date(assessed.length ? latest : null),
        ),
      );
      for (const n of rows.sort((a, b) => a.name.localeCompare(b.name)))
        folder.append(
          button(
            n.name +
              " · " +
              thinkingSummary(n) +
              " · " +
              date(n.lastStudiedAt) +
              (n.reviewDue ? " · Due" : ""),
            () => show(n),
          ),
        );
      list.append(folder);
    }
  }
  async function load(
    input: Record<string, unknown> = { action: "report" },
    selected?: string,
  ) {
    const value = await ctx.call<ConceptReport>("concepts", input);
    if (signal.aborted || !root.isConnected) return;
    report = value;
    notice.textContent = [value.notice, value.scanNotice]
      .filter(Boolean)
      .join(" ");
    detail.hidden = true;
    settings.replaceChildren(
      el("summary", "Background drafting: " + (report.drafting ? "on" : "off")),
      el(
        "p",
        "Send graph IDs and statements to your LearnHarness cheap model in batches of up to 12, up to five calls per run on activation or graph events. Charges may apply. Refresh to see results.",
      ),
      el(
        "p",
        "Draft all now processes all eligible missing checklists once, beyond the five-call limit. Refresh for progress.",
      ),
      button("Draft all now", () => load({ action: "draft-all" })),
      el(
        "p",
        "Draft checklists first. Scan saved chats checks past answers. New chat updates check answers after each saved turn. Both send prompts, learner text and checklists to the cheap model, one answer per eight concepts per request. Charges may apply. Refresh to see results.",
      ),
      button(report.scanning ? "Stop chat scan" : "Scan saved chats", () =>
        load({ action: report.scanning ? "stop-scan" : "scan-chats" }),
      ),
      button(
        report.chatUpdates ? "Disable chat updates" : "Update from new chats",
        () => load({ action: "chat-updates", enabled: !report.chatUpdates }),
      ),
      button(report.drafting ? "Disable drafting" : "Enable drafting", () =>
        load({ action: "drafting", enabled: !report.drafting }),
      ),
    );
    if (report.draftingNow)
      settings.append(
        button("Stop draft run", () => load({ action: "stop-drafts" })),
      );
    if (report.drafting)
      settings.append(
        button("Retry drafting", () =>
          load({ action: "drafting", enabled: true }),
        ),
      );
    render();
    const node = report.snapshot.nodes.find((n) => n.id === selected);
    if (node) show(node);
  }
  await load();
  search.oninput = render;
  due.onchange = render;
  controls.append(
    search,
    dueLabel,
    button("Refresh mastery", () => load()),
    button("Export MD", () =>
      download("mastery.md", markdown(report.snapshot.nodes), "text/markdown"),
    ),
    button("Export JSON", () =>
      download(
        "mastery.json",
        JSON.stringify(report.snapshot, null, 2),
        "application/json",
      ),
    ),
  );
}
