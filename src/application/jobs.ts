export interface JobRequest {
  id: string;
  type: JobType;
  idempotencyKey: string;
  /** References and small scheduling parameters only; never transcript text or credentials. */
  payload: Record<string, string | number | boolean | null>;
  priority: number;
  maxAttempts: number;
  availableAt: number;
}

export type JobType = "graph_sync" | "rubric_generation" | "live_assessment" | "historical_assessment"
  | "projection_rebuild" | "deficiency_diagnosis" | "recommendation_generation" | "maintenance" | "historical_discovery";

export type JobStatus = "pending" | "running" | "retry_wait" | "completed" | "failed" | "cancelled";

export type JobFailure = "network" | "rate_limit" | "invalid_model_output" | "permission"
  | "unsupported" | "persistence" | "invalid_input" | "discovery";

export interface JobProgress {
  processed: number;
  cursor?: string;
}

export type HistoricalDiscoveryResult =
  | { outcome: "scanned"; concepts: Readonly<Record<string, { conceptVersion: number; matched: number; deferred: number }>>; reviewed: number; deferred: number; excluded: number }
  | { outcome: "session_missing" | "session_changed" | "concept_changed" | "session_too_large" };

export interface BackgroundJob extends JobRequest {
  status: JobStatus;
  attemptCount: number;
  leaseExpiresAt?: number;
  progress?: JobProgress;
  lastError?: JobFailure | "interrupted";
  discoveryResult?: HistoricalDiscoveryResult;
  createdAt: number;
  updatedAt: number;
}

/** The attempt number fences off stale workers after expiry or reassignment. */
export interface JobLease {
  id: string;
  attemptCount: number;
}

export interface JobClaim {
  job: BackgroundJob;
  lease: JobLease;
}

export interface JobStore {
  enqueueJob(request: JobRequest): Promise<BackgroundJob>;
  getJob(id: string): Promise<BackgroundJob | null>;
  claimJob(leaseMs: number, type?: JobType): Promise<JobClaim | null>;
  checkpointJob(lease: JobLease, progress: JobProgress, leaseMs: number): Promise<boolean>;
  completeJob(lease: JobLease): Promise<boolean>;
  completeHistoricalDiscovery(lease: JobLease, result: HistoricalDiscoveryResult): Promise<boolean>;
  completeHistoricalDiscoveryBatch(lease: JobLease, results: readonly HistoricalDiscoveryResult[]): Promise<boolean>;
  failJob(lease: JobLease, error: JobFailure, retryAt?: number): Promise<boolean>;
  cancelJob(id: string): Promise<boolean>;
}
