import type { Rubric } from "../../domain/entities";
import type { KnowledgeDimension } from "../../domain/mastery";
import type { HostSession, HostTaskContext } from "../../host/adapter";
import { matchesReviewContext, matchesTask, nativeResponse, record, type ResponseCandidate } from "./response-binding";

interface CriterionReference { entityId: string; rubricId: string; rubricVersion: number; rubricItemId: string }
export interface ElicitedCriterion extends CriterionReference { dimension: KnowledgeDimension }

export interface ReviewedTaskScope {
  readonly reviewId: string;
  readonly sessionId: string;
  readonly task: Readonly<{
    prompt: string; occurrence: Readonly<ResponseCandidate["task"]["occurrence"]>; context: HostTaskContext;
  }>;
  readonly criteria: readonly Readonly<ElicitedCriterion>[];
}

export type TaskScopeReview =
  | { decision: "deferred"; reason: "ineligible-source" | "missing-task-context" | "unreviewed-task" | "invalid-criteria" | "unresolved-criterion" }
  | { decision: "reviewed"; scope: ReviewedTaskScope };

const producedScopes = new WeakSet<ReviewedTaskScope>();
const dimensions: ReadonlySet<KnowledgeDimension> = new Set([
  "factual", "conceptual", "procedural", "relational", "higher_order", "transfer",
]);

function nonblank(value: unknown): value is string {
  return typeof value === "string" && !!value.trim();
}

export function criterionReference(value: unknown): CriterionReference | undefined {
  const { entityId, rubricId, rubricVersion, rubricItemId } = record(value) ?? {};
  if (!nonblank(entityId) || !nonblank(rubricId) || !nonblank(rubricItemId) || typeof rubricVersion !== "number" ||
      !Number.isSafeInteger(rubricVersion) || rubricVersion < 1) return;
  return { entityId, rubricId, rubricVersion, rubricItemId };
}

export function criterionKey({ entityId, rubricId, rubricVersion, rubricItemId }: CriterionReference): string {
  return JSON.stringify([entityId, rubricId, rubricVersion, rubricItemId]);
}

// Only call from a trusted review path after a reviewer has judged what the task elicits.
// Shape and catalog checks cannot authenticate a reviewer or make that educational judgment.
export function resolveReviewedTaskScope(
  session: HostSession, messageId: string, approval: unknown, rubrics: readonly Rubric[],
): TaskScopeReview {
  const candidate = nativeResponse(session, messageId);
  if (!candidate) return { decision: "deferred", reason: "ineligible-source" };
  const context = candidate.taskContext;
  if (!context) return { decision: "deferred", reason: "missing-task-context" };
  const review = record(approval);
  if (!nonblank(review?.reviewId) || review.sessionId !== session.id || !matchesTask(review.task, candidate.task) ||
      !matchesReviewContext(record(review.task)?.context, context)) {
    return { decision: "deferred", reason: "unreviewed-task" };
  }
  if (!Array.isArray(review.criteria) || !review.criteria.length) return { decision: "deferred", reason: "invalid-criteria" };

  const seen = new Set<string>();
  const criteria: Readonly<ElicitedCriterion>[] = [];
  for (const entry of review.criteria as unknown[]) {
    const reference = criterionReference(entry);
    if (!reference) return { decision: "deferred", reason: "invalid-criteria" };
    const key = criterionKey(reference);
    if (seen.has(key)) return { decision: "deferred", reason: "invalid-criteria" };
    seen.add(key);

    const matching = rubrics.filter(rubric => rubric.entityId === reference.entityId && rubric.id === reference.rubricId &&
      rubric.version === reference.rubricVersion);
    const rubric = matching[0];
    const items = rubric?.items.filter(item => item.id === reference.rubricItemId);
    const item = items?.[0];
    if (matching.length !== 1 || rubric?.status !== "active" || items?.length !== 1 || !item || !dimensions.has(item.dimension)) {
      return { decision: "deferred", reason: "unresolved-criterion" };
    }
    criteria.push(Object.freeze({ ...reference, dimension: item.dimension }));
  }

  const snapshot = context.kind === "choice"
    ? Object.freeze({ ...context, options: Object.freeze(context.options.map(option => Object.freeze({ ...option }))) })
    : Object.freeze({ ...context });
  const task = Object.freeze({
    prompt: candidate.task.prompt, occurrence: Object.freeze({ ...candidate.task.occurrence }), context: snapshot,
  });
  const scope = Object.freeze({ reviewId: review.reviewId, sessionId: session.id, task, criteria: Object.freeze(criteria) });
  producedScopes.add(scope);
  return { decision: "reviewed", scope };
}

export function isResolvedTaskScope(scope: ReviewedTaskScope | null): scope is ReviewedTaskScope {
  return scope !== null && producedScopes.has(scope);
}
