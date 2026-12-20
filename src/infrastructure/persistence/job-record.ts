import type { BackgroundJob, HistoricalDiscoveryResult, JobFailure, JobProgress, JobRequest } from "../../application/jobs";

const jobTypes = ["graph_sync", "rubric_generation", "live_assessment", "historical_assessment",
  "projection_rebuild", "deficiency_diagnosis", "recommendation_generation", "maintenance", "historical_discovery"];
const jobStatuses = ["pending", "running", "retry_wait", "completed", "failed", "cancelled"];
const jobFailures = ["network", "rate_limit", "invalid_model_output", "permission", "unsupported", "persistence", "invalid_input", "discovery"];
const identifierPattern = /^[^\u0000-\u001f]{1,512}$/u;

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && identifierPattern.test(value);
}

export function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isJobRequest(value: unknown): value is JobRequest {
  if (!isObject(value) || !isObject(value.payload)) return false;
  const prototype: unknown = Object.getPrototypeOf(value.payload);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const metadata = Object.entries(value.payload);
  return isIdentifier(value.id) && isIdentifier(value.idempotencyKey)
    && typeof value.type === "string" && jobTypes.includes(value.type)
    && Number.isSafeInteger(value.priority) && isCount(value.availableAt)
    && isCount(value.maxAttempts) && value.maxAttempts > 0
    && metadata.length <= 32 && metadata.every(([key, item]) => isIdentifier(key)
      && (item === null || typeof item === "boolean" || Number.isFinite(item)
        || (typeof item === "string" && item.length <= 512)));
}

export function isJobProgress(value: unknown): value is JobProgress {
  return isObject(value) && isCount(value.processed) && (value.cursor === undefined || isIdentifier(value.cursor));
}

export function isJobFailure(value: unknown): value is JobFailure {
  return typeof value === "string" && jobFailures.includes(value);
}

export function isDiscoveryResult(value: unknown): value is HistoricalDiscoveryResult {
  if (!isObject(value)) return false;
  if (value.outcome === "scanned") {
    const { concepts, reviewed, deferred, excluded } = value;
    if (Object.keys(value).length !== 5 || !isCount(reviewed) || !isCount(deferred) || !isCount(excluded) || !isObject(concepts)) return false;
    return Object.entries(concepts).every(([id, item]) => isIdentifier(id) && isObject(item) &&
      Object.keys(item).length === 3 && isCount(item.conceptVersion) && item.conceptVersion > 0 &&
      isCount(item.matched) && isCount(item.deferred));
  }
  return Object.keys(value).length === 1 && (value.outcome === "session_missing" || value.outcome === "session_changed" ||
    value.outcome === "session_too_large");
}

export function isJobRecord(value: unknown): value is BackgroundJob {
  if (!isObject(value) || !isJobRequest(value)) return false;
  const { status, leaseExpiresAt, attemptCount, maxAttempts, progress, lastError, createdAt, updatedAt } = value;
  return typeof status === "string" && jobStatuses.includes(status)
    && isCount(attemptCount) && attemptCount <= maxAttempts
    && (status === "running" ? attemptCount > 0 && isCount(leaseExpiresAt) : leaseExpiresAt === undefined)
    && ((status !== "pending" && status !== "retry_wait") || attemptCount < maxAttempts)
    && (status !== "retry_wait" || attemptCount > 0)
    && (progress === undefined || (attemptCount > 0 && isJobProgress(progress)))
    && (value.type === "historical_discovery" && status === "completed"
      ? isDiscoveryResult(value.discoveryResult) : value.discoveryResult === undefined)
    && (lastError === undefined || lastError === "interrupted" || isJobFailure(lastError))
    && isCount(createdAt) && isCount(updatedAt) && updatedAt >= createdAt;
}
