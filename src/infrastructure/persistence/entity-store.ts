import type { AssessableEntity } from "../../domain/entities";
import type { GraphEntityStore } from "../../application/graph-sync/reconcile";

export interface AtomicJsonFileSystem {
  readFile(path: string): Promise<string | null>;
  writeFile(path: string, contents: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
}

export interface EntityStore extends GraphEntityStore {
  putEntity(entity: AssessableEntity): Promise<void>;
  close(): Promise<void>;
}

interface SnapshotV1 {
  schemaVersion: 1;
  entities: AssessableEntity[];
}

const SCHEMA_VERSION = 1;
const ENTITY_ID_PATTERN = /^[^\u0000-\u001f]{1,512}$/u;

function validateEntity(value: unknown): value is AssessableEntity {
  if (!value || typeof value !== "object") return false;
  const entity = value as Partial<AssessableEntity>;
  return typeof entity.id === "string" && ENTITY_ID_PATTERN.test(entity.id)
    && ["node", "relationship", "conceptual_group", "topic_schema"].includes(entity.kind ?? "")
    && typeof entity.title === "string" && typeof entity.description === "string"
    && (entity.topicId === undefined || typeof entity.topicId === "string")
    && (entity.aliases === undefined || (Array.isArray(entity.aliases) && entity.aliases.every(alias => typeof alias === "string")))
    && typeof entity.contentHash === "string"
    && Number.isSafeInteger(entity.version) && (entity.version ?? 0) > 0
    && ["host", "tutor_inferred", "model_inferred", "user"].includes(entity.origin ?? "")
    && Number.isFinite(entity.createdAt) && Number.isFinite(entity.updatedAt)
    && (entity.hostId === undefined || typeof entity.hostId === "string")
    && (entity.archivedAt === undefined || Number.isFinite(entity.archivedAt));
}

class UnsupportedSchemaVersionError extends Error {}

function decodeSnapshot(contents: string): Map<string, AssessableEntity> {
  const parsed: unknown = JSON.parse(contents);
  if (!parsed || typeof parsed !== "object") throw new Error("Snapshot root must be an object");
  const candidate = parsed as { schemaVersion?: unknown; entities?: unknown };
  if (candidate.schemaVersion !== SCHEMA_VERSION) {
    throw new UnsupportedSchemaVersionError(`Unsupported entity-store schema version: ${String(candidate.schemaVersion)}`);
  }
  if (!Array.isArray(candidate.entities)) throw new Error("Snapshot entities must be an array");
  const entities = new Map<string, AssessableEntity>();
  for (const item of candidate.entities) {
    if (!validateEntity(item)) throw new Error("Snapshot contains an invalid entity");
    if (entities.has(item.id)) throw new Error(`Snapshot contains duplicate entity identifier: ${item.id}`);
    entities.set(item.id, item);
  }
  return entities;
}

/**
 * Durable entity store using write-temp-then-rename snapshots. The host supplies
 * filesystem operations so domain/application code stays host-independent.
 * A valid .bak snapshot is used when the primary file is corrupt.
 */
export class AtomicJsonEntityStore implements EntityStore {
  private entities = new Map<string, AssessableEntity>();
  private primarySnapshot: string | null = null;
  private readonly backupPath: string;
  private readonly tempPath: string;
  private closed = false;
  private writes = Promise.resolve();

  private constructor(
    private readonly fs: AtomicJsonFileSystem,
    private readonly path: string,
    tempPath: string,
  ) {
    this.backupPath = `${path}.bak`;
    this.tempPath = tempPath;
  }

  static async open(fs: AtomicJsonFileSystem, path: string, tempPath = `${path}.tmp`): Promise<AtomicJsonEntityStore> {
    if (!path.trim()) throw new Error("Entity-store path must not be empty");
    const store = new AtomicJsonEntityStore(fs, path, tempPath);
    const primary = await fs.readFile(path);
    if (primary !== null) {
      try {
        store.entities = decodeSnapshot(primary);
        store.primarySnapshot = primary;
      } catch (primaryError) {
        if (primaryError instanceof UnsupportedSchemaVersionError) throw primaryError;
        const backup = await fs.readFile(store.backupPath);
        if (backup === null) throw new Error(`Primary persistence snapshot is invalid and no backup is available: ${String(primaryError)}`);
        try {
          store.entities = decodeSnapshot(backup);
        } catch (backupError) {
          throw new Error(`Persistence recovery failed; primary: ${String(primaryError)}; backup: ${String(backupError)}`);
        }
      }
    }
    return store;
  }

  async listHostEntities(): Promise<AssessableEntity[]> {
    this.ensureOpen();
    return [...this.entities.values()].filter(entity => entity.hostId !== undefined).map(entity => structuredClone(entity));
  }

  async putEntity(entity: AssessableEntity): Promise<void> {
    await this.putEntities([entity]);
  }

  async putEntities(entities: readonly AssessableEntity[]): Promise<void> {
    this.ensureOpen();
    if (entities.length === 0) return;
    const values = entities.map(entity => {
      if (!validateEntity(entity)) throw new Error("Cannot persist an invalid entity");
      return structuredClone(entity);
    });
    const write = this.writes.then(async () => {
      const next = new Map(this.entities);
      for (const entity of values) next.set(entity.id, entity);
      await this.flush(next);
      this.entities = next;
    });
    this.writes = write.catch(() => {});
    await write;
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.writes;
  }

  private async flush(entities: ReadonlyMap<string, AssessableEntity>): Promise<void> {
    const snapshot: SnapshotV1 = { schemaVersion: SCHEMA_VERSION, entities: [...entities.values()] };
    const serialized = JSON.stringify(snapshot);
    try {
      if (this.primarySnapshot !== null) {
        await this.fs.writeFile(this.tempPath, this.primarySnapshot);
        await this.fs.rename(this.tempPath, this.backupPath);
      }
      await this.fs.writeFile(this.tempPath, serialized);
      await this.fs.rename(this.tempPath, this.path);
      this.primarySnapshot = serialized;
    } catch (error) {
      await this.fs.remove(this.tempPath).catch(() => {});
      throw error;
    }
  }

  private ensureOpen(): void {
    if (this.closed) throw new Error("Entity store is closed");
  }
}
