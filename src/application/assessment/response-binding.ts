import type { HostSession } from "../../host/adapter";
import { classifyAssessmentSource, type SourceEligibility } from "./source-eligibility";

export type ResponseCandidate = Extract<SourceEligibility, { decision: "candidate" }>;

export function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function matches(value: unknown, expected: Record<string, string | number>): boolean {
  const fields = record(value);
  return !!fields && Object.entries(expected).every(([key, item]) => Object.hasOwn(fields, key) && fields[key] === item);
}

export function matchesTask(value: unknown, expected: ResponseCandidate["task"]): boolean {
  const task = record(value);
  const { messageId, toolCallId, toolName, contentIndex } = expected.occurrence;
  return task?.prompt === expected.prompt && matches(task.occurrence, { messageId, toolCallId, toolName, contentIndex });
}

export function matchesSource(value: unknown, expected: ResponseCandidate["source"]): boolean {
  return matches(value, { ...expected });
}

export function uniqueMessage(session: HostSession, id: string) {
  const position = session.messages.findIndex(message => message.id === id);
  const message = session.messages[position];
  if (!message || session.messages.some((other, index) => index > position && other.id === id)) return undefined;
  return { message, position };
}

export function nativeResponse(session: HostSession, id: string): ResponseCandidate | undefined {
  const submission = uniqueMessage(session, id);
  const candidate = submission && classifyAssessmentSource(session.id, submission.message);
  if (candidate?.decision === "candidate" && Number.isFinite(candidate.source.originalTimestamp) &&
      candidate.source.originalTimestamp >= 0) return candidate;
  return undefined;
}
