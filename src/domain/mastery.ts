export type KnowledgeDimension = "factual" | "conceptual" | "procedural" | "relational" | "higher_order" | "transfer";
export type Outcome = "demonstrated" | "partial" | "contradicted" | "not_demonstrated" | "indeterminate";
export type Assistance = "independent" | "minor_prompt" | "substantial_hint" | "worked_solution" | "unknown";
export type Level = "unassessed" | "not_demonstrated" | "partial" | "competent" | "advanced";
export type Confidence = "insufficient" | "limited" | "moderate" | "strong";

export interface Criterion { id: string; dimension: KnowledgeDimension; essential: boolean }
export interface Observation {
  id: string; criterionId: string; outcome: Outcome; assistance: Assistance;
  timestamp: number; taskFingerprint: string; contextFingerprint: string;
}
export interface CriterionProjection { criterionId: string; level: Level; confidence: Confidence; evidenceIds: string[]; lastDemonstratedAt?: number }
export interface DimensionProjection {
  dimension: KnowledgeDimension; level: Level; confidence: Confidence;
  assessedCriteria: number; applicableCriteria: number; unresolvedCriteria: string[];
}

const independent = (o: Observation): boolean => o.assistance === "independent" || o.assistance === "minor_prompt";

export function projectCriterion(criterion: Criterion, observations: Observation[]): CriterionProjection {
  const eligible = observations.filter(o => o.criterionId === criterion.id && o.outcome !== "indeterminate");
  const unique = new Map<string, Observation>();
  for (const item of eligible) {
    const key = `${item.taskFingerprint}\0${item.contextFingerprint}`;
    const prior = unique.get(key);
    if (!prior || item.timestamp > prior.timestamp) unique.set(key, item);
  }
  const rows = [...unique.values()].sort((a, b) => a.timestamp - b.timestamp);
  if (!rows.length) return { criterionId: criterion.id, level: "unassessed", confidence: "insufficient", evidenceIds: [] };
  const latest = rows.at(-1)!;
  const latestIndependentSuccess = [...rows].reverse().find(o => independent(o) && o.outcome === "demonstrated");
  const afterSuccess = latestIndependentSuccess ? rows.filter(o => o.timestamp > latestIndependentSuccess.timestamp) : rows;
  const unresolvedFailure = afterSuccess.some(o => o.outcome === "contradicted" || o.outcome === "not_demonstrated");
  let level: Level;
  if (unresolvedFailure || (!latestIndependentSuccess && rows.some(o => o.outcome === "contradicted" || o.outcome === "not_demonstrated"))) level = "not_demonstrated";
  else if (latest.outcome === "partial" || !independent(latest)) level = "partial";
  else if (latestIndependentSuccess) level = rows.filter(o => independent(o) && o.outcome === "demonstrated").length >= 2 ? "advanced" : "competent";
  else level = "partial";
  const distinctTasks = new Set(rows.filter(independent).map(o => o.taskFingerprint)).size;
  const confidence: Confidence = rows.length >= 3 && distinctTasks >= 2 ? "strong" : rows.length >= 2 ? "moderate" : "limited";
  const result: CriterionProjection = { criterionId: criterion.id, level, confidence, evidenceIds: rows.map(o => o.id) };
  if (latestIndependentSuccess) result.lastDemonstratedAt = latestIndependentSuccess.timestamp;
  return result;
}

const rank: Record<Level, number> = { unassessed: 0, not_demonstrated: 1, partial: 2, competent: 3, advanced: 4 };
export function projectDimension(dimension: KnowledgeDimension, criteria: Criterion[], projections: CriterionProjection[]): DimensionProjection {
  const applicable = criteria.filter(c => c.dimension === dimension);
  const byId = new Map(projections.map(p => [p.criterionId, p]));
  const states = applicable.map(c => byId.get(c.id)).filter((p): p is CriterionProjection => p !== undefined);
  const essentials = applicable.filter(c => c.essential).map(c => byId.get(c.id));
  const unresolvedCriteria = applicable.filter(c => {
    const state = byId.get(c.id); return !state || state.level === "not_demonstrated" || state.level === "unassessed" || state.level === "partial";
  }).map(c => c.id);
  const assessed = states.filter(p => p.level !== "unassessed");
  let level: Level = "unassessed";
  if (assessed.length) {
    const failedEssential = essentials.some(p => p?.level === "not_demonstrated");
    const missingEssential = essentials.some(p => !p || p.level === "unassessed");
    if (failedEssential) level = "not_demonstrated";
    else if (missingEssential) level = "partial";
    else if (assessed.some(p => p.level === "partial" || p.level === "not_demonstrated")) level = "partial";
    else level = assessed.reduce((min, p) => rank[p.level] < rank[min] ? p.level : min, "advanced" as Level);
  }
  const confidence: Confidence = !assessed.length ? "insufficient" : assessed.some(p => p.confidence === "insufficient" || p.confidence === "limited") ? "limited" : assessed.every(p => p.confidence === "strong") ? "strong" : "moderate";
  return { dimension, level, confidence, assessedCriteria: assessed.length, applicableCriteria: applicable.length, unresolvedCriteria };
}
