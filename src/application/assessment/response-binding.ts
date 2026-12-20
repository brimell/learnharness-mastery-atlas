import type { HostSession, HostTaskContext } from "../../host/adapter";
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

export function matchesReviewContext(value: unknown, expected: HostTaskContext): boolean {
  const context = record(value);
  if (!context || context.kind !== expected.kind) return false;
  if (expected.kind === "practice") return context.mode === expected.mode;
  if (context.details !== expected.details) return false;
  if (expected.kind === "free-text") return true;
  const options: unknown = context.options;
  return context.multiSelect === expected.multiSelect && Array.isArray(options) && options.length === expected.options.length &&
    expected.options.every(({ index, label, value }, position) => matches(options[position], { index, label, value }));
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

export function nativeResponse(session: HostSession, id: string): (ResponseCandidate & { taskContext?: HostTaskContext }) | undefined {
  const message = uniqueMessage(session, id)?.message;
  if (!message || message.kind === "text") return;
  const candidate = classifyAssessmentSource(session.id, message);
  if (candidate.decision === "candidate" && Number.isFinite(candidate.source.originalTimestamp) &&
      candidate.source.originalTimestamp >= 0) {
    return message.taskContext ? { ...candidate, taskContext: message.taskContext } : candidate;
  }
  return undefined;
}
