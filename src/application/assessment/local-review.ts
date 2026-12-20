import {isProcess,thinkingEvidence,type CognitiveProcess} from "../../domain/thinking";
import {
  validateRubric,
  type Rubric,
  type AssessableEntity,
} from "../../domain/entities";
import {
  projectCriterion,
  projectDimension,
  type KnowledgeDimension,
  type Observation,
} from "../../domain/mastery";
import type { HostSession } from "../../host/adapter";
import { nativeResponse } from "./response-binding";
import { resolveReviewedTaskScope } from "./task-scope";
import { reviewAssessmentAssistance } from "./assistance-review";
import { reviewNativeEvidenceProposal } from "./native-proposal";

export const dimensions = [
  "conceptual",
  "relational",
  "procedural",
  "factual",
  "higher_order",
  "transfer",
] as const;
export interface Approval {
  sessionId: string;
  messageId: string;
  digest: string;
  entityId: string;
  version: number;
  criterion: string;
  example: string;
  dimension: KnowledgeDimension;
  createdAt: number;
  reviewer?: "cheap-v1" | "cheap-v2";
  assessment?: Observation & { process?: CognitiveProcess; citationDigest: string; reviewer?: "cheap-scope-v1" | "cheap-scope-v2" };
}
function validAssessment(a: Approval) {
  const o = a.assessment;
  return o === undefined || (!!o && (o.process === undefined || isProcess(o.process)) && o.id === a.digest && o.criterionId === "criterion" &&
    (o.reviewer === undefined || ((o.reviewer === "cheap-scope-v1" || o.reviewer === "cheap-scope-v2") && !a.reviewer && o.assistance === "unknown")) &&
    [o.taskFingerprint, o.contextFingerprint, o.citationDigest].every(
      (hash) => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash),
    ) && Number.isSafeInteger(o.timestamp) && o.timestamp >= 0 &&
    ["partial", "demonstrated", "contradicted", "not_demonstrated"].includes(o.outcome) &&
    ["unknown", "minor_prompt", "substantial_hint", "worked_solution"].includes(o.assistance));
}
export function reviewedLevel(a: Approval) {
  return projectCriterion(
    { id: "criterion", dimension: a.dimension, essential: true },
    a.assessment ? [a.assessment] : [],
  ).level;
}
export function validApproval(a: Approval): boolean {
  return (
    !!a &&
    (a.reviewer === undefined || a.reviewer === "cheap-v1" || a.reviewer === "cheap-v2") &&
    [a.sessionId, a.messageId, a.entityId, a.criterion, a.example].every(
      (s) => typeof s === "string" && !!s.trim() && s.length <= 512,
    ) &&
    typeof a.digest === "string" &&
    /^[a-f0-9]{64}$/.test(a.digest) &&
    dimensions.includes(a.dimension) &&
    Number.isSafeInteger(a.version) &&
    a.version > 0 &&
    Number.isSafeInteger(a.createdAt) &&
    a.createdAt >= 0 &&
    validAssessment(a) &&
    !validateRubric(rubric(a)).length
  );
}
function rubric(a: Approval): Rubric {
  return {
    id: JSON.stringify([
      a.entityId,
      a.version,
      a.dimension,
      a.criterion,
      a.example,
    ]),
    entityId: a.entityId,
    entityVersion: a.version,
    version: 1,
    status: "active",
    origin: a.reviewer ? "automatic" : "user",
    createdAt: a.createdAt,
    items: [
      {
        id: "criterion",
        essential: true,
        dimension: a.dimension,
        criterion: a.criterion,
        acceptableEvidence: [a.example],
        insufficientEvidence: [],
        applicableContexts: [],
      },
    ],
  };
}
function reference(a: Approval) {
  return {
    entityId: a.entityId,
    rubricId: rubric(a).id,
    rubricVersion: 1,
    rubricItemId: "criterion",
  };
}
export type Digest = (input: unknown) => string;
export function tasks(session: HostSession, digest: Digest): (NonNullable<ReturnType<typeof nativeResponse>> & { digest: string })[] {
  return session.messages.flatMap((message) => {
    if (message.kind === "text") return [];
    const candidate = nativeResponse(session, message.id);
    if (!candidate?.taskContext) return [];
    return [{ ...candidate, digest: digest(candidate) }];
  });
}
export function catalog(
  session: HostSession,
  rows: Approval[],
  entities: AssessableEntity[],
  digest: Digest,
) {
  const activeRubrics = new Map<string, Rubric>();
  const approvalsByMessageId = new Map<string, unknown>();
  const active = rows.filter(
    (a) =>
      a.sessionId === session.id &&
      entities.some(
        (e) =>
          e.id === a.entityId &&
          e.version === a.version &&
          e.archivedAt === undefined,
      ),
  );
  if (active.length)
    for (const candidate of tasks(session, digest)) {
      const matches = active.filter(
        (a) =>
          a.messageId === candidate.source.messageId &&
          a.digest === candidate.digest,
      );
      if (!matches.length) continue;
      for (const row of matches) {
        const r = rubric(row);
        activeRubrics.set(r.id, r);
      }
      approvalsByMessageId.set(candidate.source.messageId, {
        reviewId: digest(matches),
        sessionId: session.id,
        task: { ...candidate.task, context: candidate.taskContext },
        criteria: matches.map(reference),
      });
    }
  return { activeRubrics: [...activeRubrics.values()], approvalsByMessageId };
}

