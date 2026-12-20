import type { PluginFrontendContext } from "index";
import type { GraphIdea } from "./backend";

import { element, workspace } from "./workspace";

function mount(root: HTMLElement, signal: AbortSignal, ctx: PluginFrontendContext): () => void {
  const panel = element("div");
  panel.className = "mastery-atlas";
  const browse = element("section");
  const refreshSlot = element("div");
  browse.append(refreshSlot);
  root.append(panel);

  let ideas: GraphIdea[] = [];
  const render = workspace(ctx, signal, panel, browse, () => ideas);
  let loading = false;
  let disposed = false;
  async function refresh(): Promise<void> {
    if (loading || signal.aborted || disposed) return;
    loading = true;
    let error = false;
    render("Syncing graph concepts…");
    try {
      const result = await ctx.call<GraphIdea[]>("list-ideas", null);
      if (signal.aborted || disposed) return;
      ideas = result.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    } catch {
      error = true;
    } finally {
      loading = false;
      if (!signal.aborted && !disposed) {
        render(error ? (ideas.length ? "Could not refresh. Showing the last loaded graph." : "Could not sync graph concepts. Try Refresh concepts.") : "");
      }
    }
  }
  const refreshButton = ctx.ui.mountButton(refreshSlot, { label: "Refresh concepts", onClick: refresh }, { signal });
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
