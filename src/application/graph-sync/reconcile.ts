import { stableEntityId, type AssessableEntity } from "../../domain/entities";
import { fingerprint } from "../../domain/evidence";
import type { HostGraphEntity } from "../../host/adapter";

export interface GraphEntityStore {
  listHostEntities(): Promise<AssessableEntity[]>;
  putEntities(entities: readonly AssessableEntity[]): Promise<void>;
}

export interface GraphSyncResult {
  inserted: string[];
  updated: string[];
  archived: string[];
  unchanged: number;
}

function contentHash(entity: Pick<HostGraphEntity, "title" | "description" | "topicId">): string {
  return fingerprint(JSON.stringify([entity.title, entity.description, entity.topicId]));
}

function validateHostEntity(entity: HostGraphEntity): void {
  if (!entity || typeof entity.id !== "string" || !entity.id.trim()
    || typeof entity.title !== "string" || !entity.title.trim()) {
    throw new Error("Host graph entity requires a non-empty id and title");
  }
  if (typeof entity.description !== "string") throw new Error("Host graph entity requires a string description");
  if (entity.topicId !== undefined && (typeof entity.topicId !== "string" || !entity.topicId.trim())) {
    throw new Error("Host graph entity topicId must be a non-empty string if supplied");
  }
  if (entity.aliases !== undefined && (!Array.isArray(entity.aliases) || ![...entity.aliases].every(alias => typeof alias === "string"))) {
    throw new Error("Host graph entity aliases must be an array of strings if supplied");
  }
  for (const field of ["createdAt", "updatedAt"] as const) {
    const timestamp = entity[field];
    if (timestamp !== undefined && (!Number.isFinite(timestamp) || timestamp < 0)) {
      throw new Error(`Host graph entity has an invalid ${field} timestamp`);
    }
  }
}

/** Reconcile one complete host enumeration. Missing entities are archived, never deleted. */
export async function reconcileGraph(
  discovered: AsyncIterable<HostGraphEntity>,
  store: GraphEntityStore,
  now: number,
  signal?: AbortSignal,
): Promise<GraphSyncResult> {
  signal?.throwIfAborted();
  if (!Number.isFinite(now) || now < 0) throw new Error("Invalid reconciliation timestamp");
  const existing = (await store.listHostEntities()).filter(isHostNode);
  signal?.throwIfAborted();
  const byHostId = new Map(existing.map(entity => [entity.hostId, entity]));
  const seen = new Set<string>();
  const changes: AssessableEntity[] = [];
  const result: GraphSyncResult = { inserted: [], updated: [], archived: [], unchanged: 0 };

  for await (const host of discovered) {
    signal?.throwIfAborted();
    validateHostEntity(host);
    if (seen.has(host.id)) throw new Error(`Host graph contains duplicate identifier: ${host.id}`);
    seen.add(host.id);
    const prior = byHostId.get(host.id);
    const hash = contentHash(host);
    const content = {
      title: host.title, description: host.description, contentHash: hash,
      ...(host.topicId === undefined ? {} : { topicId: host.topicId }),
      ...(host.aliases === undefined ? {} : { aliases: [...host.aliases] }),
    };
    if (!prior) {
      const entity: AssessableEntity = {
        id: stableEntityId("node", host.id), kind: "node", hostId: host.id,
        ...content, version: 1, origin: "host", createdAt: host.createdAt ?? now,
        updatedAt: host.updatedAt ?? host.createdAt ?? now,
      };
      changes.push(entity);
      result.inserted.push(entity.id);
      continue;
    }

    const contentChanged = prior.contentHash !== hash || prior.title !== host.title
      || prior.description !== host.description || prior.topicId !== host.topicId;
    const aliasesChanged = JSON.stringify(prior.aliases) !== JSON.stringify(host.aliases);
    if (!contentChanged && !aliasesChanged && prior.archivedAt === undefined) {
      result.unchanged++;
      continue;
    }

    const { archivedAt: _archivedAt, aliases: _aliases, topicId: _topicId, ...activePrior } = prior;
    const entity: AssessableEntity = {
      ...activePrior, ...content, version: prior.version + Number(contentChanged),
      updatedAt: contentChanged || aliasesChanged ? host.updatedAt ?? now : prior.updatedAt,
    };
    changes.push(entity);
    result.updated.push(entity.id);
  }

  for (const prior of existing) {
    if (!seen.has(prior.hostId) && prior.archivedAt === undefined) {
      changes.push({ ...prior, archivedAt: now });
      result.archived.push(prior.id);
    }
  }
  signal?.throwIfAborted();
  if (changes.length > 0) await store.putEntities(changes);
  return result;
}

function isHostNode(entity: AssessableEntity): entity is AssessableEntity & { hostId: string } {
  return entity.kind === "node" && entity.origin === "host" && entity.hostId !== undefined;
}

export async function listActiveGraphNodes(store: GraphEntityStore): Promise<(AssessableEntity & { hostId: string })[]> {
  return (await store.listHostEntities()).filter(isHostNode).filter(entity => entity.archivedAt === undefined);
}