// Checking alone does not authorize saving an outcome.
export function checkProposal(
  session: HostSession,
  row: Approval,
  input: Record<string, unknown>,
  digest: Digest,
) {
  const candidate = nativeResponse(session, row.messageId);
  if (!candidate || digest(candidate) !== row.digest)
    throw Error("Stale response");
  const scope = resolveReviewedTaskScope(
    session,
    row.messageId,
    {
      sessionId: session.id,
      reviewId: digest(row),
      task: { ...candidate.task, context: candidate.taskContext },
      criteria: [reference(row)],
    },
    [rubric(row)],
  );
  if (scope.decision !== "reviewed") throw Error("Unreviewed task");
  const { source, task } = candidate;
  const proposal = reviewNativeEvidenceProposal(
    session,
    row.messageId,
    scope.scope,
    {
      source,
      task,
      targets: [
        {
          ...reference(row),
          outcome: input.outcome,
          citations: [input.citation],
        },
      ],
    },
  );
  if (proposal.decision !== "provenance-checked")
    throw Error("Unverified citation");
  const target = proposal.targets[0]!;
  const support = reviewAssessmentAssistance(session, row.messageId, {
    source,
    task,
    level: input.level,
    support: input.support,
  });
  if (input.level !== "unknown" && support.decision !== "provenance-checked")
    throw Error("Unverified assistance");
  const assistance =
    support.decision === "provenance-checked"
      ? support.proposedAssistance
      : "unknown";
  const criterion = {
    id: target.rubricItemId,
    dimension: target.dimension,
    essential: true,
  };
  const observation: Observation = {
    id: row.digest,
    criterionId: criterion.id,
    outcome: target.proposedOutcome,
    assistance,
    timestamp: source.originalTimestamp,
    taskFingerprint: digest(task),
    contextFingerprint: digest(candidate.taskContext),
  };
  const projection = projectCriterion(criterion, [observation]);
  return {
    observation: {...observation,...thinkingEvidence(input.process, target.citations.some(c=>c.kind==="selection"))},
    proposal,
    support,
    assistance,
    projection,
    dimension: projectDimension(target.dimension, [criterion], [projection]),
  };
}

export function assessedApproval(
  row: Approval,
  checked: ReturnType<typeof checkProposal>,
  digest: Digest,
  supportQuote?: unknown,
): Approval {
  const updated = {
    ...row,
    assessment: {
      ...checked.observation,
      citationDigest: digest([
        checked.proposal.targets[0]!.citations,
        checked.support,
        checked.assistance === "unknown" ? null : supportQuote,
      ]),
    },
  };
  if (!validApproval(updated)) throw Error("Invalid assessment");
  return updated;
}
