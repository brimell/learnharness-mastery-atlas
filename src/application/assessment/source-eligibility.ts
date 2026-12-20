import type { HostMessage, HostSelectedOption, HostToolOccurrence } from "../../host/adapter";

interface SourceReference { sessionId: string; messageId: string; originalTimestamp: number }
interface TaskContext { prompt: string; occurrence: HostToolOccurrence }
type ResponseText = { channel: "text" | "other"; text: string };

type Candidate = { decision: "candidate"; assistance: "unknown"; source: SourceReference; task: TaskContext } & (
  | { kind: "question-answer"; answeredAt: string; selections: readonly HostSelectedOption[]; quoteSources: readonly ResponseText[] }
  | { kind: "practice-working"; acknowledgementId: string; quoteSources: readonly [{ channel: "working"; text: string }] }
);

export type SourceEligibility = Candidate | { source: SourceReference } & (
  | { decision: "exclude"; reason: "not-learner" | "explicit-dont-know" | "no-task-response" }
  | { decision: "defer"; reason: "unclassified-prose" | "unspecified-question-purpose" | "missing-task-prompt" }
);

// This is a routing decision over an adapter-verified message, not evidence validation.
// Saved submissions do not establish the assistance conditions in which they were produced.
export function classifyAssessmentSource(sessionId: string, message: HostMessage): SourceEligibility {
  const source = { sessionId, messageId: message.id, originalTimestamp: message.timestamp };
  if (message.kind === "text") {
    return message.author === "learner"
      ? { source, decision: "defer", reason: "unclassified-prose" }
      : { source, decision: "exclude", reason: "not-learner" };
  }
  if (message.kind === "question-answer" && message.dontKnow) {
    return { source, decision: "exclude", reason: "explicit-dont-know" };
  }
  if (!message.prompt.trim()) return { source, decision: "defer", reason: "missing-task-prompt" };
  if (message.kind === "question-answer") {
    if (message.purpose !== "knowledge-check") {
      return { source, decision: "defer", reason: "unspecified-question-purpose" };
    }
    const quoteSources: ResponseText[] = [];
    for (const channel of ["text", "other"] as const) {
      const text = message[channel];
      if (text?.trim()) quoteSources.push({ channel, text });
    }
    if (!quoteSources.length && !message.selections.length) {
      return { source, decision: "exclude", reason: "no-task-response" };
    }
    return {
      source, decision: "candidate", kind: "question-answer", assistance: "unknown",
      task: { prompt: message.prompt, occurrence: { ...message.question } }, answeredAt: message.answeredAt,
      selections: message.selections.map(option => ({ index: option.index, label: option.label, value: option.value })), quoteSources,
    };
  }
  if (!message.text.trim()) return { source, decision: "exclude", reason: "no-task-response" };
  return {
    source, decision: "candidate", kind: "practice-working", assistance: "unknown",
    task: { prompt: message.prompt, occurrence: { ...message.problem } }, acknowledgementId: message.acknowledgementId,
    quoteSources: [{ channel: "working", text: message.text }],
  };
}
