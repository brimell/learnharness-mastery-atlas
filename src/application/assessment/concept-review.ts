import {
  isProcess,
  thinkingEvidence,
  thinkingProfile,
  practicePrompt,
  type CognitiveProcess,
} from "../../domain/thinking";
import {
  projectCriterion,
  projectDimension,
  type Observation,
} from "../../domain/mastery";
import type { Digest } from "./local-review";
import { record } from "./response-binding";

export interface Concept {
  id: string;
  statement: string;
  name: string;
}
interface Calibration {
  nodeId: string;
  statementHash: string;
  version: number;
  facets: string[];
  prerequisites: string[];
  origin: "user" | "tutor" | "draft";
  reason: string;
  at: number;
}
export interface Answer {
  sessionId: string;
  messageId: string;
  timestamp: number;
  sourceHash: string;
  taskFingerprint: string;
  contextFingerprint: string;
  quotes: string[];
  selections?: number[];
  incorrect: boolean;
}
interface Check extends Observation {
  reviewer?: "chat-v1";
  process?: CognitiveProcess;
  nodeId: string;
  version: number;
  sessionId: string;
  messageId: string;
  sourceHash: string;
  citationHash: string;
  fromNode: string | null;
  parentVersion: number | null;
  mode: string;
}
export interface Ledger {
  schemaVersion: 1;
  rubrics: Calibration[];
  checks: Check[];
  drafting: boolean;
  chatSince?: number;
  chatReceipts?: string[];
}
function requireValid(value: unknown): asserts value {
  if (!value) throw Error("Invalid mastery record");
}
const text = (v: unknown, max = 512): v is string =>
  typeof v === "string" && !!v.trim() && v.length <= max;
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const time = (n: number) => Number.isSafeInteger(n) && n >= 0;
function list(v: unknown, max: number): asserts v is string[] {
  requireValid(
    Array.isArray(v) &&
      v.length <= max &&
      v.every((x) => text(x)) &&
      new Set(v).size === v.length,
  );
}
function skills(v: unknown): asserts v is string[] {
  list(v, 6);
  requireValid(
    v.length >= 2 &&
      new Set(v.map((s) => s.trim().toLowerCase())).size === v.length &&
      v.every(
        (s) =>
          s.length <= 120 &&
          !/[\r\n`<>{}]|https?:|mastery_|\b(tutor|assistant|system|ignore|instructions?|prompt)\b/i.test(
            s,
          ),
      ),
  );
}
export function validateLedger(data: Ledger) {
  requireValid(
    data?.schemaVersion === 1 &&
      typeof data.drafting === "boolean" &&
      (data.chatSince === undefined || time(data.chatSince)) &&
      (data.chatReceipts === undefined ||
        (Array.isArray(data.chatReceipts) &&
          data.chatReceipts.length <= 10000 &&
          data.chatReceipts.every(hash))) &&
      Array.isArray(data.rubrics) &&
      Array.isArray(data.checks),
  );
  const versions = new Map<number, Calibration>();
  for (const r of data.rubrics) {
    requireValid(
      text(r.nodeId) &&
        hash(r.statementHash) &&
        time(r.at) &&
        ["user", "tutor", "draft"].includes(r.origin) &&
        typeof r.reason === "string" &&
        r.reason.length <= 500,
    );
    skills(r.facets);
    list(r.prerequisites, 8);
    requireValid(!r.prerequisites.includes(r.nodeId));
    const prior = versions.get(r.version);
    requireValid(
      prior
        ? prior.nodeId === r.nodeId &&
            prior.statementHash === r.statementHash &&
            JSON.stringify(prior.facets) === JSON.stringify(r.facets)
        : r.version === versions.size + 1,
    );
    versions.set(r.version, r);
  }
  const ids = new Set<string>();
  for (const c of data.checks) {
    const r = versions.get(c.version);
    requireValid(
      r &&
        (c.reviewer === undefined ||
          (c.reviewer === "chat-v1" && c.assistance === "unknown")) &&
        (c.process === undefined || isProcess(c.process)) &&
        r.nodeId === c.nodeId &&
        r.facets.includes(c.criterionId) &&
        text(c.messageId) &&
        text(c.sessionId) &&
        time(c.timestamp) &&
        !ids.has(c.id) &&
        [
          c.id,
          c.sourceHash,
          c.citationHash,
          c.taskFingerprint,
          c.contextFingerprint,
        ].every(hash) &&
        ["demonstrated", "not_demonstrated"].includes(c.outcome) &&
        [
          "independent",
          "unknown",
          "substantial_hint",
          "worked_solution",
        ].includes(c.assistance) &&
        ["recall", "composition", "discrimination", "unspecified"].includes(
          c.mode,
        ) &&
        (c.fromNode === null
          ? c.parentVersion === null
          : !!c.parentVersion &&
            versions.get(c.parentVersion)?.nodeId === c.fromNode),
    );
    ids.add(c.id);
  }
  return data;
}
export class ConceptReview {
  readonly active = new Map<string, Calibration>();
  private nodes = new Map<string, Concept>();
  private version = 0;
  constructor(
    readonly data: Ledger,
    nodes: Concept[],
    private digest: Digest,
    private now: number,
  ) {
    validateLedger(data);
    for (const n of nodes) this.nodes.set(n.id, n);
    for (const r of data.rubrics) {
      this.version = Math.max(this.version, r.version);
      this.active.set(r.nodeId, r);
    }
    for (const [id, r] of this.active) {
      const node = this.nodes.get(id);
      if (!node || digest(node.statement) !== r.statementHash)
        this.active.delete(id);
    }
  }
  calibrate(
    id: string,
    facets: unknown,
    links: unknown,
    origin: Calibration["origin"],
    reason: unknown = "",
    approve = false,
  ) {
    const n = this.nodes.get(id),
      prior = this.active.get(id);
    requireValid(n && text(id));
    const items = facets ?? prior?.facets;
    skills(items);
    const prerequisites = links ?? prior?.prerequisites ?? [];
    list(prerequisites, 8);
    const pending = [...prerequisites],
      seen = new Set<string>();
    while (pending.length) {
      const p = pending.pop()!;
      requireValid(p !== id && this.nodes.has(p));
      if (!seen.has(p)) {
        seen.add(p);
        pending.push(...(this.active.get(p)?.prerequisites ?? []));
      }
    }
    const changed = JSON.stringify(items) !== JSON.stringify(prior?.facets);
    if (prior && origin !== "user") {
      requireValid(origin !== "draft" && prior.origin !== "user");
      if (
        changed &&
        (prior.origin !== "draft" ||
          this.data.checks.some((c) => c.version === prior.version))
      )
        requireValid(text(reason, 500));
    }
    requireValid(typeof reason === "string" && reason.length <= 500);
    const r: Calibration = {
      nodeId: id,
      statementHash: this.digest(n.statement),
      facets: items,
      prerequisites,
      version: changed ? ++this.version : prior!.version,
      origin: !changed && !approve ? prior!.origin : origin,
      at: this.now,
      reason,
    };
    this.data.rubrics.push(r);
    this.active.set(id, r);
    return r;
  }
  assess(
    id: string,
    a: Answer,
    input: Record<string, unknown>,
    reviewer?: "chat-v1",
  ) {
    requireValid(
      a.timestamp <= this.now &&
        typeof input.hints === "boolean" &&
        typeof input.revealed === "boolean" &&
        (input.independent === undefined ||
          typeof input.independent === "boolean") &&
        (!Object.hasOwn(input, "selfReport") || input.selfReport === false),
    );
    const prior = this.active.get(id);
    const r =
      input.rubric !== undefined
        ? this.calibrate(id, input.rubric, input.prerequisites, "tutor")
        : prior;
    requireValid(
      r &&
        Array.isArray(input.skills) &&
        input.skills.length > 0 &&
        input.skills.length <= 6,
    );
    let parent: Calibration | undefined;
    if (input.fromNode !== undefined) {
      requireValid(text(input.fromNode));
      parent = this.active.get(input.fromNode);
      requireValid(
        parent &&
          this.data.checks.some(
            (c) =>
              c.version === parent!.version &&
              c.fromNode === null &&
              c.sourceHash === a.sourceHash &&
              c.sessionId === a.sessionId &&
              c.messageId === a.messageId,
          ),
      );
      if (!parent.prerequisites.includes(id))
        this.calibrate(
          parent.nodeId,
          parent.facets,
          [...parent.prerequisites, id],
          "tutor",
        );
    }
    const mode = input.mode ?? "unspecified";
    requireValid(
      typeof mode === "string" &&
        ["unspecified", "recall", "composition", "discrimination"].includes(
          mode,
        ),
    );
    const seen = new Set<string>();
    const additions: Check[] = [];
    for (const raw of input.skills) {
      const s = record(raw);
      const quote = s?.observed;
      requireValid(
        s &&
          text(s.skill) &&
          r.facets.includes(s.skill) &&
          !seen.has(s.skill) &&
          typeof s.shown === "boolean" &&
          !(s.shown && a.incorrect) &&
          (s.selectionIndex === undefined
            ? text(quote, 2000) && a.quotes.some((q) => q.includes(quote))
            : quote === undefined &&
              typeof s.selectionIndex === "number" &&
              a.selections?.includes(s.selectionIndex)),
      );
      seen.add(s.skill);
      const key = this.digest([
        a.sessionId,
        a.messageId,
        id,
        r.version,
        s.skill,
      ]);
      const check: Check = {
        id: key,
        ...(reviewer ? { reviewer } : {}),
        ...thinkingEvidence(s.process, s.selectionIndex !== undefined),
        nodeId: id,
        version: r.version,
        sessionId: a.sessionId,
        messageId: a.messageId,
        sourceHash: a.sourceHash,
        citationHash: this.digest(
          quote ?? { selectionIndex: s.selectionIndex },
        ),
        timestamp: a.timestamp,
        taskFingerprint: a.taskFingerprint,
        contextFingerprint: a.contextFingerprint,
        criterionId: s.skill,
        outcome: s.shown ? "demonstrated" : "not_demonstrated",
        assistance: input.revealed
          ? "worked_solution"
          : input.hints
            ? "substantial_hint"
            : input.independent === true
              ? "independent"
              : "unknown",
        fromNode: parent?.nodeId ?? null,
        parentVersion: parent?.version ?? null,
        mode,
      };
      const existing = this.data.checks.find((c) => c.id === key);
      if (existing) requireValid(this.digest(existing) === this.digest(check));
      else additions.push(check);
    }
    this.data.checks.push(...additions);
  }
  profile(id: string, verified: Check[]) {
    const r = this.active.get(id);
    const evidence = verified
      .filter(
        (c) =>
          c.version === r?.version &&
          (!c.fromNode ||
            (this.active.get(c.fromNode)?.version === c.parentVersion &&
              this.active.get(c.fromNode)?.prerequisites.includes(id) &&
              verified.some(
                (p) =>
                  p.version === c.parentVersion &&
                  !p.fromNode &&
                  p.sourceHash === c.sourceHash,
              ))),
      )
      .sort((a, b) => b.timestamp - a.timestamp);
    const criteria = (r?.facets ?? []).map((id) => ({
      id,
      dimension: "conceptual" as const,
      essential: true,
    }));
    const items = criteria.map((c) => projectCriterion(c, evidence));
    const summary = projectDimension("conceptual", criteria, items);
    const reviewDue = items.some(
      (i) =>
        i.lastDemonstratedAt !== undefined &&
        this.now - i.lastDemonstratedAt >= 45 * 86400000,
    );
    return {
      ...summary,
      thinking: thinkingProfile(evidence),
      practice: practicePrompt(
        evidence,
        reviewDue,
        r?.prerequisites.map((p) => this.nodes.get(p)?.name).find(Boolean),
      ),
      reviewDue,
      items,
      lastStudiedAt: evidence[0]?.timestamp ?? null,
      version: r?.version ?? null,
      origin: r?.origin ?? null,
      prerequisites: r?.prerequisites ?? [],
      evidence: evidence.map(
        ({
          id,
          sessionId,
          messageId,
          criterionId,
          timestamp,
          outcome,
          assistance,
          fromNode,
          mode,
          process,
          reviewer,
        }) => ({
          ...(reviewer ? { reviewer } : {}),
          ...(process ? { process } : {}),
          id,
          sessionId,
          messageId,
          criterionId,
          timestamp,
          outcome,
          assistance,
          fromNode,
          mode,
        }),
      ),
    };
  }
}
