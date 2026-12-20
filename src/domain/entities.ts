import type { KnowledgeDimension } from "./mastery";

export type EntityKind = "node" | "relationship" | "conceptual_group" | "topic_schema";
export type EntityOrigin = "host" | "tutor_inferred" | "model_inferred" | "user";
export interface AssessableEntity {
  id: string; kind: EntityKind; hostId?: string; title: string; description: string;
  topicId?: string; aliases?: string[]; contentHash: string; version: number; origin: EntityOrigin;
  createdAt: number; updatedAt: number; archivedAt?: number;
}
export interface RubricItem {
  id: string; dimension: KnowledgeDimension; criterion: string; essential: boolean;
  acceptableEvidence: string[]; insufficientEvidence: string[]; applicableContexts: string[];
}
export interface Rubric {
  id: string; entityId: string; version: number; origin: "automatic" | "tutor" | "user";
  entityVersion: number; items: RubricItem[]; status: "draft" | "active" | "superseded"; createdAt: number;
}
export function stableEntityId(kind: EntityKind, hostId: string): string {
  if (!hostId.trim()) throw new Error("Host entity identifier must not be empty");
  return `${kind}:${hostId}`;
}
export function validateRubric(rubric: Rubric): string[] {
  const errors: string[] = [];
  if (!rubric.items.length) errors.push("Rubric must contain at least one observable criterion");
  const seen = new Set<string>();
  for (const item of rubric.items) {
    if (!item.criterion.trim() || item.criterion.length > 500) errors.push(`Invalid criterion text: ${item.id}`);
    if (seen.has(item.id)) errors.push(`Duplicate criterion identifier: ${item.id}`);
    seen.add(item.id);
    if (item.acceptableEvidence.length === 0) errors.push(`Criterion ${item.id} requires acceptable evidence examples`);
  }
  return errors;
}
