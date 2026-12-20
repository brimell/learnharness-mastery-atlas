import type { AssessableEntity, Rubric } from "../../domain/entities";
import { UnsupportedHostOperationError, type SessionReader, type SessionSummary } from "../../host/adapter";
import { classifyAssessmentSource } from "../assessment/source-eligibility";
import { resolveReviewedTaskScope } from "../assessment/task-scope";
import type { BackgroundJob, HistoricalDiscoveryResult, JobRequest, JobStore } from "../jobs";

const jobType = "historical_discovery";
const leaseMs = 60_000;
const maxMessages = 2_000;
const identifier = /^[^\u0000-\u001f]{1,512}$/u;

export interface HistoricalDiscoveryRequest {
  conceptId: string;
  /** Change when the authoritative set of approvals or active rubrics changes. */
  reviewRevision: string;
  cursor?: string;
  limit?: number;
  /** Inclusive bounds on session modification time, not on learner response time. */
  fromTimestamp?: number;
  toTimestamp?: number;
}

export interface HistoricalDiscoveryPreview {
  conceptId: string;
  conceptVersion: number;
  sessions: readonly { sessionId: string; updatedAt: number; result: HistoricalDiscoveryResult }[];
  nextCursor?: string;
}

export interface HistoricalReviewReader {
  /** Trusted review integration only. Never use model-proposed targets as approvals. */
  read(sessionId: string, reviewRevision: string, signal?: AbortSignal): Promise<{
    approvalsByMessageId: ReadonlyMap<string, unknown>;
    activeRubrics: readonly Rubric[];
  }>;
}

interface DiscoveryTarget {
  conceptId: string;
  conceptVersion: number;
  reviewRevision: string;
  sessionId: string;
  updatedAt: number;
}

