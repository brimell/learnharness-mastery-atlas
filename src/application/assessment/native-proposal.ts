import type { EvidenceOutcome } from "../../domain/evidence";
import type { HostSession } from "../../host/adapter";
import { matchesReviewContext, matchesSource, matchesTask, nativeResponse, record, type ResponseCandidate } from "./response-binding";
import { criterionKey, criterionReference, isResolvedTaskScope, type ElicitedCriterion, type ReviewedTaskScope } from "./task-scope";

export type { ReviewedTaskScope } from "./task-scope";

type QuoteChannel = ResponseCandidate["quoteSources"][number]["channel"];

type VerifiedCitation =
  | { kind: "quote"; channel: QuoteChannel; start: number; end: number }
  | { kind: "selection"; index: number };

export type NativeProposalReview =
  | { decision: "deferred"; reason: "ineligible-source" | "unreviewed-task" }
  | { decision: "rejected"; reason: "unbound-proposal" | "invalid-target" | "unelicited-criterion" | "unverified-citation" }
  | {
      decision: "provenance-checked";
      taskReviewId: string;
      source: ResponseCandidate["source"];
      occurrence: ResponseCandidate["task"]["occurrence"];
      assistance: "unknown";
      targets: (ElicitedCriterion & { proposedOutcome: EvidenceOutcome; citations: VerifiedCitation[] })[];
    };


function isOutcome(value: unknown): value is EvidenceOutcome {
  return value === "demonstrated" || value === "partial" || value === "contradicted" ||
    value === "not_demonstrated" || value === "indeterminate";
}

function verifyCitation(candidate: ResponseCandidate, input: unknown): VerifiedCitation | undefined {
  const citation = record(input);
  if (citation?.kind === "selection") {
    const index = citation.index;
    if (candidate.kind === "question-answer" && typeof index === "number" && Number.isSafeInteger(index) && index >= 0 &&
        candidate.selections.some(option => option.index === index)) return { kind: "selection", index };
  } else if (citation?.kind === "quote") {
    const { quote, channel } = citation;
    const saved = candidate.quoteSources.find(source => source.channel === channel);
    if (!saved || typeof quote !== "string" || !quote.trim()) return;
    const start = saved.text.indexOf(quote);
    if (start >= 0) return { kind: "quote", channel: saved.channel, start, end: start + quote.length };
  }
  return undefined;
}

// Checks scope and provenance all-or-nothing. The result is not a semantic judgment or a persistable evidence row.
export function reviewNativeEvidenceProposal(
  session: HostSession, messageId: string, scope: ReviewedTaskScope | null, input: unknown,
): NativeProposalReview {
  const candidate = nativeResponse(session, messageId);
  if (!candidate) return { decision: "deferred", reason: "ineligible-source" };
  if (!isResolvedTaskScope(scope) || scope.sessionId !== session.id || !matchesTask(scope.task, candidate.task) ||
      !candidate.taskContext || !matchesReviewContext(scope.task.context, candidate.taskContext)) {
    return { decision: "deferred", reason: "unreviewed-task" };
  }
  const proposal = record(input);
  if (!proposal || !matchesSource(proposal.source, candidate.source) || !matchesTask(proposal.task, candidate.task)) {
    return { decision: "rejected", reason: "unbound-proposal" };
  }
  if (!Array.isArray(proposal.targets) || !proposal.targets.length) return { decision: "rejected", reason: "invalid-target" };

  const approved = new Map(scope.criteria.map(criterion => [criterionKey(criterion), criterion]));
  const targets: Extract<NativeProposalReview, { decision: "provenance-checked" }>["targets"] = [];
  const seen = new Set<string>();
  for (const item of proposal.targets as unknown[]) {
    const target = record(item);
    const reference = criterionReference(target);
    if (!reference || !isOutcome(target?.outcome) || !Array.isArray(target.citations)) {
      return { decision: "rejected", reason: "invalid-target" };
    }
    const key = criterionKey(reference);
    const criterion = approved.get(key);
    if (!criterion) return { decision: "rejected", reason: "unelicited-criterion" };
    if (seen.has(key)) return { decision: "rejected", reason: "invalid-target" };
    seen.add(key);

    const citations: VerifiedCitation[] = [];
    if (target.outcome !== "indeterminate" && !target.citations.length) {
      return { decision: "rejected", reason: "unverified-citation" };
    }
    for (const inputCitation of target.citations as unknown[]) {
      const citation = verifyCitation(candidate, inputCitation);
      if (!citation) return { decision: "rejected", reason: "unverified-citation" };
      citations.push(citation);
    }
    targets.push({ ...reference, dimension: criterion.dimension, proposedOutcome: target.outcome, citations });
  }
  return {
    decision: "provenance-checked", taskReviewId: scope.reviewId, source: candidate.source, occurrence: candidate.task.occurrence,
    assistance: "unknown", targets,
  };
}
