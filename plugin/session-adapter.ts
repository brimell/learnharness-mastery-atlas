import type { PluginBackendContext } from "index";
import type { PRACTICE_PROBLEM_TOOL } from "src/core/native-messages";
import type { QUESTION_TOOLS } from "src/core/pending";
import type { QuestionAnswerData } from "src/core/question-core";
import type { HostMessage, HostPracticeContext, HostQuestionContext, HostSelectedOption, HostToolOccurrence, SessionReader, SessionSummary } from "../src/host/adapter";

type SessionContext = Pick<PluginBackendContext, "learning" | "signal">;

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && !value.includes("\0");
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function summary(record: { id: string; updatedAt: string }): SessionSummary {
  const updatedAt = typeof record.updatedAt === "string" ? Date.parse(record.updatedAt) : NaN;
  if (!isId(record.id) || !isTimestamp(updatedAt)) throw new Error("Invalid saved session metadata");
  return { id: record.id, updatedAt };
}

function textContent(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) throw new Error("Invalid saved message content");
  // Do not create quotes by joining separate text blocks across non-text content.
  const blocks = content.filter(block => block?.type === "text");
  if (blocks.length !== 1) return undefined;
  if (typeof blocks[0].text !== "string") throw new Error("Invalid saved message text");
  return blocks[0].text;
}

type NativeSession = NonNullable<ReturnType<SessionContext["learning"]["getSession"]>>;
type NativeMessage = NativeSession["messages"][number];
type QuestionMessage = Extract<HostMessage, { kind: "question-answer" }>;

