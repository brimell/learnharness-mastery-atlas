import type { PluginBackendContext } from "index";
import { listActiveGraphNodes, reconcileGraph } from "../src/application/graph-sync/reconcile";
import { openEntityStore } from "./entity-persistence";
import { listPropositions } from "./graph-adapter";

export interface GraphIdea {
  id: string;
  name: string;
  statement: string;
  aliases: string[];
}

export function activate(ctx: PluginBackendContext): void {
  let pending: Promise<GraphIdea[]> | undefined;
  async function refresh(): Promise<GraphIdea[]> {
    const store = await openEntityStore(ctx.dataDirectory, ctx.signal);
    try {
      await reconcileGraph(listPropositions(ctx), store, Date.now(), ctx.signal);
      const nodes = await listActiveGraphNodes(store);
      ctx.signal.throwIfAborted();
      return nodes.map(node => ({ id: node.hostId, name: node.title, statement: node.description, aliases: node.aliases ?? [] }));
    } finally {
      await store.close();
    }
  }
  function syncIdeas(): Promise<GraphIdea[]> {
    ctx.signal.throwIfAborted();
    pending ??= refresh().finally(() => { pending = undefined; });
    return pending;
  }
  ctx.cleanup(ctx.handle("list-ideas", input => {
    if (input !== null) throw new Error("list-ideas takes no parameters");
    return syncIdeas();
  }));
  ctx.cleanup(async () => { await pending?.catch(() => {}); });
  // A failed startup read is retried on view load or manual refresh.
  if (!ctx.signal.aborted) void syncIdeas().catch(() => {});
}