function isId(value: unknown): value is string {
  return typeof value === "string" && identifier.test(value) && !!value.trim();
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isVersion(value: unknown): value is number {
  return isCount(value) && value > 0;
}

function isTarget(payload: JobRequest["payload"]): payload is JobRequest["payload"] & DiscoveryTarget {
  return isId(payload.conceptId) && isVersion(payload.conceptVersion) && isId(payload.reviewRevision) &&
    isId(payload.sessionId) && isCount(payload.updatedAt);
}

async function jobKey(target: DiscoveryTarget): Promise<string> {
  const { conceptId, conceptVersion, reviewRevision, sessionId, updatedAt } = target;
  const input = new TextEncoder().encode(JSON.stringify([conceptId, conceptVersion, reviewRevision, sessionId, updatedAt]));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `historical-discovery:v1:${hex}`;
}

function activeConcept(entity: AssessableEntity | null, id: string): entity is AssessableEntity {
  return entity !== null && entity.id === id && entity.kind === "node" && entity.archivedAt === undefined && isVersion(entity.version);
}

/** Experimental caller-driven discovery. This service does not write evidence or invoke a model. */
export class HistoricalDiscovery {
  private readonly planned = new WeakMap<HistoricalDiscoveryPreview, { conceptId: string; conceptVersion: number; targets: DiscoveryTarget[] }>();

  constructor(
    private readonly sessions: Pick<SessionReader, "listSessions" | "getSession">,
    private readonly entities: { getEntity(id: string): Promise<AssessableEntity | null> },
    private readonly reviews: HistoricalReviewReader,
    private readonly jobs: JobStore,
    private readonly now = Date.now,
  ) {}

  async preview(request: HistoricalDiscoveryRequest, signal?: AbortSignal): Promise<HistoricalDiscoveryPreview> {
    const { conceptId, reviewRevision, cursor, limit = 5, fromTimestamp, toTimestamp } = request;
    if (!isId(conceptId) || !isId(reviewRevision) || !isCount(limit) || limit < 1 || limit > 20 ||
      (cursor !== undefined && !isId(cursor)) || (fromTimestamp !== undefined && !isCount(fromTimestamp)) ||
      (toTimestamp !== undefined && !isCount(toTimestamp)) ||
      (fromTimestamp !== undefined && toTimestamp !== undefined && fromTimestamp > toTimestamp)) {
      throw new Error("Invalid historical discovery request");
    }
    signal?.throwIfAborted();
    const concept = await this.entities.getEntity(conceptId);
    signal?.throwIfAborted();
    if (!activeConcept(concept, conceptId)) throw new Error("Select an active concept");
    const conceptVersion = concept.version;
    const page: SessionSummary[] = [];
    let last = cursor;
    let hasMore = false;
    const query = {
      limit: limit + 1,
      ...(cursor === undefined ? {} : { cursor }),
      ...(fromTimestamp === undefined ? {} : { fromTimestamp }),
      ...(toTimestamp === undefined ? {} : { toTimestamp }),
    };
    for await (const { id, updatedAt } of this.sessions.listSessions(query)) {
      signal?.throwIfAborted();
      if (!isId(id) || !isCount(updatedAt) || (last !== undefined && id <= last) ||
        (fromTimestamp !== undefined && updatedAt < fromTimestamp) || (toTimestamp !== undefined && updatedAt > toTimestamp)) {
        throw new Error("Invalid historical session page");
      }
      if (page.length === limit) { hasMore = true; break; }
      page.push({ id, updatedAt });
      last = id;
    }
    signal?.throwIfAborted();
    const targets: DiscoveryTarget[] = [];
    const sessions: HistoricalDiscoveryPreview["sessions"][number][] = [];
    for (const { id: sessionId, updatedAt } of page) {
      const target = { conceptId, conceptVersion, reviewRevision, sessionId, updatedAt };
      const result = await this.scan(target, signal);
      sessions.push({ sessionId, updatedAt, result });
      if (result.outcome === "scanned") targets.push(target);
    }
    const preview = { conceptId, conceptVersion, sessions, ...(hasMore && last !== undefined ? { nextCursor: last } : {}) };
    signal?.throwIfAborted();
    this.planned.set(preview, { conceptId, conceptVersion, targets });
    return preview;
  }

  /** Retry with the same preview after a partial enqueue; existing jobs are returned unchanged. */
  async enqueue(preview: HistoricalDiscoveryPreview, signal?: AbortSignal): Promise<BackgroundJob[]> {
    const plan = this.planned.get(preview);
    if (!plan) throw new Error("Preview historical discovery before enqueueing");
    const jobs: BackgroundJob[] = [];
    signal?.throwIfAborted();
    if (!await this.conceptMatches(plan)) throw new Error("Selected concept changed; preview again");
    signal?.throwIfAborted();
    for (const target of plan.targets) {
      const id = await jobKey(target);
      signal?.throwIfAborted();
      jobs.push(await this.jobs.enqueueJob({
        id, idempotencyKey: id, type: jobType, payload: { ...target }, priority: 0, maxAttempts: 3, availableAt: this.now(),
      }));
    }
    return jobs;
  }

  /** Job cancellation is durable and prevents a late worker from publishing results. */
  async cancel(id: string): Promise<boolean> {
    return (await this.jobs.getJob(id))?.type === jobType && this.jobs.cancelJob(id);
  }

  /** Process at most one due session. Lease expiry recovers work after shutdown or interruption. */
  async runNext(signal?: AbortSignal): Promise<BackgroundJob | null> {
    signal?.throwIfAborted();
    const claim = await this.jobs.claimJob(leaseMs, jobType);
    if (!claim) return null;
    const { job, lease } = claim;
    signal?.throwIfAborted();
    if (!isTarget(job.payload) || job.id !== await jobKey(job.payload) || job.idempotencyKey !== job.id) {
      await this.jobs.failJob(lease, "invalid_input");
    } else {
      let result: HistoricalDiscoveryResult;
      try {
        result = await this.scan(job.payload, signal);
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof UnsupportedHostOperationError) await this.jobs.failJob(lease, "unsupported");
        else await this.jobs.failJob(lease, "discovery", this.now() + job.attemptCount * 1_000);
        return this.jobs.getJob(job.id);
      }
      signal?.throwIfAborted();
      await this.jobs.completeHistoricalDiscovery(lease, result);
    }
    return this.jobs.getJob(job.id);
  }

  private async conceptMatches({ conceptId, conceptVersion }: Pick<DiscoveryTarget, "conceptId" | "conceptVersion">) {
    const current = await this.entities.getEntity(conceptId);
    return activeConcept(current, conceptId) && current.version === conceptVersion;
  }

  private async scan(target: DiscoveryTarget, signal?: AbortSignal): Promise<HistoricalDiscoveryResult> {
    signal?.throwIfAborted();
    const current = await this.conceptMatches(target);
    signal?.throwIfAborted();
    if (!current) return { outcome: "concept_changed" };
    const session = await this.sessions.getSession(target.sessionId);
    signal?.throwIfAborted();
    if (!session) return { outcome: "session_missing" };
    if (session.id !== target.sessionId || session.updatedAt !== target.updatedAt) return { outcome: "session_changed" };
    if (session.messages.length > maxMessages) return { outcome: "session_too_large" };
    const review = await this.reviews.read(session.id, target.reviewRevision, signal);
    signal?.throwIfAborted();
    const currentRubrics = new Set(review.activeRubrics.filter(rubric => rubric.entityId === target.conceptId &&
      rubric.status === "active" && rubric.entityVersion === target.conceptVersion)
      .map(rubric => JSON.stringify([rubric.id, rubric.version])));
    const result = { outcome: "scanned" as const, matched: 0, notSelected: 0, deferred: 0, excluded: 0 };
    for (const message of session.messages) {
      const source = classifyAssessmentSource(session.id, message);
      if (source.decision === "exclude") { result.excluded++; continue; }
      if (source.decision === "defer" || !review.approvalsByMessageId.has(message.id)) { result.deferred++; continue; }
      const reviewResult = resolveReviewedTaskScope(session, message.id, review.approvalsByMessageId.get(message.id), review.activeRubrics);
      if (reviewResult.decision === "deferred") result.deferred++;
      else {
        const selected = reviewResult.scope.criteria.filter(criterion => criterion.entityId === target.conceptId);
        if (!selected.length) result.notSelected++;
        else if (selected.every(({ rubricId, rubricVersion }) => currentRubrics.has(JSON.stringify([rubricId, rubricVersion])))) result.matched++;
        else result.deferred++;
      }
    }
    return await this.conceptMatches(target) ? result : { outcome: "concept_changed" };
  }
}
