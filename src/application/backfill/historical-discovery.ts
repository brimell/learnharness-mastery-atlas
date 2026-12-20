import type { AssessableEntity, Rubric } from "../../domain/entities";
import { UnsupportedHostOperationError, type HostSession, type SessionReader, type SessionSummary } from "../../host/adapter";
import { classifyAssessmentSource } from "../assessment/source-eligibility";
import { resolveReviewedTaskScope } from "../assessment/task-scope";
import type { BackgroundJob, HistoricalDiscoveryResult, JobLease, JobRequest, JobStore } from "../jobs";

const jobType = "historical_discovery";
const leaseMs = 60_000;
const maxMessages = 2_000;
const identifier = /^[^\u0000-\u001f]{1,512}$/u;

class LostDiscoveryLease extends Error {}
export class ReviewRevisionChangedError extends Error {}

export interface HistoricalSessionRequest {
  /** Change when the authoritative set of approvals or active rubrics changes. */
  reviewRevision: string;
  sessionId?: string;
  cursor?: string;
  limit?: number;
  /** Inclusive bounds on session modification time, not on learner response time. */
  fromTimestamp?: number;
  toTimestamp?: number;
}

export interface HistoricalDiscoveryRequest extends HistoricalSessionRequest {
  conceptId: string;
}

export interface HistoricalDiscoveryPreview {
  conceptId: string;
  conceptVersion: number;
  sessions: readonly { sessionId: string; updatedAt: number; result: HistoricalDiscoveryResult }[];
  nextCursor?: string;
}

type UnavailableScan = Exclude<HistoricalDiscoveryResult, { outcome: "scanned" }>;

export interface HistoricalSessionPreview {
  sessions: readonly {
    sessionId: string;
    updatedAt: number;
    result: UnavailableScan | { outcome: "scanned"; reviewed: number; deferred: number; excluded: number };
    concepts: readonly { conceptId: string; conceptVersion: number; title: string; matched: number }[];
  }[];
  nextCursor?: string;
}

/** Omit conceptId to select every currently reviewed concept shown in the session. */
export interface HistoricalSessionSelection {
  sessionId: string;
  conceptId?: string;
}

export interface HistoricalReviewReader {
  /** Trusted review integration only. Never use model-proposed targets as approvals. */
  read(sessionId: string, reviewRevision: string, signal?: AbortSignal, session?: HostSession): Promise<{
    approvalsByMessageId: ReadonlyMap<string, unknown>;
    activeRubrics: readonly Rubric[];
  }>;
}

interface SessionTarget {
  reviewRevision: string;
  sessionId: string;
  updatedAt: number;
}

interface DiscoveryTarget extends SessionTarget { conceptId: string; conceptVersion: number }

interface ReviewedSession {
  outcome: "scanned";
  reviewed: number;
  deferred: number;
  excluded: number;
  concepts: Map<string, { total: number; matchedByVersion: Map<number, number> }>;
}

function sessionResult(scan: ReviewedSession): HistoricalDiscoveryResult {
  return { outcome: "scanned", concepts: Object.fromEntries([...scan.concepts].map(([id, concept]) => {
    const versions = [...concept.matchedByVersion];
    const [conceptVersion, matched] = versions.length === 1 ? versions[0] ?? [0, 0] : [0, 0];
    return [id, { conceptVersion, matched, deferred: concept.total - matched }];
  })), reviewed: scan.reviewed, deferred: scan.deferred, excluded: scan.excluded };
}

