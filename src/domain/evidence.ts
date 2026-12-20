import type { KnowledgeDimension } from "./mastery";

export type EvidenceOutcome = "demonstrated" | "partial" | "contradicted" | "not_demonstrated" | "indeterminate";
export type Assistance = "independent" | "minor_prompt" | "substantial_hint" | "worked_solution" | "unknown";
export interface SourceMessage {
  id: string;
  sessionId: string;
  author: "learner" | "tutor" | "system";
  text: string;
  timestamp: number;
}
export interface ProposedTarget {
  entityId: string;
  rubricId: string;
  rubricItemId: string;
  dimension: KnowledgeDimension;
  outcome: EvidenceOutcome;
  excerpts: string[];
  reasoning: string;
}
export interface ValidatedEvidence {
  id: string;
  sessionId: string;
  messageId: string;
  sourceHash: string;
  originalTimestamp: number;
  taskFingerprint: string;
  contextFingerprint: string;
  assistance: Assistance;
  status: "active";
  targets: ProposedTarget[];
}

const encoder = new TextEncoder();

// FNV-1a is a deterministic local fingerprint, not a cryptographic integrity hash.
export function fingerprint(value: string): string {
  let hash = 0x811c9dc5;
  for (const byte of encoder.encode(value)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function normaliseForQuoteMatch(value: string): string {
  return value.normalize("NFC").replace(/\s+/gu, " ").trim();
}

export function validateEvidence(
  message: SourceMessage | null,
  proposed: Omit<ValidatedEvidence, "sourceHash" | "originalTimestamp" | "status">,
  knownTargets: ReadonlySet<string>,
): ValidatedEvidence {
  if (!message || message.author !== "learner") throw new Error("Evidence source must resolve to a learner message");
  if (message.id !== proposed.messageId || message.sessionId !== proposed.sessionId) throw new Error("Evidence source reference does not match the saved message");
  if (!Number.isFinite(message.timestamp) || message.timestamp < 0) throw new Error("Source message has an invalid timestamp");
  if (!proposed.id || !proposed.taskFingerprint || !proposed.contextFingerprint) throw new Error("Evidence identity and task/context fingerprints are required");
  if (!proposed.targets.length) throw new Error("Evidence must target at least one rubric criterion");

  const seen = new Set<string>();
  for (const target of proposed.targets) {
    if (!knownTargets.has(`${target.entityId}\0${target.rubricId}\0${target.rubricItemId}`)) throw new Error("Evidence references an unknown entity or rubric criterion");
    const key = `${target.entityId}\0${target.rubricId}\0${target.rubricItemId}`;
    if (seen.has(key)) throw new Error("Evidence contains duplicate criterion targets");
    seen.add(key);
    if (target.outcome !== "indeterminate" && target.excerpts.length === 0) throw new Error("Assessable evidence requires at least one supporting source excerpt");
    for (const excerpt of target.excerpts) {
      const quote = normaliseForQuoteMatch(excerpt);
      if (!quote || !normaliseForQuoteMatch(message.text).includes(quote)) throw new Error("Evidence excerpt is not present in the saved learner response");
    }
    if (target.reasoning.trim().length === 0) throw new Error("Evidence reasoning is required");
  }

  return {
    ...proposed,
    sourceHash: fingerprint(message.text),
    originalTimestamp: message.timestamp,
    status: "active",
  };
}

export function evidenceIdempotencyKey(evidence: Pick<ValidatedEvidence, "sessionId" | "messageId" | "sourceHash" | "targets">): string {
  const targets = [...evidence.targets]
    .map(target => `${target.entityId}:${target.rubricId}:${target.rubricItemId}`)
    .sort()
    .join("|");
  return fingerprint(`${evidence.sessionId}\0${evidence.messageId}\0${evidence.sourceHash}\0${targets}`);
}
