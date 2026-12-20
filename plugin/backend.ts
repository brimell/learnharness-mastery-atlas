import { registerConcepts } from "./concepts";
import type { PluginBackendContext } from "index";
import {
  listActiveGraphNodes,
  reconcileGraph,
} from "../src/application/graph-sync/reconcile";
import { history } from "./history";
import { openEntityStore } from "./entity-persistence";
import { listPropositions } from "./graph-adapter";

export interface DiscoveryBatch {
  state: "idle" | "running" | "stopping" | "stopped" | "finished" | "failed";
  attempts: number;
}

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
  registerConcepts(ctx, serialize);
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
  async function execute(input: unknown) {
    ctx.signal.throwIfAborted();
    const store = await getStore();
    workflow ??= history(ctx, store);
    return workflow(input);
  }
  const batch: DiscoveryBatch = { state: "idle", attempts: 0 };
  let worker: Promise<void> | undefined;
  async function runBatch() {
    try {
      while (batch.state === "running" && batch.attempts < 5) {
        // Serialize one claim at a time so interactive work can run between scans.
        const job = await serialize(async () =>
          batch.state === "running" ? execute({ action: "run" }) : null,
        );
        if (!job) break;
        batch.attempts++;
      }
      batch.state = batch.state === "stopping" ? "stopped" : "finished";
    } catch {
      batch.state = ctx.signal.aborted ? "stopped" : "failed";
    } finally {
      worker = undefined;
    }
  }
  const cancellations = new Set<Promise<unknown>>();
  ctx.cleanup(
    ctx.handle("history", async (input) => {
      ctx.signal.throwIfAborted();
      const action = (input as { action?: unknown } | null)?.action;
      if (action === "batch-status") return { ...batch };
      if (action === "start-batch") {
        if (!worker) {
          batch.state = "running";
          batch.attempts = 0;
          worker = runBatch();
        }
        return { ...batch };
      }
      if (action === "stop-batch") {
        if (worker) batch.state = "stopping";
        return { ...batch };
      }
      if (action === "run" && worker) throw Error("Discovery batch active");
      // Cancellation must not wait behind a blocked session read.
      if (action !== "cancel") return serialize(() => execute(input));
      const task = execute(input);
      cancellations.add(task);
      return task.finally(() => cancellations.delete(task));
    }),
  );
  ctx.cleanup(async () => {
    if (worker) batch.state = "stopping";
    await worker;
    await tail;
    await Promise.allSettled(cancellations);
    await (await opening)?.close();
  });
  // A failed startup read is retried on view load or manual refresh.
  if (!ctx.signal.aborted) void syncIdeas().catch(() => {});
}