function conceptResult(scan: ReviewedSession, conceptId: string, version: number): HistoricalDiscoveryResult {
  const result = sessionResult(scan);
  if (result.outcome !== "scanned") return result;
  const concepts = result.concepts[conceptId];
  const matched = concepts?.conceptVersion === version ? concepts.matched : 0;
  return { outcome: "scanned", concepts: concepts && concepts.conceptVersion === version ? { [conceptId]: concepts } : {},
    reviewed: concepts ? concepts.matched + concepts.deferred : 0,
    deferred: scan.deferred + (concepts && concepts.conceptVersion !== version ? concepts.matched + concepts.deferred : 0),
    excluded: scan.excluded };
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

function isSessionTarget(payload: JobRequest["payload"]): payload is JobRequest["payload"] & SessionTarget {
  return isId(payload.reviewRevision) && isId(payload.sessionId) && isCount(payload.updatedAt) &&
    Object.keys(payload).every(key => ["reviewRevision", "sessionId", "updatedAt"].includes(key));
}

async function jobKey(target: SessionTarget): Promise<string> {
  const { reviewRevision, sessionId, updatedAt } = target;
  const input = new TextEncoder().encode(JSON.stringify([reviewRevision, sessionId, updatedAt]));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `historical-discovery:v2:${hex}`;
}

function activeConcept(entity: AssessableEntity | null, id: string): entity is AssessableEntity {
  return entity !== null && entity.id === id && entity.kind === "node" && entity.archivedAt === undefined && isVersion(entity.version);
}

/** Experimental caller-driven discovery. This service does not write evidence or invoke a model. */
export class HistoricalDiscovery {
  private readonly planned = new WeakMap<HistoricalDiscoveryPreview, { conceptId: string; conceptVersion: number; targets: SessionTarget[] }>();

  private readonly groupedPlans = new WeakMap<HistoricalSessionPreview, Map<string, SessionTarget>>();

  constructor(
    private readonly sessions: Pick<SessionReader, "listSessions" | "getSession">,
    private readonly entities: { getEntity(id: string): Promise<AssessableEntity | null> },
    private readonly reviews: HistoricalReviewReader,
    private readonly jobs: JobStore,
    private readonly now = Date.now,
    private readonly random = Math.random,
  ) {}

  async preview(request: HistoricalDiscoveryRequest, signal?: AbortSignal): Promise<HistoricalDiscoveryPreview> {
    const { conceptId, reviewRevision } = request;
    if (!isId(conceptId)) throw new Error("Invalid historical discovery request");
    signal?.throwIfAborted();
    const concept = await this.entities.getEntity(conceptId);
    signal?.throwIfAborted();
    if (!activeConcept(concept, conceptId)) throw new Error("Select an active concept");
    const conceptVersion = concept.version;
    const { page, nextCursor } = await this.sessionPage(request, signal);
    const targets: SessionTarget[] = [];
    const sessions: HistoricalDiscoveryPreview["sessions"][number][] = [];
    for (const { id: sessionId, updatedAt } of page) {
      const target = { conceptId, conceptVersion, reviewRevision, sessionId, updatedAt };
      const result = await this.scan(target, signal);
      sessions.push({ sessionId, updatedAt, result });
      if (result.outcome === "scanned") targets.push({ sessionId, updatedAt, reviewRevision });
    }
    const preview = { conceptId, conceptVersion, sessions, ...nextCursor };
    signal?.throwIfAborted();
    this.planned.set(preview, { conceptId, conceptVersion, targets });
    return preview;
  }

  async previewSessions(request: HistoricalSessionRequest, signal?: AbortSignal): Promise<HistoricalSessionPreview> {
    const { reviewRevision } = request;
    const { page, nextCursor } = await this.sessionPage(request, signal);
    const plan = new Map<string, SessionTarget>();
    const sessions: HistoricalSessionPreview["sessions"][number][] = [];
    for (const { id: sessionId, updatedAt } of page) {
      const target = { reviewRevision, sessionId, updatedAt };
      const scan = await this.scanSession(target, signal);
      const concepts: HistoricalSessionPreview["sessions"][number]["concepts"][number][] = [];
      if (scan.outcome !== "scanned") {
        sessions.push({ sessionId, updatedAt, result: scan, concepts });
        continue;
      }
      for (const conceptId of [...scan.concepts.keys()].sort()) {
        signal?.throwIfAborted();
        if (!isId(conceptId)) continue;
        const concept = await this.entities.getEntity(conceptId);
        if (!activeConcept(concept, conceptId)) continue;
        const matched = scan.concepts.get(conceptId)?.matchedByVersion.get(concept.version) ?? 0;
        if (!matched) continue;
        concepts.push({ conceptId, conceptVersion: concept.version, title: concept.title, matched });
      }
      const { outcome, reviewed, deferred, excluded } = scan;
      sessions.push({ sessionId, updatedAt, result: { outcome, reviewed, deferred, excluded }, concepts });
      plan.set(sessionId, target);
    }
    const preview = { sessions, ...nextCursor };
    signal?.throwIfAborted();
    this.groupedPlans.set(preview, plan);
    return preview;
  }

  /** Retry with the same preview after a partial enqueue; existing jobs are returned unchanged. */
  async enqueue(preview: HistoricalDiscoveryPreview, signal?: AbortSignal): Promise<BackgroundJob[]> {
    const plan = this.planned.get(preview);
    if (!plan) throw new Error("Preview historical discovery before enqueueing");
    signal?.throwIfAborted();
    if (!await this.conceptMatches(plan)) throw new Error("Selected concept changed; preview again");
    signal?.throwIfAborted();
    return this.enqueueTargets(plan.targets, signal);
  }

  async enqueueSelection(
    preview: HistoricalSessionPreview, selections: readonly HistoricalSessionSelection[], signal?: AbortSignal,
  ): Promise<BackgroundJob[]> {
    const plan = this.groupedPlans.get(preview);
    if (!plan) throw new Error("Preview historical sessions before enqueueing");
    const targets = new Map<string, SessionTarget>();
    for (const { sessionId, conceptId } of selections) {
      const target = plan.get(sessionId);
      if (!target) throw new Error("Select an available previewed session");
      if (conceptId !== undefined) {
        if (!preview.sessions.find(session => session.sessionId === sessionId)?.concepts.some(concept => concept.conceptId === conceptId)) {
          throw new Error("Select a reviewed concept from that session");
        }
      }
      targets.set(sessionId, target);
    }
    return this.enqueueTargets(targets.values(), signal);
  }

  private async sessionPage(request: HistoricalSessionRequest, signal?: AbortSignal) {
    const { reviewRevision, sessionId, cursor, limit = 5, fromTimestamp, toTimestamp } = request;
    if ((sessionId !== undefined && (!isId(sessionId) || cursor !== undefined)) || !isId(reviewRevision) || !isCount(limit) || limit < 1 || limit > 20 ||
      (cursor !== undefined && !isId(cursor)) || (fromTimestamp !== undefined && !isCount(fromTimestamp)) ||
      (toTimestamp !== undefined && !isCount(toTimestamp)) ||
      (fromTimestamp !== undefined && toTimestamp !== undefined && fromTimestamp > toTimestamp)) {
      throw new Error("Invalid historical discovery request");
    }
    signal?.throwIfAborted();
    const page: SessionSummary[] = [];
    let last = cursor;
    let nextCursor: { nextCursor?: string } = {};
    const query = {
      limit: limit + 1,
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(cursor === undefined ? {} : { cursor }),
      ...(fromTimestamp === undefined ? {} : { fromTimestamp }),
      ...(toTimestamp === undefined ? {} : { toTimestamp }),
    };
    for await (const { id, updatedAt } of this.sessions.listSessions(query)) {
      signal?.throwIfAborted();
      if ((sessionId !== undefined && id !== sessionId) || !isId(id) || !isCount(updatedAt) || (last !== undefined && id <= last) ||
        (fromTimestamp !== undefined && updatedAt < fromTimestamp) || (toTimestamp !== undefined && updatedAt > toTimestamp)) {
        throw new Error("Invalid historical session page");
      }
      if (page.length === limit && last !== undefined) { nextCursor = { nextCursor: last }; break; }
      page.push({ id, updatedAt });
      last = id;
    }
    signal?.throwIfAborted();
    return { page, nextCursor };
  }

  private async enqueueTargets(targets: Iterable<SessionTarget>, signal?: AbortSignal): Promise<BackgroundJob[]> {
    const jobs: BackgroundJob[] = [];
    signal?.throwIfAborted();
    for (const target of targets) {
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

  /** Process at most one due concept–session pair. Lease expiry recovers work after shutdown or interruption. */
  async runNext(signal?: AbortSignal): Promise<BackgroundJob | null> {
    signal?.throwIfAborted();
    const claim = await this.jobs.claimJob(leaseMs, jobType);
    if (!claim) return null;
    const { job, lease } = claim;
    signal?.throwIfAborted();
    if (!isSessionTarget(job.payload) || job.id !== await jobKey(job.payload) || job.idempotencyKey !== job.id) {
      await this.jobs.failJob(lease, "invalid_input");
    } else {
      let result: HistoricalDiscoveryResult;
      try {
        result = await this.scanWholeSession(job.payload, lease, signal);
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof LostDiscoveryLease) return this.jobs.getJob(job.id);
        if (error instanceof UnsupportedHostOperationError) await this.jobs.failJob(lease, "unsupported");
        else if (error instanceof ReviewRevisionChangedError) await this.jobs.failJob(lease, "invalid_input");
        else if (job.attemptCount >= job.maxAttempts) await this.jobs.failJob(lease, "discovery");
        else {
          // Equal jitter keeps a minimum wait while spreading retries after a shared outage.
          const ceiling = Math.min(30_000, 1_000 * 2 ** (job.attemptCount - 1));
          const delay = Math.round(ceiling / 2 * (1 + this.random()));
          await this.jobs.failJob(lease, "discovery", this.now() + delay);
        }
        return this.jobs.getJob(job.id);
      }
      signal?.throwIfAborted();
      await this.jobs.completeHistoricalDiscoveryBatch(lease, [result]);
    }
    return this.jobs.getJob(job.id);
  }

  private async conceptMatches({ conceptId, conceptVersion }: Pick<DiscoveryTarget, "conceptId" | "conceptVersion">) {
    const current = await this.entities.getEntity(conceptId);
    return activeConcept(current, conceptId) && current.version === conceptVersion;
  }

  private async scan(target: DiscoveryTarget, signal?: AbortSignal): Promise<HistoricalDiscoveryResult> {
    const current = await this.conceptMatches(target);
    signal?.throwIfAborted();
    if (!current) return { outcome: "concept_changed" };
    const scan = await this.scanSession(target, signal);
    if (scan.outcome !== "scanned") return scan;
    const unchanged = await this.conceptMatches(target);
    signal?.throwIfAborted();
    return unchanged ? conceptResult(scan, target.conceptId, target.conceptVersion) : { outcome: "concept_changed" };
  }

  private async ensureCurrent(lease: JobLease): Promise<void> {
    const job = await this.jobs.getJob(lease.id);
    if (job?.status !== "running" || job.attemptCount !== lease.attemptCount || (job.leaseExpiresAt ?? 0) <= this.now()) {
      throw new LostDiscoveryLease();
    }
  }

  private async scanWholeSession(target: SessionTarget, lease: JobLease, signal?: AbortSignal): Promise<HistoricalDiscoveryResult> {
    const scan = await this.scanSession(target, signal, lease);
    signal?.throwIfAborted();
    return scan.outcome === "scanned" ? sessionResult(scan) : scan;
  }

  private async scanSession(target: SessionTarget, signal?: AbortSignal, lease?: JobLease): Promise<ReviewedSession | UnavailableScan> {
    if (lease) await this.ensureCurrent(lease);
    signal?.throwIfAborted();
    const session = await this.sessions.getSession(target.sessionId);
    if (lease) await this.ensureCurrent(lease);
    signal?.throwIfAborted();
    if (!session) return { outcome: "session_missing" };
    if (session.id !== target.sessionId || session.updatedAt !== target.updatedAt) return { outcome: "session_changed" };
    if (session.messages.length > maxMessages) return { outcome: "session_too_large" };
    const review = await this.reviews.read(session.id, target.reviewRevision, signal, session);
    if (lease) await this.ensureCurrent(lease);
    signal?.throwIfAborted();
    const rubricKey = (entityId: string, rubricId: string, version: number) => JSON.stringify([entityId, rubricId, version]);
    const versions = new Map(review.activeRubrics.filter(rubric => rubric.status === "active" && isVersion(rubric.entityVersion))
      .map(rubric => [rubricKey(rubric.entityId, rubric.id, rubric.version), rubric.entityVersion]));
    const scan: ReviewedSession = { outcome: "scanned", reviewed: 0, deferred: 0, excluded: 0, concepts: new Map() };
    for (const message of session.messages) {
      const source = classifyAssessmentSource(session.id, message);
      if (source.decision === "exclude") { scan.excluded++; continue; }
      if (source.decision === "defer" || !review.approvalsByMessageId.has(message.id)) { scan.deferred++; continue; }
      const result = resolveReviewedTaskScope(session, message.id, review.approvalsByMessageId.get(message.id), review.activeRubrics);
      if (result.decision === "deferred") { scan.deferred++; continue; }
      scan.reviewed++;
      // Count a response once per concept, and only if all its criteria bind to the same concept version.
      const byConcept = new Map<string, Set<number | undefined>>();
      for (const { entityId, rubricId, rubricVersion } of result.scope.criteria) {
        let matched = byConcept.get(entityId);
        if (!matched) byConcept.set(entityId, matched = new Set());
        matched.add(versions.get(rubricKey(entityId, rubricId, rubricVersion)));
      }
      for (const [conceptId, matched] of byConcept) {
        let concept = scan.concepts.get(conceptId);
        if (!concept) scan.concepts.set(conceptId, concept = { total: 0, matchedByVersion: new Map() });
        concept.total++;
        const [version] = matched;
        if (matched.size === 1 && isVersion(version)) {
          concept.matchedByVersion.set(version, (concept.matchedByVersion.get(version) ?? 0) + 1);
        }
      }
    }
    return scan;
  }
}
