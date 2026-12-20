import type { AssessableEntity } from "../../domain/entities";
import type { GraphEntityStore } from "../../application/graph-sync/reconcile";
import type { BackgroundJob, HistoricalDiscoveryResult, JobClaim, JobFailure, JobLease, JobProgress, JobRequest, JobStore, JobType } from "../../application/jobs";
import { isCount, isDiscoveryResult, isJobFailure, isJobProgress, isJobRecord, isJobRequest } from "./job-record";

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

interface StoreState {
  entities: ReadonlyMap<string, AssessableEntity>;
  jobs: ReadonlyMap<string, BackgroundJob>;
}

interface Change<T> {
  next?: StoreState;
  result: T;
}

const SCHEMA_VERSION = 3;

function isDiscoveryTarget(payload: JobRequest["payload"]): boolean {
  return typeof payload.sessionId === "string" && payload.sessionId.length > 0 && isCount(payload.updatedAt);
}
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

function decodeSnapshot(contents: string): StoreState {
  const parsed: unknown = JSON.parse(contents);
  if (!parsed || typeof parsed !== "object") throw new Error("Snapshot root must be an object");
  let candidate = parsed as { schemaVersion?: unknown; entities?: unknown; jobs?: unknown };
  // Apply forward migrations in order before validating the current schema.
  if (candidate.schemaVersion === 1) candidate = { ...candidate, schemaVersion: 2, jobs: [] };
  if (candidate.schemaVersion === 2) candidate = { ...candidate, schemaVersion: 3 };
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
  if (!Array.isArray(candidate.jobs)) throw new Error("Snapshot jobs must be an array");
  const jobs = new Map<string, BackgroundJob>();
  const keys = new Set<string>();
  for (const item of candidate.jobs) {
    if (!isJobRecord(item)) throw new Error("Snapshot contains an invalid job");
    if (jobs.has(item.id) || keys.has(item.idempotencyKey)) throw new Error("Snapshot contains a duplicate job");
    jobs.set(item.id, item);
    keys.add(item.idempotencyKey);
  }
  return { entities, jobs };
}

function releaseLease(job: BackgroundJob, status: BackgroundJob["status"], now: number): BackgroundJob {
  const next = { ...job, status, updatedAt: Math.max(job.updatedAt, now) };
  delete next.leaseExpiresAt;
  return next;
}

const priorityWindowMs = 60_000;

