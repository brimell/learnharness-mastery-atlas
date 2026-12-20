import type { PluginBackendContext } from "index";
import {
  listActiveGraphNodes,
  reconcileGraph,
} from "../src/application/graph-sync/reconcile";
import { history } from "./history";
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
  let opening: ReturnType<typeof openEntityStore> | undefined;
  function getStore() {
    return (opening ??= openEntityStore(ctx.dataDirectory, ctx.signal).catch(
      (error) => {
        opening = undefined;
        throw error;
      },
    ));
  }
  let workflow: ReturnType<typeof history> | undefined;
  let tail = Promise.resolve();
  function serialize<T>(work: () => Promise<T>) {
    const result = tail.then(work);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  async function refresh(): Promise<GraphIdea[]> {
    const store = await getStore();
    await reconcileGraph(listPropositions(ctx), store, Date.now(), ctx.signal);
    const nodes = await listActiveGraphNodes(store);
    ctx.signal.throwIfAborted();
    return nodes.map((node) => ({
      id: node.hostId,
      name: node.title,
      statement: node.description,
      aliases: node.aliases ?? [],
    }));
  }
  function syncIdeas(): Promise<GraphIdea[]> {
    ctx.signal.throwIfAborted();
    pending ??= serialize(refresh).finally(() => {
      pending = undefined;
    });
    return pending;
  }
  ctx.cleanup(
    ctx.handle("list-ideas", (input) => {
      if (input !== null) throw new Error("list-ideas takes no parameters");
      return syncIdeas();
    }),
  );
  const cancellations = new Set<Promise<unknown>>();
  ctx.cleanup(
    ctx.handle("history", (input) => {
      const run = async () => {
        ctx.signal.throwIfAborted();
        workflow ??= history(ctx, await getStore());
        return workflow(input);
      };
      // Cancellation must not wait behind a blocked session read.
      if ((input as { action?: unknown } | null)?.action !== "cancel")
        return serialize(run);
      const task = run();
      cancellations.add(task);
      return task.finally(() => cancellations.delete(task));
    }),
  );
  ctx.cleanup(async () => {
    await tail;
    await Promise.allSettled(cancellations);
    await (await opening)?.close();
  });
  // A failed startup read is retried on view load or manual refresh.
  if (!ctx.signal.aborted) void syncIdeas().catch(() => {});
}
