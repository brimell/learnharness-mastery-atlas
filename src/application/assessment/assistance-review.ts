import type { Assistance } from "../../domain/mastery";
import type { HostSession } from "../../host/adapter";
import { matchesSource, matchesTask, record, uniqueMessage } from "./response-binding";
import { classifyAssessmentSource } from "./source-eligibility";

type ObservedAssistance = Exclude<Assistance, "unknown" | "independent">;

export type AssistanceReview =
  | { decision: "unknown"; assistance: "unknown"; reason: "ineligible-source" | "unbound-proposal" | "unverified-support" }
  | {
      decision: "provenance-checked";
      proposedAssistance: ObservedAssistance;
      source: { sessionId: string; messageId: string; originalTimestamp: number };
      support: { messageId: string; originalTimestamp: number };
    };


// The adapter verifies the task occurrence and preserves saved message order. This
// gates a semantic proposal on provenance; exact text alone cannot validate its meaning.
export function reviewAssessmentAssistance(session: HostSession, messageId: string, input: unknown): AssistanceReview {
  const submission = uniqueMessage(session, messageId);
  const candidate = submission && classifyAssessmentSource(session.id, submission.message);
  if (!submission || !candidate || candidate.decision !== "candidate") {
    return { decision: "unknown", assistance: "unknown", reason: "ineligible-source" };
  }

  const proposal = record(input);
  const level = proposal?.level;
  if ((level !== "minor_prompt" && level !== "substantial_hint" && level !== "worked_solution") ||
      !matchesSource(proposal?.source, candidate.source) || !matchesTask(proposal?.task, candidate.task)) {
    return { decision: "unknown", assistance: "unknown", reason: "unbound-proposal" };
  }

  const citation = record(proposal?.support);
  const prior = typeof citation?.messageId === "string" ? uniqueMessage(session, citation.messageId) : undefined;
  const quote = citation?.quote;
  if (!prior || prior.position >= submission.position || prior.message.kind !== "text" || prior.message.author !== "tutor" ||
      typeof quote !== "string" || !quote.trim() || !prior.message.text.includes(quote)) {
    return { decision: "unknown", assistance: "unknown", reason: "unverified-support" };
  }

  return {
    decision: "provenance-checked", proposedAssistance: level, source: candidate.source,
    support: { messageId: prior.message.id, originalTimestamp: prior.message.timestamp },
  };
}
