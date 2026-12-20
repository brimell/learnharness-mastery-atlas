import type { PluginFrontendContext } from "index";
import type { GraphIdea } from "./backend";

import { element, workspace } from "./workspace";

const pageSize = 30;

function mount(root: HTMLElement, signal: AbortSignal, ctx: PluginFrontendContext): () => void {
  const panel = element("div");
  panel.className = "mastery-atlas";
  const browse = element("section");
  const label = element("label", "Search concepts");
  const search = element("input");
  search.type = "search";
  label.append(search);
  const status = element("p");
  status.setAttribute("role", "status");
  const list = element("ul");
  const detail = element("div");
  const pager = element("div");
  const previous = element("button", "Previous");
  const next = element("button", "Next");
  previous.type = next.type = "button";
  pager.append(previous, next);
  const refreshSlot = element("div");
  browse.append(label, refreshSlot, status, list, pager, detail);
  root.append(panel);

  let ideas: GraphIdea[] = [];
  let selected: string | undefined;
  const backfill = workspace(ctx, signal, panel, browse, () => ideas);
  let page = 0;
  let loading = false;
  let error = false;
  let disposed = false;
  function renderDetail(): void {
    const idea = ideas.find(item => item.id === selected);
    detail.replaceChildren();
    if (idea) detail.append(element("h3", idea.name), element("p", idea.statement));
    detail.append(backfill(idea));
  }
  function renderList(): void {
    const query = search.value.trim().toLowerCase();
    const matches = ideas.filter(idea => [idea.name, idea.statement, ...idea.aliases].some(text => text.toLowerCase().includes(query)));
    page = Math.min(page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
    const start = page * pageSize;
    list.replaceChildren(...matches.slice(start, start + pageSize).map(idea => {
      const row = element("li");
      const button = element("button", idea.name);
      button.type = "button";
      button.setAttribute("aria-pressed", String(idea.id === selected));
      button.addEventListener("click", () => {
        selected = idea.id;
        list.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-pressed", "true");
        renderDetail();
        detail.scrollIntoView({ block: "nearest" });
      });
      row.append(button);
      return row;
    }));
    previous.disabled = page === 0;
    next.disabled = start + pageSize >= matches.length;
    pager.hidden = matches.length <= pageSize;
    const count = matches.length === 0
      ? (ideas.length === 0 ? "No concepts in the graph." : "No concepts match your search.")
      : `${start + 1}–${Math.min(start + pageSize, matches.length)} of ${matches.length} concepts`;
    status.textContent = loading ? "Syncing graph concepts…" : error
      ? (ideas.length ? `Could not refresh. Showing the last loaded graph. ${count}` : "Could not sync graph concepts. Try Refresh concepts.")
      : count;
  }
  async function refresh(): Promise<void> {
    if (loading || signal.aborted || disposed) return;
    loading = true;
    error = false;
    renderList();
    try {
      const result = await ctx.call<GraphIdea[]>("list-ideas", null);
      if (signal.aborted || disposed) return;
      ideas = result.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      if (!ideas.some(idea => idea.id === selected)) selected = undefined;
    } catch {
      error = true;
    } finally {
      loading = false;
      if (!signal.aborted && !disposed) {
        renderList();
        renderDetail();
      }
    }
  }
  const refreshButton = ctx.ui.mountButton(refreshSlot, { label: "Refresh concepts", onClick: refresh }, { signal });
  search.addEventListener("input", () => { page = 0; selected = undefined; renderList(); renderDetail(); });
  previous.addEventListener("click", () => { page--; selected = undefined; renderList(); renderDetail(); if (previous.disabled) next.focus(); });
  next.addEventListener("click", () => { page++; selected = undefined; renderList(); renderDetail(); if (next.disabled) previous.focus(); });
  renderDetail();
  void refresh();
  return () => {
    disposed = true;
    refreshButton.dispose();
    panel.remove();
  };
}

const atlasIcon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m7 7 5 5m5-5-5 5m-5 5 5-5m5 5-5-5"/><circle cx="7" cy="7" r="3"/><circle cx="17" cy="7" r="3"/><circle cx="7" cy="17" r="3"/><circle cx="17" cy="17" r="3"/><circle cx="12" cy="12" r="2"/></svg>';

export function activate(ctx: PluginFrontendContext): void {
  ctx.cleanup(ctx.registerSettings((root, signal) => {
    const toggle = element("input");
    toggle.type = "checkbox";
    toggle.disabled = true;
    const label = element("label", " Use human review for mastery backfill");
    label.prepend(toggle);
    const help = element("p", "Off by default. Automatic review sends the selected concept, task and learner response to your LearnHarness cheap model and may incur charges. Turn on for local manual review instead. Changes apply to new backfill selections.");
    const status = element("p");
    status.setAttribute("role", "status");
    root.append(label, help, status);
    async function update(save: boolean) {
      toggle.disabled = true;
      try {
        const value = await ctx.call<boolean>("history", save
          ? { action: "set-review-mode", humanReview: toggle.checked }
          : { action: "review-mode" });
        if (signal.aborted) return;
        toggle.checked = value;
        toggle.disabled = false;
        status.textContent = save ? "Saved" : "";
      } catch {
        if (signal.aborted) return;
        if (save) toggle.checked = !toggle.checked;
        toggle.disabled = !save;
        status.textContent = "Could not update review settings. Reopen settings and try again.";
      }
    }
    toggle.onchange = () => void update(true);
    void update(false);
    return () => { label.remove(); help.remove(); status.remove(); };
  }));
  ctx.cleanup(ctx.registerView({ id: "atlas", name: "Mastery Atlas", mount: (root, signal) => mount(root, signal, ctx) }));
  ctx.cleanup(ctx.registerAction({ id: "open-atlas", name: "Mastery Atlas", icon: atlasIcon, run: () => ctx.app.openView("atlas") }));
  ctx.cleanup(ctx.placeAction({ id: "atlas-sidebar", actionId: "open-atlas", location: "sidebar" }));
}