function compareJobs(a: BackgroundJob, b: BackgroundJob, now: number): number {
  // Backdated requests and time spent waiting for a retry are not time spent ready.
  const readyA = Math.max(a.availableAt, a.updatedAt);
  const readyB = Math.max(b.availableAt, b.updatedAt);
  if (Math.min(readyA, readyB) <= now - priorityWindowMs && readyA !== readyB) return readyA - readyB;
  return b.priority - a.priority || a.availableAt - b.availableAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function assertLeaseDuration(leaseMs: number): void {
  if (!isCount(leaseMs) || leaseMs === 0) throw new Error("Invalid job lease duration");
}

function leaseExpiry(now: number, leaseMs: number): number {
  const expires = now + leaseMs;
  if (!isCount(expires)) throw new Error("Invalid job lease expiry");
  return expires;
}

/**
 * Single-owner store using write-temp-then-rename snapshots. A valid .bak
 * snapshot is used when the primary file is corrupt. Use one open instance per path.
 */
export class AtomicJsonEntityStore implements EntityStore, JobStore {
  private state: StoreState = { entities: new Map(), jobs: new Map() };
  private primarySnapshot: string | null = null;
  private readonly backupPath: string;
  private readonly tempPath: string;
  private closed = false;
  private writes = Promise.resolve();

  private constructor(
    private readonly fs: AtomicJsonFileSystem,
    private readonly path: string,
    tempPath: string,
    private readonly clock: () => number,
  ) {
    this.backupPath = `${path}.bak`;
    this.tempPath = tempPath;
  }

  static async open(
    fs: AtomicJsonFileSystem,
    path: string,
    tempPath = `${path}.tmp`,
    clock = Date.now,
  ): Promise<AtomicJsonEntityStore> {
    if (!path.trim()) throw new Error("Entity-store path must not be empty");
    const store = new AtomicJsonEntityStore(fs, path, tempPath, clock);
    const primary = await fs.readFile(path);
    if (primary !== null) {
      try {
        store.state = decodeSnapshot(primary);
        store.primarySnapshot = primary;
      } catch (primaryError) {
        if (primaryError instanceof UnsupportedSchemaVersionError) throw primaryError;
        const backup = await fs.readFile(store.backupPath);
        if (backup === null) throw new Error(`Primary persistence snapshot is invalid and no backup is available: ${String(primaryError)}`);
        try {
          store.state = decodeSnapshot(backup);
        } catch (backupError) {
          throw new Error(`Persistence recovery failed; primary: ${String(primaryError)}; backup: ${String(backupError)}`);
        }
      }
    }
    return store;
  }

  async getEntity(id: string): Promise<AssessableEntity | null> {
    this.ensureOpen();
    const entity = this.state.entities.get(id);
    return entity ? structuredClone(entity) : null;
  }

  async listHostEntities(): Promise<AssessableEntity[]> {
    this.ensureOpen();
    return [...this.state.entities.values()].filter(entity => entity.hostId !== undefined).map(entity => structuredClone(entity));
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
    await this.transact(state => {
      const entities = new Map(state.entities);
      for (const entity of values) entities.set(entity.id, entity);
      return { next: { ...state, entities }, result: undefined };
    });
  }

  async enqueueJob(request: JobRequest): Promise<BackgroundJob> {
    if (!isJobRequest(request)) throw new Error("Cannot persist an invalid job request");
    const { id, type, idempotencyKey, payload, priority, maxAttempts, availableAt } = request;
    const input = { id, type, idempotencyKey, payload: { ...payload }, priority, maxAttempts, availableAt };
    return this.transact(state => {
      const existing = [...state.jobs.values()].find(job => job.idempotencyKey === idempotencyKey);
      if (existing) return { result: structuredClone(existing) };
      if (state.jobs.has(id)) throw new Error("Duplicate job identifier");
      const now = this.now();
      const job: BackgroundJob = { ...input, status: "pending", attemptCount: 0, createdAt: now, updatedAt: now };
      return { next: this.withJob(state, job), result: structuredClone(job) };
    });
  }

  listDiscoveryJobs(): BackgroundJob[] {
    this.ensureOpen();
    return [...this.state.jobs.values()].filter(job => job.type === "historical_discovery").map(job => structuredClone(job));
  }

  async getJob(id: string): Promise<BackgroundJob | null> {
    this.ensureOpen();
    const job = this.state.jobs.get(id);
    return job ? structuredClone(job) : null;
  }

  async claimJob(leaseMs: number, type?: JobType): Promise<JobClaim | null> {
    assertLeaseDuration(leaseMs);
    return this.transact<JobClaim | null>(state => {
      const now = this.now();
      let jobs: Map<string, BackgroundJob> | undefined;
      let due: BackgroundJob | undefined;
      for (const previous of state.jobs.values()) {
        if (type !== undefined && previous.type !== type) continue;
        let job = previous;
        if (job.status === "running" && job.leaseExpiresAt! <= now) {
          const exhausted = job.attemptCount >= job.maxAttempts;
          job = { ...releaseLease(job, exhausted ? "failed" : "pending", now), availableAt: now, lastError: "interrupted" };
          (jobs ??= new Map(state.jobs)).set(job.id, job);
        }
        if ((job.status === "pending" || job.status === "retry_wait") && job.availableAt <= now
          && (!due || compareJobs(job, due, now) < 0)) due = job;
      }
      if (!due) return jobs ? { next: { ...state, jobs }, result: null } : { result: null };
      const job: BackgroundJob = {
        ...due, status: "running", attemptCount: due.attemptCount + 1,
        leaseExpiresAt: leaseExpiry(now, leaseMs), updatedAt: Math.max(due.updatedAt, now),
      };
      (jobs ??= new Map(state.jobs)).set(job.id, job);
      return { next: { ...state, jobs }, result: { job: structuredClone(job), lease: { id: job.id, attemptCount: job.attemptCount } } };
    });
  }

  async checkpointJob(lease: JobLease, progress: JobProgress, leaseMs: number): Promise<boolean> {
    assertLeaseDuration(leaseMs);
    if (!isJobProgress(progress)) throw new Error("Invalid job checkpoint");
    const { processed, cursor } = progress;
    return this.updateLeasedJob(lease, (job, now) => {
      if (processed < (job.progress?.processed ?? 0)) throw new Error("Job progress cannot move backwards");
      return {
        ...job, progress: cursor === undefined ? { processed } : { processed, cursor },
        leaseExpiresAt: Math.max(job.leaseExpiresAt!, leaseExpiry(now, leaseMs)), updatedAt: Math.max(job.updatedAt, now),
      };
    });
  }

  async completeJob(lease: JobLease): Promise<boolean> {
    return this.updateLeasedJob(lease, (job, now) => {
      if (job.type === "historical_discovery") throw new Error("Historical discovery requires a result");
      return releaseLease(job, "completed", now);
    });
  }

  async completeHistoricalDiscovery(lease: JobLease, result: HistoricalDiscoveryResult): Promise<boolean> {
    return this.completeHistoricalDiscoveryBatch(lease, [result]);
  }

  async completeHistoricalDiscoveryBatch(lease: JobLease, results: readonly HistoricalDiscoveryResult[]): Promise<boolean> {
    const snapshot = structuredClone(results);
    if (!snapshot.length || !snapshot.every(isDiscoveryResult)) throw new Error("Invalid historical discovery result");
    return this.updateLeasedJob(lease, job => {
      if (job.type !== "historical_discovery") throw new Error("Invalid historical discovery lease");
      if (!isDiscoveryTarget(job.payload) || snapshot.length !== 1) throw new Error("Expected one session checkpoint per discovery job");
      const result = snapshot[0];
      if (result === undefined) throw new Error("Missing discovery result");
      return { ...releaseLease(job, "completed", this.now()), progress: { processed: 1 }, discoveryResult: result };
    });
  }

  async failJob(lease: JobLease, error: JobFailure, retryAt?: number): Promise<boolean> {
    if (!isJobFailure(error) || (retryAt !== undefined && !isCount(retryAt))) throw new Error("Invalid job failure");
    if (retryAt !== undefined && (error === "permission" || error === "unsupported" || error === "invalid_input")) {
      throw new Error("Permanent job failures cannot be retried");
    }
    return this.updateLeasedJob(lease, (job, now) => {
      if (retryAt !== undefined && job.attemptCount < job.maxAttempts) {
        return { ...releaseLease(job, "retry_wait", now), availableAt: retryAt, lastError: error };
      }
      return { ...releaseLease(job, "failed", now), lastError: error };
    });
  }

  async cancelJob(id: string): Promise<boolean> {
    return this.transact(state => {
      const job = state.jobs.get(id);
      if (!job || job.status === "completed" || job.status === "failed" || job.status === "cancelled") return { result: false };
      return { next: this.withJob(state, releaseLease(job, "cancelled", this.now())), result: true };
    });
  }

  private updateLeasedJob(lease: JobLease, update: (job: BackgroundJob, now: number) => BackgroundJob): Promise<boolean> {
    const { id, attemptCount } = lease;
    return this.transact(state => {
      const job = state.jobs.get(id);
      const now = this.now();
      if (!job || job.status !== "running" || job.attemptCount !== attemptCount || job.leaseExpiresAt! <= now) {
        return { result: false };
      }
      return { next: this.withJob(state, update(job, now)), result: true };
    });
  }

  private withJob(state: StoreState, job: BackgroundJob): StoreState {
    const jobs = new Map(state.jobs);
    jobs.set(job.id, job);
    return { ...state, jobs };
  }

  private now(): number {
    const now = this.clock();
    if (!isCount(now)) throw new Error("Invalid job clock timestamp");
    return now;
  }

  private transact<T>(apply: (state: StoreState) => Change<T>): Promise<T> {
    this.ensureOpen();
    const write = this.writes.then(async () => {
      const { next, result } = apply(this.state);
      if (next) {
        await this.flush(next);
        this.state = next;
      }
      return result;
    });
    this.writes = write.then(() => {}, () => {});
    return write;
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.writes;
  }

  private async flush(state: StoreState): Promise<void> {
    const snapshot = { schemaVersion: SCHEMA_VERSION, entities: [...state.entities.values()], jobs: [...state.jobs.values()] };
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
