import type { PluginBackendContext } from "index";
import { record } from "../src/application/assessment/response-binding";
import type { Digest } from "../src/application/assessment/local-review";

type Session = NonNullable<
  ReturnType<PluginBackendContext["learning"]["getSession"]>
>;
const id = (v: unknown): v is string => typeof v === "string" && !!v.trim();
// Cite learner values, never JSON keys, renderer labels, grading or processing results.
function values(input: unknown, depth = 0): string[] {
  if (depth > 12) return [];
  if (id(input)) return [input];
  if (
    (typeof input === "number" && Number.isFinite(input)) ||
    typeof input === "boolean"
  )
    return [String(input)];
  if (input && typeof input === "object")
    return Object.values(input).flatMap((v) => values(v, depth + 1));
  return [];
}
export function pluginSubmission(
  chat: Session,
  position: number,
  digest: Digest,
) {
  const m = chat.messages[position];
  const d = record(m?.details);
  if (
    !d ||
    !id(d.pluginId) ||
    !id(d.typeId) ||
    !Number.isSafeInteger(d.contractVersion)
  )
    return;
  const question =
    m.role === "toolResult" &&
    m.isError === false &&
    d.kind === "plugin-question";
  const problem =
    chat.kind === "practice" &&
    m.role === "custom" &&
    m.customType === "plugin-problem-submission" &&
    d.kind === "plugin-problem-submission";
  if (!question && !problem) return;
  const time = question ? d.answeredAt : d.submittedAt;
  if (!id(time) || !Number.isFinite(Date.parse(time))) return;
  const before = chat.messages.slice(0, position);
  const acks = problem
    ? before.filter(
        (x) =>
          x.role === "toolResult" &&
          x.isError === false &&
          x.details?.pluginProblem?.problemId === d.problemId,
      )
    : [m];
  const ack = acks[0];
  if (
    acks.length !== 1 ||
    !id(ack.toolCallId) ||
    chat.messages.filter(
      (x) => x.role === "toolResult" && x.toolCallId === ack.toolCallId,
    ).length !== 1
  )
    return;
  const calls = chat.messages.flatMap((p, index) =>
    p.role === "assistant" && Array.isArray(p.content)
      ? p.content.flatMap((block: unknown, contentIndex: number) => {
          const call = record(block);
          return call?.type === "toolCall" && call.id === ack.toolCallId
            ? [{ p, call, index, contentIndex }]
            : [];
        })
      : [],
  );
  const found = calls[0];
  if (!found || calls.length !== 1) return;
  const { p, call, index, contentIndex } = found;
  const stop = problem ? before.indexOf(ack) : position;
  if (
    p.stopReason !== "toolUse" ||
    !id(call.name) ||
    call.name !== ack.toolName ||
    index >= stop ||
    before.slice(index + 1, stop).some((x) => x.role === "assistant")
  )
    return;
  const snapshot = question
    ? p.lhQuestions?.[contentIndex]
    : ack.details.pluginProblem;
  if (
    !snapshot ||
    snapshot.pluginId !== d.pluginId ||
    snapshot.typeId !== d.typeId ||
    snapshot.contractVersion !== d.contractVersion
  )
    return;
  const args = record(call.arguments),
    input = record(snapshot.input);
  if (!args || !input) return;
  const prompt = question ? input.question : input.statement;
  if (
    !id(prompt) ||
    prompt !== (question ? args.question : args.statement) ||
    !Object.hasOwn(input, "payload") ||
    !Object.hasOwn(args, "payload") ||
    digest(input.payload) !== digest(args.payload)
  )
    return;
  if (question) {
    const bound = (o: unknown) => {
      const ref = record(o);
      return (
        ref?.messageId === p.id &&
        ref?.contentIndex === contentIndex &&
        ref?.toolCallId === call.id &&
        ref?.toolName === call.name
      );
    };
    if (
      ![1, 2].includes(snapshot.protocolVersion) ||
      !id(d.questionId) ||
      d.questionId !== snapshot.questionId ||
      !bound(snapshot.occurrence) ||
      !bound(m.lhQuestionOccurrence) ||
      !Object.hasOwn(d, "answer")
    )
      return;
  } else {
    if (
      snapshot.protocolVersion !== 1 ||
      !id(d.problemId) ||
      !id(input.modelSolution) ||
      input.modelSolution !== args.modelSolution ||
      typeof d.thinking !== "string" ||
      !Object.hasOwn(d, "submission")
    )
      return;
    if (
      before
        .slice(index + 1)
        .some(
          (x) =>
            (x.role === "custom" &&
              x.customType === "problem-dismissed" &&
              x.details?.problemCallId === call.id) ||
            (x.role === "toolResult" &&
              x.toolName === "conclude" &&
              x.isError === false),
        )
    )
      return;
  }
  const quotes = values(question ? d.answer : d.submission);
  if (id(d.thinking)) quotes.push(d.thinking);
  if (!quotes.length) return;
  return {
    quotes,
    prompt,
    sourceHash: digest([
      chat.id,
      p.id,
      contentIndex,
      m.id,
      m.timestamp,
      d,
      input,
    ]),
    incorrect: record(record(d.grading)?.result)?.correct === false,
    taskFingerprint: digest(prompt),
    contextFingerprint: digest([d.pluginId, d.typeId, input.payload]),
  };
}
