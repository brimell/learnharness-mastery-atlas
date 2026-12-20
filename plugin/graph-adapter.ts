import type { PluginBackendContext } from "index";
import type { HostGraphEntity } from "../src/host/adapter";

type GraphContext = Pick<PluginBackendContext, "learning" | "signal">;

export async function* listPropositions(ctx: GraphContext): AsyncIterable<HostGraphEntity> {
  ctx.signal.throwIfAborted();
  const { propositions } = ctx.learning.graph();
  if (!Array.isArray(propositions)) throw new Error("Missing graph proposition list");
  for (const proposition of propositions) {
    ctx.signal.throwIfAborted();
    if (!proposition || typeof proposition.createdAt !== "string" || !Array.isArray(proposition.aliases)) {
      throw new Error("Invalid graph proposition metadata");
    }
    yield {
      id: proposition.id,
      title: proposition.name,
      description: proposition.statement,
      aliases: [...proposition.aliases],
      createdAt: Date.parse(proposition.createdAt),
    };
  }
}