const questionKinds = {
  quiz: "quiz", probe: "quiz", ask_user_question: "ask", explain: "explain", recall: "explain",
} satisfies Record<typeof QUESTION_TOOLS[number], QuestionAnswerData["kind"]>;
const problemTool: typeof PRACTICE_PROBLEM_TOOL = "problem";

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function nonBlank(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function displayedOptions(args: Record<string, unknown>, kind: QuestionAnswerData["kind"], snapshot: unknown, order: unknown): HostSelectedOption[] | undefined {
  let options = args.options;
  if (typeof options === "string") {
    try { options = JSON.parse(options); } catch { return; }
  }
  if (kind === "explain" || !Array.isArray(options) || !Array.isArray(snapshot) || snapshot.length !== options.length) return;
  const savedOrder = object(order);
  if (order !== undefined && (!savedOrder || options.length > 26 || Object.keys(savedOrder).length !== options.length)) return;

  const authored: { label: string; value: string }[] = [];
  const values = new Set<string>();
  const byLabel = new Map<string, (typeof authored)[number] | null>();
  for (const raw of options) {
    const option = object(raw);
    if (!option || !nonBlank(option.label) || (option.value !== undefined && typeof option.value !== "string")) return;
    const label = option.label.trim();
    const value = option.value?.trim() || label;
    if (values.has(value)) return;
    values.add(value);
    const item = { label, value };
    authored.push(item);
    byLabel.set(label, byLabel.has(label) ? null : item);
  }

  const seen = new Set<string>();
  const displayed: HostSelectedOption[] = [];
  for (const [position, raw] of snapshot.entries()) {
    const item = object(raw);
    if (!item || item.index !== position + 1 || !nonBlank(item.label)) return;
    // Quiz indices are display positions, not authored positions. Multi-select
    // and some legacy cards have no letter map; require unambiguous labels then.
    const authoredIndex = savedOrder?.[String.fromCharCode(65 + position)];
    if (savedOrder && (typeof authoredIndex !== "number" || !Number.isSafeInteger(authoredIndex))) return;
    const option = kind === "ask" ? authored[position]
      : typeof authoredIndex === "number" ? authored[authoredIndex - 1] : byLabel.get(item.label);
    if (!option || item.label !== option.label || seen.has(option.value)
        || (kind === "ask" && savedOrder && authoredIndex !== position + 1)) return;
    seen.add(option.value);
    displayed.push({ index: position + 1, ...option });
  }
  return displayed;
}

function questionContext(
  args: Record<string, unknown>, kind: QuestionAnswerData["kind"], options: HostSelectedOption[] | undefined,
): HostQuestionContext | undefined {
  const { details, multiSelect } = args;
  if (details !== undefined && typeof details !== "string") return;
  const material = details === undefined ? {} : { details };
  if (kind === "explain") return { kind: "free-text", ...material };
  if (kind !== "quiz" || !options?.length || (multiSelect !== undefined && typeof multiSelect !== "boolean")) return;
  return { kind: "choice", multiSelect: multiSelect === true, options, ...material };
}

function practiceContext(mode: unknown): HostPracticeContext | undefined {
  if (mode === "recall" || mode === "discrimination" || mode === "composition") return { kind: "practice", mode };
}

function questionAnswer(message: NativeMessage, occurrence: HostToolOccurrence, args: Record<string, unknown> | undefined): QuestionMessage | undefined {
  const tool = occurrence.toolName;
  if (!Object.hasOwn(questionKinds, tool) || message.isError !== false || message.lhQuestionOccurrence !== undefined) return;
  const kind = questionKinds[tool as keyof typeof questionKinds];
  const data: Partial<Record<keyof QuestionAnswerData, unknown>> | undefined = object(message.details);
  const prompt = args?.question;
  if (!args || !data || data.kind !== kind ||
      (data.tool !== undefined && data.tool !== tool) || (data.dismissed !== undefined && data.dismissed !== false) ||
      !nonBlank(prompt) || !nonBlank(data.questionText) || prompt.trim() !== data.questionText.trim() ||
      typeof data.dontKnow !== "boolean" || typeof data.answeredAt !== "string" || !isTimestamp(Date.parse(data.answeredAt)) ||
      !Array.isArray(data.answers)) return;

  const selections: HostSelectedOption[] = [];
  const indices = new Set<number>();
  const options = displayedOptions(args, kind, data.options, data.optionOrder);
  if ((data.answers.length > 0 && !options) || (data.answers.length > 1 && args.multiSelect !== true)) return;
  for (const raw of data.answers) {
    const item = object(raw);
    if (!item || typeof item.index !== "number" || !Number.isSafeInteger(item.index) || item.index < 1 || indices.has(item.index) ||
        !nonBlank(item.label) || !nonBlank(item.value)) return;
    const displayed = options?.[item.index - 1];
    if (!displayed || displayed.label !== item.label || displayed.value !== item.value) return;
    indices.add(item.index);
    selections.push({ ...displayed });
  }
  const fields = { text: data.text, other: data.other, thinking: data.thinking ?? data.note, readingThinking: data.readingThinking };
  const text: Pick<QuestionMessage, keyof typeof fields> = {};
  for (const key of ["text", "other", "thinking", "readingThinking"] as const) {
    const value = fields[key];
    if (value !== undefined && typeof value !== "string") return;
    if (nonBlank(value)) text[key] = value;
  }
  if (!data.dontKnow && !selections.length && !Object.keys(text).length) return;
  const context = questionContext(args, kind, options);
  return {
    id: message.id, timestamp: message.timestamp, kind: "question-answer", author: "learner",
    question: occurrence, prompt, purpose: kind === "ask" ? "unspecified" : "knowledge-check",
    answeredAt: data.answeredAt, dontKnow: data.dontKnow, selections, ...text, ...(context && { taskContext: context }),
  };
}

export function projectMessages(record: NativeSession, signal: AbortSignal): HostMessage[] {
  const seen = new Set<string>();
  const calls = new Map<string, { position: number; settled: boolean; occurrence: HostToolOccurrence; args: unknown } | null>();
  const results = new Map<string, number | null>();
  // Index the entire record first: even a later reuse makes an ID-only binding ambiguous.
  for (const [position, message] of record.messages.entries()) {
    signal.throwIfAborted();
    if (!isId(message?.id) || seen.has(message.id)) throw new Error("Invalid or duplicate saved message ID");
    seen.add(message.id);
    if (message.role === "assistant" && Array.isArray(message.content)) {
      for (const [contentIndex, raw] of message.content.entries()) {
        const block = object(raw);
        if (block?.type !== "toolCall" || !isId(block.id)) continue;
        calls.set(block.id, calls.has(block.id) || !isId(block.name) ? null : {
          position, settled: message.stopReason === "toolUse" && message.lhQuestions?.[contentIndex] === undefined, args: block.arguments,
          occurrence: { messageId: message.id, toolCallId: block.id, toolName: block.name, contentIndex },
        });
      }
    } else if (message.role === "toolResult" && isId(message.toolCallId)) {
      results.set(message.toolCallId, results.has(message.toolCallId) ? null : position);
    }
  }

  const messages: HostMessage[] = [];
  for (const [position, message] of record.messages.entries()) {
    signal.throwIfAborted();
    let projected: HostMessage | undefined;
    if (message.role === "user" || message.role === "assistant") {
      if (!isTimestamp(message.timestamp)) throw new Error("Invalid saved message timestamp");
      const text = textContent(message.content);
      if (nonBlank(text)) projected = {
        id: message.id, kind: "text", author: message.role === "user" ? "learner" : "tutor", text, timestamp: message.timestamp,
      };
    } else if (message.role === "toolResult" && isId(message.toolCallId) && results.get(message.toolCallId) === position) {
      const call = calls.get(message.toolCallId);
      if (call?.settled && call.position < position && call.occurrence.toolName === message.toolName) {
        projected = questionAnswer(message, call.occurrence, object(call.args));
      }
    } else if (record.kind === "practice" && message.role === "custom" && message.customType === "practice-thinking") {
      // The pinned host stores the raw submission in details; content contains a generated label.
      const details = object(message.details);
      if (!details || !isId(details.problemCallId) || !nonBlank(details.text)) continue;
      const call = calls.get(details.problemCallId);
      const resultPosition = results.get(details.problemCallId);
      const args = object(call?.args);
      const prompt = args?.statement;
      if (!call?.settled || call.occurrence.toolName !== problemTool || !nonBlank(prompt) ||
          typeof resultPosition !== "number" || resultPosition <= call.position || resultPosition >= position) continue;
      const ack = record.messages[resultPosition];
      if (ack?.role !== "toolResult" || ack.toolName !== problemTool || ack.isError !== false || ack.details !== null) continue;
      if (record.messages.slice(resultPosition + 1, position).some(m =>
        (m.role === "custom" && m.customType === "problem-dismissed" && object(m.details)?.problemCallId === details.problemCallId) ||
        (m.role === "toolResult" && m.toolName === "conclude" && m.isError === false))) continue;
      const context = practiceContext(args?.mode);
      projected = {
        id: message.id, kind: "practice-thinking", author: "learner", timestamp: message.timestamp,
        text: details.text, prompt, problem: call.occurrence, acknowledgementId: ack.id, ...(context && { taskContext: context }),
      };
    }
    if (projected) {
      if (!isTimestamp(projected.timestamp)) throw new Error("Invalid saved message timestamp");
      messages.push(projected);
    }
  }
  return messages;
}

export function createSessionReader({ learning, signal }: SessionContext): SessionReader {
  const reader: SessionReader = {
    async *listSessions({ sessionId, includeTitle, cursor, limit, fromTimestamp, toTimestamp }) {
      signal.throwIfAborted();
      if ((sessionId !== undefined && !isId(sessionId)) || (cursor !== undefined && !isId(cursor)) ||
          (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) ||
          (fromTimestamp !== undefined && !isTimestamp(fromTimestamp)) ||
          (toTimestamp !== undefined && !isTimestamp(toTimestamp)) ||
          (fromTimestamp !== undefined && toTimestamp !== undefined && fromTimestamp > toTimestamp)) {
        throw new Error("Invalid session query");
      }
      const records = learning.listSessions();
      signal.throwIfAborted();
      if (!Array.isArray(records)) throw new Error("Missing saved session list");
      const seen = new Set<string>();
      const sessions: SessionSummary[] = [];
      for (const record of records) {
        if (!record) throw new Error("Invalid saved session metadata");
        const session = summary(record);
        if (seen.has(session.id)) throw new Error("Duplicate saved session ID");
        seen.add(session.id);
        if ((sessionId === undefined || session.id === sessionId) && (cursor === undefined || session.id > cursor) &&
            (fromTimestamp === undefined || session.updatedAt >= fromTimestamp) &&
            (toTimestamp === undefined || session.updatedAt <= toTimestamp)) {
          if (includeTitle && typeof record.title === "string") session.title = record.title;
          sessions.push(session);
        }
      }
      // The cursor is the last emitted ID, independent of host order or timestamp edits.
      sessions.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      for (const [index, session] of sessions.entries()) {
        if (limit !== undefined && index >= limit) break;
        signal.throwIfAborted();
        yield session;
      }
    },

    async getSession(sessionId) {
      signal.throwIfAborted();
      if (!isId(sessionId)) throw new Error("Invalid session ID");
      const record = learning.getSession(sessionId);
      signal.throwIfAborted();
      if (record === null) return null;
      if (record?.id !== sessionId || !Array.isArray(record.messages)) throw new Error("Invalid saved session record");
      const session = summary(record);
      return { ...session, messages: projectMessages(record, signal) };
    },

    async getMessage(sessionId, messageId) {
      signal.throwIfAborted();
      if (!isId(messageId)) throw new Error("Invalid message ID");
      const session = await reader.getSession(sessionId);
      signal.throwIfAborted();
      return session?.messages.find(message => message.id === messageId) ?? null;
    },
  };
  return reader;
}
