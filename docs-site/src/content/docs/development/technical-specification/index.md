---
title: Technical implementation specification
description: Full architecture and assessment design specification, including unimplemented plans.
---

# LearnHarness Mastery — Technical Implementation Specification

## 1. Project objective

Develop a standalone, local-first LearnHarness community plugin for assessing knowledge, diagnosing learning deficiencies and recommending efficient learning interventions.

The plugin should be informed by Justin Sung's learning methodology, particularly higher-order learning, relational understanding, schema formation, deep encoding, interleaved retrieval and self-regulated learning.

The fundamental objective is to maximise durable, interconnected and transferable understanding per unit of learner effort.

Build the plugin from scratch. Do not fork the existing Mastery plugin or inherit its scoring architecture.

The system must distinguish between:

- Knowledge demonstrated by the learner.
- Knowledge retained over time.
- Knowledge applicable in unfamiliar contexts.
- Relationships understood between concepts.
- Confidence in the available assessment evidence.
- Knowledge for which insufficient evidence exists.

The plugin must be usable with ordinary LearnHarness teaching sessions and established workspaces containing substantial historical learning activity.

---

## 2. Preliminary investigation and host integration

Investigate:

- https://github.com/amosblomqvist/learnharness
- https://github.com/ssyeu/Learning-Harness-Mastery-Plugin
- Current LearnHarness plugin documentation and examples.
- Relevant primary materials from Justin Sung and iCanStudy.
- Relevant educational research concerning retrieval, transfer, knowledge organisation, formative assessment and metacognition.

Inspect the actual LearnHarness source code and determine:

- Plugin discovery and loading mechanisms.
- Manifest requirements.
- Runtime environment.
- Supported JavaScript and TypeScript compilation targets.
- Plugin lifecycle events.
- Plugin permissions.
- Graph access methods.
- Node and edge identifiers.
- Session enumeration and retrieval.
- Message and tool-call formats.
- Message timestamps.
- Question and grading metadata.
- Tutor tool registration.
- Background model invocation.
- Model configuration and permissions.
- UI extension mechanisms.
- Plugin data directories.
- Application shutdown and cancellation behaviour.

Create `docs/host-integration.md` containing a capability matrix.

For every required capability, identify:

- Whether it is supported.
- The relevant API or source location.
- Its stability and limitations.
- The proposed implementation.
- A fallback where necessary.

Do not invent host APIs. The interfaces specified below are internal abstractions, not assertions about the LearnHarness API.

### 2.1 Host adapter

Isolate all LearnHarness-specific integration behind an adapter.

```typescript
interface LearningHostAdapter {
  getCapabilities(): Promise<HostCapabilities>;

  listGraphEntities(
    options: GraphQuery
  ): AsyncIterable<HostGraphEntity>;

  listSessions(
    options: SessionQuery
  ): AsyncIterable<SessionSummary>;

  getSession(
    sessionId: string
  ): Promise<HostSession>;

  getMessage(
    sessionId: string,
    messageId: string
  ): Promise<HostMessage | null>;

  invokeModel(
    request: ModelRequest,
    signal?: AbortSignal
  ): Promise<ModelResponse>;

  registerTutorTools(
    tools: TutorToolDefinition[]
  ): Disposable;

  subscribe(
    event: SupportedHostEvent,
    handler: HostEventHandler
  ): Disposable;

  getDataDirectory(): string;
}
```

Adapt this interface to actual host capabilities.

Unsupported methods must be explicitly represented through capability flags or typed unsupported-operation errors.

Domain services must not import LearnHarness internals directly.

Provide a mock host adapter for deterministic integration tests.

---

## 3. Repository architecture

Use TypeScript with strict compiler settings where supported.

Suggested structure:

```text
learnharness-mastery/
├── src/
│   ├── index.ts
│   ├── host/
│   │   ├── adapter.ts
│   │   ├── capabilities.ts
│   │   ├── learnharness.ts
│   │   └── events.ts
│   ├── domain/
│   │   ├── entities.ts
│   │   ├── rubrics.ts
│   │   ├── evidence.ts
│   │   ├── mastery.ts
│   │   ├── deficiencies.ts
│   │   ├── retention.ts
│   │   └── interventions.ts
│   ├── application/
│   │   ├── assessment/
│   │   ├── backfill/
│   │   ├── graph-sync/
│   │   ├── rubric-generation/
│   │   ├── mastery-projection/
│   │   ├── scheduling/
│   │   └── recommendations/
│   ├── infrastructure/
│   │   ├── persistence/
│   │   ├── migrations/
│   │   ├── jobs/
│   │   ├── models/
│   │   ├── logging/
│   │   └── validation/
│   ├── tutor/
│   │   ├── tools/
│   │   └── instructions.ts
│   ├── prompts/
│   ├── ui/
│   │   ├── components/
│   │   ├── views/
│   │   ├── hooks/
│   │   └── styles/
│   └── config/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── fixtures/
│   ├── host/
│   ├── security/
│   ├── performance/
│   └── evaluation/
├── docs/
│   ├── architecture/
│   ├── methodology/
│   └── decisions/
├── scripts/
├── dist/
├── README.md
├── AGENTS.md
├── ROADMAP.md
├── CHANGELOG.md
├── package.json
└── tsconfig.json
```

Treat this structure as a proposed architectural boundary, not a requirement to create unnecessary empty files.

Use dependency inversion:

- Domain logic must be independent of persistence and host APIs.
- Application services orchestrate domain operations.
- Infrastructure implements persistence, model invocation and job processing.
- UI consumes application-level query and command interfaces.
- Tutor tools delegate to the same application services as the UI.

Do not duplicate business logic between tutor tools, background jobs and interface handlers.

---

## 4. Knowledge representation

### 4.1 Assessable entities

Represent nodes, relationships, conceptual groups and topic schemas using a common assessable entity abstraction.

```typescript
type EntityKind =
  | "node"
  | "relationship"
  | "conceptual_group"
  | "topic_schema";

interface AssessableEntity {
  id: string;
  kind: EntityKind;
  hostId?: string;
  title: string;
  description: string;
  topicId: string;
  contentHash: string;
  version: number;
  origin: EntityOrigin;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
}
```

Entity origins should distinguish:

- Host-provided entities.
- Tutor-inferred entities.
- Background-model-inferred entities.
- User-created entities.

Maintain stable internal identifiers.

Do not use node titles as primary keys.

### 4.2 Relationships

```typescript
type RelationshipType =
  | "prerequisite"
  | "causal"
  | "comparative"
  | "compositional"
  | "hierarchical"
  | "procedural"
  | "functional"
  | "contrasting"
  | "conditional"
  | "associative";

interface KnowledgeRelationship {
  entityId: string;
  sourceEntityId: string;
  targetEntityId: string;
  type: RelationshipType;
  direction: "directed" | "undirected";
  description: string;
  origin: EntityOrigin;
  status: "proposed" | "accepted" | "rejected";
}
```

Only prerequisite relationships must form a directed acyclic graph.

Other relationship types may legitimately contain cycles.

Validate:

- Referenced entities exist.
- Self-relationships are meaningful or rejected.
- Duplicate equivalent relationships are prevented.
- Undirected relationships have canonical endpoint ordering.
- Prerequisite cycles are rejected.

Do not automatically interpret every host graph edge as a prerequisite.

Relationship inference must be conservative. Proposed relationships should not become unquestioned factual assertions.

### 4.3 Conceptual groups

Conceptual groups represent meaningful clusters of related concepts.

```typescript
interface ConceptualGroup {
  entityId: string;
  memberEntityIds: string[];
  organisingPrinciple: string;
  parentGroupIds: string[];
  origin: EntityOrigin;
}
```

Allow overlapping membership because concepts may belong to multiple schemas.

Do not force the entire knowledge graph into a single tree.

Assess whether the learner understands:

- Why concepts belong together.
- Their relative significance.
- Relationships within the group.
- Relationships to other groups.
- Conditions under which the grouping is useful.

### 4.4 Graph synchronisation

On plugin startup:

1. Enumerate available host graph entities.
2. Compare stable identifiers and content hashes.
3. Insert newly discovered entities.
4. Update modified entities.
5. Archive entities no longer present.
6. Queue missing rubric generation.
7. Update affected topic projections.

Use incremental graph events where supported.

If events are unavailable, perform bounded reconciliation on startup and relevant lifecycle events.

When a node changes:

- Preserve its identity if the host identifier remains stable.
- Increment its version.
- Determine whether the semantic change invalidates existing rubrics.
- Flag potentially incompatible historical evidence for review.
- Do not automatically discard evidence following cosmetic changes.

When a node is deleted, archive the plugin entity rather than silently deleting its assessment history.

---

## 5. Persistence architecture

Prefer SQLite if compatible with the LearnHarness runtime and plugin packaging.

Investigate native module restrictions, platform compatibility and whether the runtime provides an appropriate SQLite implementation.

Do not introduce an external database service.

If SQLite is unavailable, implement a storage adapter with equivalent durability, migration and indexing guarantees.

### 5.1 Storage principles

Use an evidence-led architecture.

Original assessment records are authoritative. Derived mastery profiles, topic summaries and recommendations are rebuildable projections.

Maintain an append-oriented evidence history with explicit supersession, invalidation and deletion mechanisms.

Do not overwrite historical assessment outcomes merely because a new model produces a different judgement.

### 5.2 Database schema

Implement the following logical tables, adapting types and constraints to the selected persistence technology.

| Table | Purpose |
|---|---|
| `entities` | Assessable nodes, relationships and groups |
| `relationships` | Typed graph relationships |
| `group_members` | Conceptual-group membership |
| `rubrics` | Versioned assessment rubrics |
| `rubric_items` | Observable assessment criteria |
| `source_messages` | References and hashes for learner responses |
| `assessment_attempts` | Model assessment executions |
| `evidence_records` | Validated observations of learner knowledge |
| `evidence_targets` | Entities and criteria assessed by evidence |
| `mastery_profiles` | Derived mastery projections |
| `retention_states` | Derived retention estimates |
| `deficiencies` | Current and historical diagnostic findings |
| `recommendations` | Generated learning interventions |
| `jobs` | Persistent background processing queue |
| `job_attempts` | Job execution and failure history |
| `session_index` | Historical session processing state |
| `model_usage` | Model execution and usage accounting |
| `settings` | Versioned plugin configuration |
| `schema_migrations` | Database migration history |

### 5.3 Indexes

At minimum, index:

- Entity host identifiers.
- Entity topic and kind.
- Relationship endpoints.
- Rubric entity and version.
- Session and message identifiers.
- Evidence entity, criterion and timestamp.
- Evidence source-message identifiers.
- Assessment status.
- Job status and scheduled execution time.
- Session processing cursors.
- Recommendation status and priority.

Use composite indexes aligned with actual query patterns.

### 5.4 Transactions

Evidence insertion and affected projection invalidation must occur atomically.

For example:

```text
BEGIN TRANSACTION
  Insert assessment attempt
  Insert validated evidence
  Insert evidence targets
  Mark affected mastery projections dirty
  Update session processing state
  Mark assessment job completed
COMMIT
```

If any operation fails, roll back the entire transaction.

Enable foreign-key enforcement where supported.

Use appropriate concurrency controls and busy timeouts.

### 5.5 Migrations

Implement ordered, transactional migrations. The JSON snapshot prototype loads v1 entity snapshots without writing on open. Its first successful mutation commits the v2 entity-and-job snapshot by atomic replacement, retaining the previous valid primary as a recovery backup. Broader record migrations remain planned.

Requirements:

- Explicit schema version.
- Forward migrations.
- Backup before destructive migrations.
- Migration failure recovery.
- Tests using older database fixtures.
- No silent data loss.
- Clear incompatibility errors.

### 5.6 Privacy

Store references and hashes instead of complete conversation transcripts wherever possible.

If source excerpts are necessary for evidence inspection, minimise duplication and document what is retained.

Support:

- Export.
- Deletion of individual evidence.
- Deletion of topic assessment data.
- Deletion of retrospective evidence.
- Complete plugin data reset.

Deletion must propagate to derived projections.

---

## 6. Rubric generation

### 6.1 Rubric structure

Rubrics define observable demonstrations of knowledge.

```typescript
type KnowledgeDimension =
  | "factual"
  | "conceptual"
  | "procedural"
  | "relational"
  | "higher_order"
  | "transfer";

interface Rubric {
  id: string;
  entityId: string;
  version: number;
  origin: "automatic" | "tutor" | "user";
  entityVersion: number;
  items: RubricItem[];
  status: "draft" | "active" | "superseded";
  createdAt: number;
}

interface RubricItem {
  id: string;
  dimension: KnowledgeDimension;
  criterion: string;
  essential: boolean;
  acceptableEvidence: string[];
  insufficientEvidence: string[];
  applicableContexts: string[];
}
```

Do not require every knowledge dimension for every entity.

A factual definition may have only a small rubric. A complex conceptual group may require multiple relational and higher-order criteria.

### 6.2 Generation pipeline

```text
Discover entity
    ↓
Determine knowledge type
    ↓
Retrieve relevant graph context
    ↓
Generate candidate rubric
    ↓
Validate structured output
    ↓
Check redundancy and applicability
    ↓
Persist draft rubric
```

Provide the model with:

- Entity statement.
- Relevant neighbouring concepts.
- Relationship information.
- Topic context.
- Learning objectives, if configured.
- Existing rubric, if applicable.

Do not provide the entire workspace graph.

Generate rubrics in configurable batches.

### 6.3 Rubric validation

Reject:

- Empty or excessively vague criteria.
- Duplicate criteria.
- Criteria unrelated to the entity.
- Unobservable claims such as "understands the topic well".
- Instructions masquerading as rubric content.
- Invalid dimensions.
- Invalid references.

Use deterministic schema validation followed by bounded semantic validation where necessary.

### 6.4 Versioning

Never silently replace a user-defined rubric.

When a rubric changes:

- Create a new version.
- Preserve previous versions.
- Map unchanged criteria using stable identifiers or explicit mappings.
- Mark materially changed criteria for reassessment.
- Reuse compatible evidence only when justified.

Do not reset all historical knowledge merely because one criterion changes.

---

## 7. Evidence model

### 7.1 Evidence representation

```typescript
type EvidenceOutcome =
  | "demonstrated"
  | "partial"
  | "contradicted"
  | "not_demonstrated"
  | "indeterminate";

type AssistanceLevel =
  | "independent"
  | "minor_prompt"
  | "substantial_hint"
  | "worked_solution"
  | "unknown";

interface EvidenceRecord {
  id: string;
  sessionId: string;
  messageId: string;
  sourceHash: string;
  originalTimestamp: number;
  assessedAt: number;
  origin: "live" | "retrospective" | "manual";
  taskFingerprint: string;
  contextFingerprint: string;
  assistance: AssistanceLevel;
  assessmentAttemptId: string;
  status: "active" | "superseded" | "invalidated";
  targets: EvidenceTarget[];
}

interface EvidenceTarget {
  entityId: string;
  rubricId: string;
  rubricItemId: string;
  dimension: KnowledgeDimension;
  outcome: EvidenceOutcome;
  excerpts: EvidenceExcerpt[];
  reasoning: string;
  assessmentUncertainty:
    | "low"
    | "moderate"
    | "high";
}
```

Model-reported uncertainty is advisory. It must not be treated as a calibrated probability.

### 7.2 Outcome semantics

Distinguish carefully:

- `demonstrated`: the response positively demonstrates the criterion.
- `partial`: the response demonstrates some but not all of the criterion.
- `contradicted`: the response contains a relevant error or misconception.
- `not_demonstrated`: the learner attempted the criterion but failed to demonstrate it.
- `indeterminate`: the available response does not support a defensible assessment.

An answer that does not mention a concept is not automatically negative evidence for that concept.

Only record negative evidence when the task actually elicited the relevant knowledge.

### 7.3 Evidence validation

For every proposed evidence target:

1. Resolve the original saved message.
2. Verify the message belongs to the learner.
3. Verify the original timestamp.
4. Verify source content hash.
5. Verify entity and rubric references.
6. Verify quoted excerpts against the original response.
7. Validate assessment conditions.
8. Check whether the question elicited the criterion.
9. Detect duplicated evidence.
10. Persist only eligible observations.

Normalise text conservatively when matching excerpts.

Do not accept paraphrases as literal quotations.

Where the learner provides code, mathematics or structured responses, preserve the relevant source spans.

The experimental native proposal gate requires a separately reviewed set of elicited criteria for the exact session, task prompt, and tool occurrence. A rubric entry by itself does not prove elicitation; a model cannot supply its own criterion scope. With no matching reviewed scope, defer. The gate checks every target against the approved entity, rubric ID, rubric version, and item ID. It rejects the whole proposal if any target or citation fails validation.

`resolveReviewedTaskScope` accepts the adapter-projected session, selected submission ID, independently obtained approval (`reviewId`, `sessionId`, `task`, and `criteria`), and a plugin-owned rubric catalog. The approval must match the saved prompt, tool occurrence, and `task.context`. The adapter projects native question details (when present), verified choices in saved display order and the selection mode for choice questions, and the saved mode for practice. These fields describe the task; they are never learner citations. If this context is unavailable or changes, defer even if the prompt and occurrence still match. Each approved reference must resolve uniquely in the exact active rubric version; the dimension comes from the rubric, not the approval or evidence proposal. Missing, malformed, stale, or ambiguous inputs defer the entire scope. The proposal gate accepts only immutable scopes issued by this resolver and carries the approval ID into its provenance-checked result. Resolve anew against the current catalog for each review run; the scope is not a durable approval or evidence row.

The resolver validates the binding, not reviewer identity or the educational judgment. A future trusted review path must establish that the reviewer saw enough task context and approved the cited criteria independently of evidence generation. The projected fields do not reconstruct surrounding lesson materials or prove exactly what the learner saw; defer where those materials are needed but unavailable. No review UI, authorization, approval persistence, or automatic scope assignment is wired into the preview.

Native quotes must match verbatim within one saved learner channel (`text`, `other`, or practice `working`). The gate returns the first exact matching span as UTF-16 offsets (start inclusive, end exclusive), not the quoted text. A selection citation references a selected index in the saved display order, never the option label as a quote or an authored index. Selection alone does not demonstrate the learner's reasoning. These checks establish provenance only: the output retains proposed outcomes and unknown assistance, not persistable evidence. Production of reviewed scopes and semantic interpretation are not wired up.

### 7.4 Independence

Use task fingerprints to identify repeated or substantially equivalent tasks.

Fingerprints should exclude transport metadata, generated tool identifiers and timestamps.

Use a combination of:

- Canonicalised question content.
- Explicit question identifiers where available.
- Relevant assessment context.
- Exact content hashes.
- Optional semantic similarity for near-duplicate detection.

Do not assume that different messages represent independent evidence.

Repeated attempts at the same question may show correction or learning progress but must not be counted as independent demonstrations.

### 7.5 Assistance

Inspect preceding context for:

- Revealed answers.
- Worked solutions.
- Substantial hints.
- Leading questions.
- Tutor-provided reasoning.
- Scaffolding.

Assisted answers can provide useful diagnostic evidence.

However, they must not establish independent competence.

The system cannot reliably detect external assistance. Document this limitation.

The experimental assistance-review gate checks a proposed `minor_prompt`, `substantial_hint`, or `worked_solution` against the exact saved submission identity and bound task. It accepts citations only from unambiguous tutor text earlier in saved message order. It returns provenance and the proposed level, not a transcript excerpt or a semantic judgment. Text omitted by the adapter is not reviewable, and missing support or a claim of independence leaves assistance `unknown`. Semantic review of how the cited text applies to the task, affirmative conditions for independence, and pipeline integration are still pending.

---

## 8. Assessment pipeline

Implement a staged pipeline.

```text
Learner interaction
    ↓
Source extraction
    ↓
Eligibility classification
    ↓
Candidate entity retrieval
    ↓
Rubric retrieval
    ↓
Structured model assessment
    ↓
Deterministic validation
    ↓
Evidence persistence
    ↓
Mastery projection update
    ↓
Deficiency and retention update
    ↓
Recommendation invalidation
```

### 8.1 Source extraction

Construct an assessment context containing:

- Original learner response.
- Relevant preceding question.
- Necessary preceding instructional context.
- Available grading metadata.
- Relevant hints or solutions.
- Existing entity references.

Avoid including irrelevant conversation history.

Use explicit source boundaries to distinguish tutor content from learner content.

### 8.2 Eligibility classification

Classify interactions into categories such as:

- Independent answer.
- Assisted answer.
- Learner explanation.
- Problem-solving attempt.
- Learner question.
- Self-report.
- Administrative message.
- Tutor-generated content.
- Insufficient context.

Only potentially assessable interactions proceed to substantive assessment.

Use deterministic rules where reliable and a cheap model for ambiguous cases.

### 8.3 Candidate retrieval

Retrieve relevant entities before invoking the assessment model.

Use:

- Session topic.
- Explicit node references.
- Keyword matching.
- Graph neighbourhoods.
- Existing rubric terminology.
- Optional local semantic retrieval.

Do not send every node to the model.

Retrieve a bounded candidate set and expand it when the answer clearly demonstrates additional relationships.

Support multi-entity assessment in a single model call.

### 8.4 Structured assessment request

Require structured output resembling:

```json
{
  "sourceMessageId": "message-id",
  "assistance": "independent",
  "assessments": [
    {
      "entityId": "entity-id",
      "rubricItemId": "criterion-id",
      "outcome": "demonstrated",
      "excerpts": [
        {
          "text": "Exact learner response excerpt"
        }
      ],
      "reasoning": "Why the excerpt satisfies the criterion",
      "uncertainty": "low"
    }
  ],
  "possibleDeficiencies": [],
  "requiresFurtherAssessment": false
}
```

Validate all output using JSON Schema, Zod or an equivalent runtime validation mechanism.

Do not permit arbitrary model-generated entity identifiers.

### 8.5 Assessment instructions

The model must:

- Assess only the learner's demonstrated knowledge.
- Evaluate each relevant criterion independently.
- Avoid rewarding verbosity or confidence.
- Distinguish correctness from sophistication.
- Distinguish partial understanding from misconception.
- Avoid treating omitted information as incorrect unless elicited.
- Recognise valid alternative explanations and methods.
- Quote supporting evidence.
- Abstain when evidence is ambiguous.

The model must not directly assign final mastery scores.

### 8.6 Assessment reliability

Use one shared assessment service for:

- Tutor-initiated assessment.
- Automatic live assessment.
- Historical backfill.
- Manual reassessment.

Do not implement separate scoring rules for each pathway.

When the model output is invalid:

- Reject the entire invalid result or invalid targets according to explicit transaction semantics.
- Retry a bounded number of times.
- Preserve failure diagnostics.
- Do not fabricate fallback assessments.

---

## 9. Mastery estimation

### 9.1 Separate dimensions

Maintain independent mastery projections for applicable knowledge dimensions.

```typescript
type DemonstratedLevel =
  | "unassessed"
  | "not_demonstrated"
  | "partial"
  | "competent"
  | "advanced";

type EvidenceConfidence =
  | "insufficient"
  | "limited"
  | "moderate"
  | "strong";

interface DimensionProfile {
  dimension: KnowledgeDimension;
  demonstratedLevel: DemonstratedLevel;
  evidenceConfidence: EvidenceConfidence;
  assessedCriteria: number;
  applicableCriteria: number;
  unresolvedDeficiencies: string[];
  lastDemonstratedAt?: number;
  evidenceIds: string[];
}
```

Do not represent unassessed knowledge as zero mastery.

### 9.2 Criterion projection

For each rubric criterion, derive:

- Latest independent demonstration.
- Latest contradiction.
- Latest partial demonstration.
- Number of distinct assessment contexts.
- Diversity of tasks.
- Whether previous deficiencies have been repaired.
- Evidence recency.
- Evidence eligibility.

Use deterministic aggregation.

Suggested initial rules:

- No eligible evidence: unassessed.
- Only failed elicitation or contradiction: not demonstrated.
- Partial or materially assisted evidence: partial.
- Valid independent demonstration: competent.
- Strong evidence across meaningfully varied contexts or demanding applications: advanced.

These rules must be criterion-sensitive.

A simple factual criterion should not require artificial transfer exercises to reach its highest appropriate level.

### 9.3 Confidence

Confidence concerns the sufficiency and reliability of evidence, not the learner's self-confidence.

A single excellent answer may establish competent or advanced demonstrated understanding while leaving assessment confidence limited.

Confidence should increase with:

- Independent observations.
- Distinct tasks.
- Different contexts.
- Consistent performance.
- Explicit elicitation.
- Evidence quality.

Confidence should decrease or remain limited when:

- Evidence is ambiguous.
- Tasks are substantially duplicated.
- Assistance is substantial.
- Assessment models disagree.
- Important criteria remain unassessed.

Implement explicit, configurable ordinal confidence rules.

Do not invent statistical probabilities without calibration.

### 9.4 Contradictory evidence

Do not simply average correct and incorrect answers.

When new evidence contradicts previously demonstrated understanding:

- Preserve both records.
- Identify the affected criterion.
- Determine whether the contradiction concerns a misconception, retrieval failure or contextual limitation.
- Mark the deficiency unresolved.
- Recommend targeted reassessment.

A later correct answer may repair a deficiency when it actually addresses the same issue.

### 9.5 Dimension aggregation

Aggregate criterion states into dimension profiles.

Do not allow many trivial successful criteria to conceal failure on an essential criterion.

For example:

- Essential criteria unassessed: dimension remains incompletely assessed.
- Essential criteria contradicted: expose the deficiency prominently.
- Essential criteria demonstrated: competent understanding may be established.
- Strong, varied evidence across essential criteria: advanced understanding may be established.

Non-essential criteria contribute supplementary evidence.

Expose coverage separately from demonstrated understanding.

### 9.6 Topic aggregation

Topic summaries should report distributions rather than relying exclusively on arithmetic means.

Display:

- Assessed versus unassessed entities.
- Distribution of demonstrated levels.
- Important unresolved deficiencies.
- Relationship assessment coverage.
- Retention concerns.
- Assessment confidence distribution.

If a single topic indicator is provided, explain its derivation and limitations.

### 9.7 Rebuildable projections

Store the projection algorithm version.

Provide a command to rebuild all mastery profiles from evidence.

When the algorithm changes:

- Retain historical evidence.
- Recompute affected projections.
- Avoid unnecessary model reassessment.
- Record the new projection version.

---

## 10. Retention modelling

### 10.1 Separate retention from understanding

Maintain demonstrated understanding independently of estimated retention.

A learner who demonstrated advanced understanding three months ago should not automatically become a novice because no recent assessment exists.

Instead, expose:

- Previously demonstrated understanding.
- Time since verification.
- Current retention uncertainty.
- Recommended verification activity.

### 10.2 Retention state

```typescript
interface RetentionState {
  entityId: string;
  rubricItemId: string;
  lastIndependentRetrievalAt?: number;
  lastSuccessfulRetrievalAt?: number;
  successfulDelayedRetrievals: number;
  failedDelayedRetrievals: number;
  suggestedReviewAt?: number;
  schedulerVersion: string;
  retentionStatus:
    | "unknown"
    | "recently_verified"
    | "verification_due"
    | "retrieval_difficulty";
}
```

### 10.3 Initial scheduler

Implement a conservative deterministic scheduler first.

Use configurable review intervals informed by:

- Knowledge type.
- Previous delayed retrieval success.
- Retrieval failure.
- Assistance.
- Importance.
- Upcoming examinations.

Successful delayed retrieval may increase the next interval.

Retrieval failure may shorten it.

Avoid increasing intervals simply because the learner repeatedly answers questions in the same session.

A conceptual review should involve explanation, comparison or application when appropriate, rather than merely repeating a definition.

### 10.4 Advanced scheduling

Investigate FSRS and other established models.

If implemented:

- Use a maintained, compatible implementation.
- Respect its assumptions.
- Map assessment outcomes to scheduler grades explicitly.
- Document where mapping is uncertain.
- Keep scheduling state independent from mastery state.
- Allow scheduler replacement.

Do not claim that a flashcard retention model accurately estimates complex conceptual knowledge without validation.

---

## 11. Knowledge deficiency diagnosis

### 11.1 Diagnostic representation

```typescript
type DeficiencyType =
  | "missing_knowledge"
  | "retrieval_failure"
  | "misconception"
  | "fragmented_schema"
  | "weak_relationship"
  | "missing_prerequisite"
  | "procedural_error"
  | "poor_transfer"
  | "scaffolding_dependence"
  | "insufficient_fluency"
  | "insufficient_evidence";

interface KnowledgeDeficiency {
  id: string;
  entityIds: string[];
  rubricItemIds: string[];
  type: DeficiencyType;
  description: string;
  evidenceIds: string[];
  severity: "minor" | "material" | "critical";
  diagnosticConfidence:
    | "tentative"
    | "supported"
    | "strongly_supported";
  status:
    | "suspected"
    | "confirmed"
    | "addressed"
    | "dismissed";
  createdAt: number;
  updatedAt: number;
}
```

### 11.2 Diagnosis pipeline

Generate candidate deficiencies from assessment observations.

Validate that every diagnosis references supporting evidence.

Do not infer the psychological cause of an incorrect answer with unwarranted certainty.

For example:

- A wrong answer may indicate missing knowledge, a misconception, misreading or retrieval difficulty.
- One failed transfer task does not necessarily establish a general inability to transfer knowledge.
- Missing evidence is not a confirmed deficiency.

Use diagnostic follow-up questions when different explanations imply materially different interventions.

### 11.3 Deficiency lifecycle

```text
Suspected
    ↓
Targeted diagnostic assessment
    ↓
Confirmed or dismissed
    ↓
Recommended intervention
    ↓
Independent verification
    ↓
Addressed or still unresolved
```

Do not mark deficiencies addressed merely because the learner completed a teaching activity.

Require relevant evidence of improvement.

### 11.4 Intervention mapping

Maintain an explicit intervention registry.

| Deficiency | Preferred interventions |
|---|---|
| Missing knowledge | Targeted instruction and acquisition |
| Retrieval failure | Spaced retrieval |
| Misconception | Contrastive reasoning and correction |
| Fragmented schema | Conceptual reorganisation |
| Weak relationship | Comparison and integration |
| Missing prerequisite | Prerequisite diagnosis and instruction |
| Procedural error | Varied problem-solving |
| Poor transfer | Unfamiliar applications |
| Scaffolding dependence | Progressive removal of assistance |
| Insufficient fluency | Appropriate fluency practice |
| Insufficient evidence | Diagnostic assessment |

Allow multiple candidate interventions where the diagnosis is uncertain.

---

## 12. Higher-order assessment engine

### 12.1 Assessment objectives

Generate assessment activities that maximise useful information about the learner's knowledge.

Avoid defaulting to one question per node.

A single well-designed assessment may cover multiple entities and relationships.

### 12.2 Assessment specification

```typescript
interface AssessmentPlan {
  id: string;
  objective: string;
  targetEntityIds: string[];
  targetRubricItemIds: string[];
  targetDeficiencyIds: string[];
  assessmentType: AssessmentType;
  estimatedMinutes: number;
  expectedCoverage: string[];
  assistancePolicy: AssistanceLevel;
  questionConstraints: string[];
}

type AssessmentType =
  | "recall"
  | "explanation"
  | "comparison"
  | "causal_reasoning"
  | "procedural_application"
  | "integration"
  | "evaluation"
  | "transfer"
  | "schema_reconstruction";
```

### 12.3 Candidate generation

Generate candidate assessment plans from:

- Unassessed essential criteria.
- Unresolved deficiencies.
- Weak relationships.
- Retention verification requirements.
- Uncertain mastery profiles.
- Examination objectives.

Group related criteria into coherent assessment tasks.

Avoid combining unrelated topics merely to increase apparent coverage.

### 12.4 Assessment selection

Rank candidates using an interpretable heuristic.

Consider:

- Importance.
- Number of relevant criteria.
- Uncertainty reduction.
- Deficiency severity.
- Potential relationship coverage.
- Retention urgency.
- Estimated effort.
- Similarity to recently attempted tasks.

Use a greedy weighted-coverage approach initially.

Penalise redundant coverage across consecutive assessments.

Do not claim that the heuristic calculates actual information gain unless a probabilistic model has been established.

### 12.5 Question generation

The model receives:

- Selected assessment plan.
- Relevant rubrics.
- Topic context.
- Prior questions.
- Known deficiencies.
- Desired cognitive demand.

The model generates a question without revealing the answer.

The assessment engine should verify that the resulting question genuinely elicits the intended criteria.

If the generated question does not cover the planned criteria, revise the plan or regenerate the question.

---

## 13. Learning prioritisation

### 13.1 Candidate interventions

Generate interventions from:

- Confirmed deficiencies.
- Suspected deficiencies requiring diagnosis.
- Unassessed essential knowledge.
- Retention verification.
- Weak conceptual relationships.
- Examination relevance.
- User-defined learning objectives.

### 13.2 Priority heuristic

Implement a configurable ranking heuristic.

An initial form may be:

```text
benefit =
    importance × (
        deficiencyWeight × deficiencySeverity
      + uncertaintyWeight × assessmentUncertainty
      + retentionWeight × retentionUrgency
      + relationshipWeight × relationalBenefit
    )

priority =
    benefit × deadlineMultiplier
    / max(estimatedMinutes, minimumCost)
```

Normalise input features consistently.

Treat the result as a relative ranking score, not a calibrated estimate of learning improvement.

Do not assign unassessed entities maximum deficiency severity merely because evidence is absent.

Instead, generate diagnostic interventions with an uncertainty component.

### 13.3 Importance

Determine importance from:

- Explicit learner configuration.
- Examination syllabus.
- Topic learning objectives.
- Prerequisite relationships.
- Relevant conceptual centrality.
- Existing curriculum structure.

Graph centrality is supplementary evidence, not a substitute for academic importance.

### 13.4 Deadline handling

Allow users to configure:

- Examination dates.
- Assessment types.
- Relevant topics.
- Relative topic importance.
- Available study time.

Increase urgency as deadlines approach, but avoid excessive weighting that causes all longer-term learning objectives to disappear.

### 13.5 Recommendation explanation

Every recommendation should expose:

- What to do.
- Why it is recommended.
- Relevant deficiencies.
- Targeted knowledge.
- Estimated effort.
- Why it takes precedence over alternatives.

Avoid opaque AI-generated recommendations with no supporting evidence.

### 13.6 Feedback

After an intervention:

- Record completion separately from learning evidence.
- Assess whether the intended deficiency improved.
- Update recommendations.
- Avoid repeatedly prescribing ineffective interventions.

Do not treat completion of a recommendation as proof of mastery.

---

## 14. Live assessment recording

### 14.1 Event-driven processing

Where supported, subscribe to completed learner interactions and relevant tutor grading events.

```text
Interaction completed
    ↓
Check source eligibility
    ↓
Check existing assessment fingerprint
    ↓
Create persistent assessment job
    ↓
Process asynchronously
    ↓
Persist validated evidence
```

Do not block the ordinary learning session on optional background assessment.

### 14.2 Tutor-initiated assessment

Allow the tutor to submit evidence immediately when evaluating a response.

The assessment service must validate tutor submissions using the same rules as background assessments.

### 14.3 Recovery

Periodically reconcile recently completed sessions against the assessment index.

Identify:

- Unprocessed eligible messages.
- Interrupted assessment jobs.
- Failed assessments.
- Messages assessed against outdated rubrics.
- Modified or deleted source messages.

Where automatic host events are unavailable, expose a reconciliation tool and run bounded reconciliation at supported lifecycle points.

Do not assume reliable tool invocation alone.

---

## 15. Historical assessment

Historical evidence backfill remains planned. The implemented experimental discovery slice is separate: it screens saved-session candidates for one concept without assessing learner responses or producing evidence. Sections 15.1–15.7 describe the future backfill, not the experiment.

### Experimental concept-selective discovery

- **Scope and preview:** Group resolved active concept nodes beneath each session. Select one concept or select the whole session to include all reviewed concepts displayed for it. Preview uses locally paged saved session summaries and reads only the current page (default 5 sessions, maximum 20), with optional inclusive modification-time bounds. Sessions with more than 2,000 projected messages are deferred; the SDK still loads a whole session at once.
- **Read-only dry run:** Scan selected saved sessions for candidate eligibility and concept membership only. Use separately supplied reviewer approvals bound to the saved task context, re-resolving approved criteria against the active rubrics at scan time. Count a candidate as review-matched for the selected concept only if its resolved scope includes that concept version. Distinguish review-matched candidates, candidates with a resolved scope outside the concept, ineligible candidates, and candidates deferred because review is missing or unresolved. Do not infer membership or create approvals. Dry runs make no persistent writes, model calls, or evidence records.
- **Plan and enqueue:** Pin the concept identity and version, each selected session ID and its saved modification timestamp, and an explicit review revision. That revision identifies the supplied review inputs for deduplication, not an approval or a durable review record. Enqueue one job per selected session and scan/checkpoint all reviewed concepts in that session together. Deduplicate on `(session ID, saved modification timestamp, review revision)`, so concept and whole-session selections do not create duplicate scans. Changed snapshots, new session IDs, or a new review revision require fresh discovery rather than reusing an earlier result.
- **Run and checkpoint:** Revalidate the pinned concept and session metadata and re-resolve the supplied approvals against the active rubrics. Defer a missing session or one whose saved modification timestamp no longer matches; do not silently scan a newer session version. Atomically commit transcript-free outcome counts and job status as the per-session checkpoint. Check the lease before reading a queued session and after each session and review read. Require a current lease and a non-cancelled job at commit time so cancelled work and expired or superseded attempts cannot publish results. Recovery skips completed checkpoints and retries unfinished work under a new claim, up to three attempts. Explicit cancellation is terminal; interruption by caller abort leaves the lease to expire so unfinished work can recover.
- **Limits:** The session ID and saved modification timestamp are a lightweight version marker, not a full snapshot or source content hash. An ID-based continuation is not a snapshot either: rediscover from the beginning to find earlier IDs or edits. The plugin integrates user-triggered discovery and durable local approvals (ADR 0005), not semantic assessment, evidence persistence or mastery updates. See [ADR 0004](../../architecture/decisions/0004-concept-selective-historical-discovery/).

### 15.1 Backfill configuration

```typescript
interface BackfillRequest {
  topicIds?: string[];
  sessionIds?: string[];
  fromTimestamp?: number;
  toTimestamp?: number;
  unassessedOnly: boolean;
  modelId?: string;
  maxModelCalls?: number;
  maxInputTokens?: number;
  dryRun: boolean;
}
```

### 15.2 Discovery

For future evidence backfill, enumerate historical sessions using pagination or asynchronous iteration.

Create or update a session index containing:

- Session identifier.
- Topic association.
- Modification timestamp.
- Content fingerprint.
- Message count.
- Processing cursor.
- Last assessment time.
- Assessment status.

Avoid repeatedly loading unchanged sessions.

### 15.3 Dry run

Before processing, estimate:

- Sessions to scan.
- Potentially eligible responses.
- Relevant entities.
- Missing rubrics.
- Expected model calls.
- Approximate token usage.

Clearly distinguish exact counts from estimates.

### 15.4 Backfill execution

```text
Discover sessions
    ↓
Index relevant messages
    ↓
Identify eligible responses
    ↓
Generate missing rubrics
    ↓
Retrieve candidate entities
    ↓
Batch assessment requests
    ↓
Validate evidence
    ↓
Persist evidence and checkpoint
    ↓
Update progress
```

Process incrementally.

Preserve original learner-response timestamps.

Do not use the assessment execution date as the date knowledge was demonstrated.

### 15.5 Deduplication

Construct idempotency keys from:

- Source message identity.
- Source content hash.
- Assessment target.
- Rubric criterion version.
- Assessment pipeline version where relevant.

A repeated backfill must not create additional independent demonstrations.

A deliberate reassessment should create a new assessment attempt and supersede or reconcile previous evidence rather than count the same answer twice.

### 15.6 Recovery

Persist progress after bounded batches.

On restart:

- Recover incomplete jobs.
- Revalidate session fingerprints.
- Resume from the last committed checkpoint.
- Skip already processed evidence.

### 15.7 Progress

Display:

- Total sessions discovered.
- Sessions processed.
- Responses examined.
- Eligible responses.
- Responses assessed.
- Evidence records accepted.
- Evidence records rejected.
- Nodes and relationships assessed.
- Model calls completed.
- Approximate remaining workload.
- Errors and retries.

Support pause, resume and cancellation.

Cancellation should stop new work and cancel in-flight operations where supported without corrupting committed evidence.

---

## 16. Persistent job queue

Implement a local durable job queue.

**Implemented prototype:** a single-owner JSON store deduplicates enqueue requests by key, claims due jobs by priority and schedule, and checkpoints progress under a renewable lease. Claiming also recovers expired leases within the attempt budget. Cancellation and lease expiry prevent further updates from the stale attempt. Payloads are limited to small scalar metadata, and failures use fixed categories rather than free-form errors.

Historical discovery schedules at most two retries for unclassified scan errors. The delay is sampled from the upper half of an exponentially increasing window (500–1,000 ms, then 1,000–2,000 ms; ceiling capped at 30 seconds). The due time survives restart. A retry requires a due claim during a user-started batch or single run; no timer starts. A changed review revision invalidates the queued input: fail without retry and require a fresh preview.

**Still planned:** continuous workers and model cancellation, retry policies beyond historical discovery, pause/resume controls, execution history, resource budgets, and atomic evidence/session/job commits. The current store does not coordinate multiple writers or guarantee exactly-once execution.

```typescript
type JobStatus =
  | "pending"
  | "running"
  | "retry_wait"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

interface BackgroundJob {
  id: string;
  type: JobType;
  payload: unknown;
  status: JobStatus;
  priority: number;
  idempotencyKey: string;
  attemptCount: number;
  maxAttempts: number;
  availableAt: number;
  leaseExpiresAt?: number;
  progress?: JobProgress;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}
```

Support job types for:

- Graph synchronisation.
- Rubric generation.
- Live assessment.
- Historical assessment.
- Projection rebuild.
- Deficiency diagnosis.
- Recommendation generation.
- Maintenance.

### 16.1 Worker behaviour

The Jobs panel can start one backend discovery batch per activation at a time. A batch stops after five attempts or when nothing is due. It serializes one scan at a time alongside interactive operations. A stop request prevents the next claim without cancelling the current job. Closing the panel does not stop a batch; deactivation interrupts work and waits for shutdown. Startup never resumes a batch automatically.

- Claim jobs atomically.
- Use bounded concurrency.
- Persist execution leases.
- Recover expired leases after interruption.
- Check cancellation between operations.
- Use abort signals for model requests.
- Prioritise interactive assessment over large historical jobs.
- Avoid starving low-priority jobs.

The single-owner store normally claims due work by priority, then due time and ID. Once any eligible job has been ready for a minute, the oldest ready job wins, with normal ordering for ties. Ready time starts at the later of the scheduled time and last state change, so retries and newly submitted backdated requests cannot jump the queue. Type-specific workers never claim other job types.

### 16.2 Retries

Retry transient failures using bounded exponential backoff with jitter.

Do not retry indefinitely.

Distinguish:

- Network errors.
- Rate limits.
- Invalid model output.
- Permission errors.
- Unsupported capabilities.
- Persistence errors.
- Invalid input.

Permanent errors should require correction rather than repeated execution.

### 16.3 Resource limits

Support configurable:

- Concurrent model requests.
- Maximum batch size.
- Maximum context size.
- Model-call budgets.
- Token budgets where observable.
- Background processing permissions.

Do not silently exceed configured limits.

---

## 17. Model orchestration

### 17.1 Model roles

Support separate configurable model roles:

- Cheap extraction and classification.
- Rubric generation.
- Evidence assessment.
- Complex assessment escalation.
- Recommendation generation.

Reuse LearnHarness's existing model configuration where possible.

Do not require additional API keys or subscriptions if host model invocation is available.

### 17.2 Model gateway

```typescript
interface ModelGateway {
  execute<T>(
    request: StructuredModelRequest<T>,
    signal?: AbortSignal
  ): Promise<ValidatedModelResult<T>>;
}
```

The gateway should handle:

- Model selection.
- Prompt construction.
- Context limits.
- Structured output validation.
- Usage accounting.
- Retry policy.
- Cancellation.
- Error normalisation.
- Prompt versioning.

### 17.3 Escalation

Use stronger models selectively when:

- The answer involves complex reasoning.
- Evidence is ambiguous.
- A cheaper model produces contradictory assessments.
- Assessment concerns important unresolved deficiencies.
- Structured validation repeatedly fails for semantic reasons.

Do not escalate merely because the model expresses low confidence.

### 17.4 Caching

Cache suitable model results using keys incorporating:

- Model identity.
- Prompt version.
- Structured output schema version.
- Input content hash.
- Relevant rubric versions.

Invalidate cached results when relevant inputs change.

Do not reuse an assessment across different learner responses simply because their topics are similar.

### 17.5 Usage accounting

Record available model usage metadata.

Display:

- Calls by operation.
- Input and output tokens where reported.
- Failed calls.
- Retry counts.
- Approximate costs only where reliable pricing information exists.

Do not invent subscription usage estimates when the host does not expose them.

---

## 18. Tutor integration

Expose concise, structured tutor tools.

Suggested tools:

### `mastery_query_entities`

Retrieve relevant assessable entities.

Inputs:

- Search query.
- Topic identifiers.
- Entity kinds.
- Assessment status.
- Result limit.
- Pagination cursor.

### `mastery_get_profile`

Retrieve mastery dimensions, relevant deficiencies, retention status and evidence summary.

### `mastery_get_rubric`

Retrieve applicable criteria and rubric versions.

### `mastery_assess_response`

Submit an assessment for an existing learner response.

Inputs should include:

- Session identifier.
- Message identifier.
- Target entities.
- Target rubric criteria.
- Proposed observations and evidence excerpts, where applicable.

The service must independently validate all source references.

### `mastery_recommend_assessment`

Return a high-value diagnostic assessment plan.

### `mastery_query_deficiencies`

Retrieve unresolved or suspected deficiencies.

### `mastery_recommend_intervention`

Return targeted learning interventions with supporting rationale.

### `mastery_pending_assessments`

Retrieve relevant unprocessed learning interactions.

### `mastery_get_topic_summary`

Return a compact topic-level mastery and retention summary.

### 18.1 Tool output

Avoid returning entire knowledge graphs or extensive assessment histories by default.

Use:

- Bounded results.
- Pagination.
- Compact summaries.
- Stable identifiers.
- Explicit errors.

### 18.2 Tutor instructions

Provide concise instructions stating that:

- Evidence recording is part of assessing learner responses.
- Multiple entities may be assessed from one response.
- Unsupported knowledge must not be credited.
- Higher-order questions are preferable when appropriate.
- Tutor-generated content is not learner evidence.
- Deficiencies should inform subsequent teaching.
- Existing learner-specific teaching instructions must remain respected.

Do not replace the learner's teaching methodology with a rigid plugin-defined lesson sequence.

---

## 19. Mind-map assessment

Implement only after confirming supported access to learner-uploaded artefacts and relevant model capabilities.

### 19.1 Artefact representation

```typescript
interface LearningArtifact {
  id: string;
  sessionId: string;
  messageId: string;
  contentHash: string;
  type: "mind_map" | "diagram" | "concept_map";
  origin:
    | "learner"
    | "tutor"
    | "unknown";
  createdAt: number;
}
```

### 19.2 Extraction

For supported image or structured diagram formats:

- Extract visible concepts.
- Extract labelled relationships.
- Identify groups and hierarchy.
- Preserve uncertainty about ambiguous handwriting or connections.
- Associate extracted concepts with existing entities.

Do not invent relationships that are not visible.

### 19.3 Assessment

Evaluate:

- Accuracy.
- Meaningful chunking.
- Hierarchy.
- Relational understanding.
- Integration.
- Missing consequential relationships.
- Misconceptions.

Do not reward:

- Decorative complexity.
- Number of colours.
- Number of branches.
- Visual polish.
- Mere reproduction of tutor-generated structures.

### 19.4 Evidence

Only learner-generated artefacts should establish learner knowledge.

If authorship is uncertain, mark the evidence accordingly.

Do not treat an AI-generated mind map as evidence of the learner's understanding.

---

## 20. User interface

Use LearnHarness's existing design conventions and supported UI framework.

Avoid introducing a separate visual language or unnecessary frontend dependencies.

### 20.1 Overview

Display:

- Overall assessment coverage.
- Topic knowledge profiles.
- Important unresolved deficiencies.
- Retention verification requirements.
- Recommended learning activities.
- Background job status.

Prioritise actionable information over decorative statistics.

### 20.2 Topic view

Provide a hierarchical, searchable table.

Suggested columns:

- Entity.
- Entity type.
- Demonstrated understanding.
- Evidence confidence.
- Assessment coverage.
- Retention status.
- Last demonstrated.
- Unresolved deficiencies.

Support filtering by:

- Topic.
- Entity kind.
- Unassessed status.
- Deficiency type.
- Retention status.
- Evidence confidence.

Use virtualised rendering or pagination for large datasets.

### 20.3 Entity detail panel

Display:

- Entity description.
- Applicable mastery dimensions.
- Criterion-level status.
- Current rubric.
- Related concepts.
- Relevant relationships.
- Supporting evidence.
- Contradictory evidence.
- Assessment history.
- Deficiencies.
- Recommended interventions.

Provide links to original learning sessions where supported.

### 20.4 Evidence inspector

Allow users to inspect:

- Original question.
- Learner response reference.
- Supporting excerpts.
- Assessment reasoning.
- Assistance classification.
- Original timestamp.
- Assessment timestamp.
- Model identity.
- Rubric version.

Support invalidating, deleting or requesting reassessment of evidence.

Do not silently overwrite evidence following user correction.

### 20.5 Graph visualisation

Represent node understanding and relationship understanding independently.

Use distinct visual states for:

- Unassessed.
- Partial understanding.
- Demonstrated understanding.
- Advanced understanding.
- Unresolved misconception.
- Retention verification due.

Do not use colour alone to convey status.

Provide legends, accessible labels and entity inspection.

Avoid rendering the entire graph simultaneously when doing so harms responsiveness.

### 20.6 Backfill interface

Provide:

- Topic selection.
- Date range.
- Unassessed-only mode.
- Model selection.
- Workload preview.
- Processing limits.
- Start, pause, resume and cancel controls.
- Persistent progress.
- Error inspection.
- Retry failed operations.

### 20.7 Settings

Support:

- Model configuration.
- Background assessment behaviour.
- Resource limits.
- Assessment preferences.
- Scheduler configuration.
- Learning objectives.
- Examination dates.
- Topic importance.
- Data export.
- Data deletion.
- Diagnostic logging.

Provide sensible defaults and avoid requiring extensive setup.

---

## 21. Security and privacy

### 21.1 Prompt injection

Treat all graph statements, learner messages, tutor messages and uploaded artefacts as untrusted content.

Separate instructions from source material.

Use structured message boundaries.

Models must not be allowed to:

- Execute arbitrary commands.
- Access arbitrary files.
- Change plugin settings.
- Register new tools.
- Modify assessment rules.
- Override evidence validation.

Do not rely on prompting alone for security.

### 21.2 Structured validation

Validate all externally supplied data.

Enforce:

- Allowed fields.
- Maximum input sizes.
- Valid identifiers.
- Valid enumeration values.
- Valid timestamps.
- Reference integrity.
- Bounded array sizes.
- Valid state transitions.

Reject malformed output before persistence.

### 21.3 Filesystem safety

Restrict plugin writes to authorised data directories.

Prevent:

- Path traversal.
- Unexpected symbolic-link traversal.
- Unsafe temporary-file handling.
- Arbitrary file overwrite.
- Corrupted database replacement.

### 21.4 Privacy

All persistent plugin data should remain local by default.

Respect host model-provider settings.

Clearly communicate that background assessment may transmit relevant learner content to the configured model provider.

Do not introduce telemetry without explicit opt-in.

Avoid logging full learner responses or credentials.

---

## 22. Performance requirements

Design for large established workspaces.

Initial performance test datasets should include:

- 1,000, 5,000 and 10,000 entities.
- Tens of thousands of learner messages.
- Large numbers of evidence records.
- Multiple concurrent background jobs.

Benchmark:

- Plugin startup.
- Graph reconciliation.
- Topic query latency.
- Entity detail query latency.
- Evidence insertion.
- Projection rebuild.
- Historical assessment throughput excluding model latency.
- Memory usage.
- UI responsiveness.

Use measured results to establish realistic performance targets.

Optimise:

- Incremental queries.
- Indexed retrieval.
- Batch writes.
- Dirty-projection tracking.
- Bounded model contexts.
- Background execution.
- Virtualised tables.
- Cached topic summaries.

Do not repeatedly scan every evidence record for ordinary interface operations.

Do not introduce arbitrary low storage limits that prevent legitimate long-term use.

---

## 23. Observability

Implement structured local logging.

Include:

- Operation identifier.
- Job identifier.
- Operation type.
- Duration.
- Outcome.
- Error classification.
- Model role.
- Retry count.
- Relevant entity or session identifiers.

Exclude sensitive source content by default.

Provide a diagnostic export containing:

- Plugin version.
- LearnHarness version.
- Host capabilities.
- Database schema version.
- Queue summary.
- Recent sanitised errors.
- Model configuration identifiers.
- Performance diagnostics.

Expose clear failure states in the UI.

Background failures must not silently disappear.

---

## 24. Testing

### 24.1 Unit tests

Test deterministic domain logic independently.

Cover:

- Entity identity and versioning.
- Relationship validation.
- Prerequisite cycle detection.
- Rubric validation.
- Evidence eligibility.
- Excerpt matching.
- Duplicate detection.
- Criterion aggregation.
- Dimension aggregation.
- Confidence classification.
- Contradictory evidence.
- Deficiency repair.
- Retention scheduling.
- Recommendation ranking.

### 24.2 Persistence tests

Cover:

- Transactions.
- Rollback.
- Migration.
- Referential integrity.
- Concurrent access.
- Duplicate constraints.
- Interrupted writes.
- Projection rebuilding.
- Evidence deletion.
- Backup and recovery.

### 24.3 Job tests

Cover:

- Atomic job claiming.
- Retry scheduling.
- Cancellation.
- Pause and resume.
- Expired leases.
- Restart recovery.
- Resource limits.
- Idempotency.

### 24.4 Historical assessment tests

Construct fixtures containing:

- Previously unassessed nodes.
- Valid historical answers.
- Revealed solutions.
- Repeated questions.
- Incorrect answers.
- Partially correct answers.
- Advanced answers demonstrating prerequisite knowledge.
- Deleted sessions.
- Modified graph nodes.
- Interrupted backfill operations.

Verify original timestamps and evidence provenance.

### 24.5 Security tests

Include adversarial fixtures involving:

- Prompt injection embedded in graph nodes.
- Fabricated message identifiers.
- Fabricated quotations.
- Invalid rubric references.
- Oversized model responses.
- Malformed structured output.
- Path traversal.
- Duplicate evidence submissions.

### 24.6 Host integration tests

Run against a disposable LearnHarness installation where possible.

Verify:

- Plugin installation.
- Activation and deactivation.
- Graph access.
- Session access.
- Tutor tools.
- Background model invocation.
- UI registration.
- Persistence across restarts.
- Cancellation during shutdown.

### 24.7 UI tests

Cover:

- Topic navigation.
- Filtering.
- Evidence inspection.
- Empty states.
- Error states.
- Backfill configuration.
- Progress updates.
- Pause and resume.
- Settings persistence.
- Large-workspace rendering.

---

## 25. Assessment evaluation

Software correctness does not establish educational validity.

Create a separate evaluation suite for assessment quality.

### 25.1 Evaluation corpus

Build a versioned dataset of representative learning interactions across:

- Computer science.
- Mathematics.
- Formal logic.
- Natural sciences.
- Humanities.
- Languages.

Include:

- Correct concise answers.
- Correct verbose answers.
- Plausible but incorrect explanations.
- Partial understanding.
- Misconceptions.
- Assisted answers.
- Unfamiliar applications.
- Multi-concept explanations.
- Ambiguous responses.

Use human-reviewed reference assessments where available.

### 25.2 Metrics

Measure:

- Criterion-level agreement.
- False positive demonstrations.
- False negative demonstrations.
- Misconception detection.
- Assistance classification accuracy.
- Evidence quotation validity.
- Consistency across repeated assessments.
- Consistency across models.
- Abstention behaviour.

Where human reference labels exist, report appropriate agreement and classification metrics.

Do not treat model agreement alone as proof of correctness.

### 25.3 Regression evaluation

When changing:

- Assessment prompts.
- Model configuration.
- Rubric generation.
- Evidence classification.
- Mastery aggregation.

Run the evaluation corpus and compare outcomes.

Document regressions and trade-offs.

### 25.4 Methodological limitations

Explicitly document:

- LLM assessment fallibility.
- Unobservable external assistance.
- Limitations of inferred knowledge structures.
- Uncertainty in retention estimates.
- Lack of psychometric calibration.
- Limitations of diagnosing cognitive causes from written responses.

Do not market the system as a scientifically validated measurement instrument unless appropriate validation has actually been conducted.

---

## 26. Build and distribution

Investigate LearnHarness's current plugin packaging format.

Provide:

- Reproducible dependency installation.
- Type checking.
- Linting.
- Formatting.
- Unit tests.
- Integration tests.
- Production build.
- Plugin packaging.
- Installation verification.

Suggested commands:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run package
npm run verify
```

Adapt commands to the selected toolchain.

Ensure production distribution includes all required runtime assets and dependencies.

Avoid shipping development-only dependencies unnecessarily.

Test installation from the packaged distribution, not merely the source checkout.

Provide documented upgrade and data migration procedures.

---

## 27. Implementation phases

### Phase 0 — Investigation

Deliver:

- Host capability matrix.
- Architectural decisions.
- Persistence feasibility assessment.
- Domain model.
- Initial repository.
- Implementation roadmap.

Exit criteria:

- Actual host integration mechanisms verified.
- Major unsupported capabilities identified.
- Architectural assumptions documented.

### Phase 1 — Foundation

Implement:

- Host adapter.
- Plugin lifecycle.
- Persistence.
- Migrations.
- Graph synchronisation.
- Entity queries.
- Background job infrastructure.

Exit criteria:

- Plugin installs and activates.
- Existing nodes are discovered.
- Data survives restart.
- Jobs recover safely.

For implementation status, see [the roadmap](../../project/roadmap/) and [the host capability matrix](../host-integration/). The LearnHarness 0.9.2 session reader supports on-demand native session reads, local summary filtering, and provenance-aware extraction of built-in question answers and native practice-thinking text. Selected question options must match both the saved display snapshot and the authored options; they are not quote sources. An eligibility gate routes unambiguous responses as candidates, not evidence. A provenance gate checks assistance proposals against earlier tutor text; semantic assistance review and worker integration remain unimplemented.

### Phase 2 — Assessment engine

Implement:

- Rubric generation.
- Evidence model.
- Model gateway.
- Evidence validation.
- Multidimensional mastery projections.
- Tutor tools.
- Live assessment.

Exit criteria:

- Real learner answers can produce validated evidence.
- Mastery profiles update correctly.
- Unassessed knowledge remains distinguishable from weak knowledge.
- Duplicate evidence is prevented.

### Phase 3 — Historical assessment

Implement:

- Session indexing.
- Historical response extraction.
- Backfill planning.
- Persistent processing.
- Progress monitoring.
- Cancellation and recovery.

Exit criteria:

- Established workspaces can be assessed retrospectively.
- Original timestamps are preserved.
- Repeated backfill is idempotent.
- Interrupted processing resumes correctly.

### Phase 4 — Core interface

Implement:

- Overview.
- Topic hierarchy.
- Entity details.
- Evidence inspector.
- Backfill interface.
- Settings.

Exit criteria:

- Users can inspect, understand and manage assessments without developer tools.
- Large-workspace navigation remains responsive.

### Phase 5 — Learning intelligence

Implement:

- Relationship assessment.
- Deficiency diagnosis.
- Higher-order assessment planning.
- Retention scheduling.
- Intervention recommendations.
- Learning prioritisation.

Exit criteria:

- Recommendations are traceable to evidence.
- Multiple concepts can be assessed efficiently.
- Deficiencies lead to differentiated interventions.
- Retention remains separate from understanding.

### Phase 6 — Advanced capabilities

Implement where supported:

- Conceptual-group assessment.
- Schema assessment.
- Knowledge graph visualisation.
- Mind-map assessment.
- Advanced retention modelling.
- Improved semantic retrieval.
- Broader real-model evaluation.

Exit criteria:

- Advanced features have demonstrable utility.
- Existing assessment reliability is preserved.
- Additional complexity is justified by measurable benefits.

---

## 28. Engineering workflow

Maintain a disciplined implementation workflow.

- Inspect the repository and host architecture before changes.
- Use dedicated branches or worktrees for independent work.
- Delegate independent tasks to subagents where available.
- Define shared domain contracts before parallel implementation.
- Make small, coherent commits.
- Preserve a meaningful Git history.
- Integrate completed work rather than leaving disconnected worktrees.
- Run relevant tests before integration.
- Do not weaken tests to obtain passing results.
- Avoid unrelated refactoring.
- Fix underlying causes rather than suppressing symptoms.
- Record consequential architectural decisions.
- Keep documentation synchronised with implementation.

For each implementation phase, report:

- Completed functionality.
- Relevant commits.
- Tests executed.
- Verification results.
- Known limitations.
- Outstanding work.

Do not claim functionality is complete unless it has been implemented and appropriately verified.

---

## 29. Required documentation

Maintain:

- `README.md`: installation, usage and limitations.
- `AGENTS.md`: engineering instructions.
- `ROADMAP.md`: implementation phases and progress.
- `CHANGELOG.md`: release history.
- `docs/architecture/`: architecture and data flow.
- `docs/decisions/`: architectural decision records.
- `docs/host-integration.md`: host capability matrix.
- `docs/methodology/`: assessment methodology and limitations.
- `docs/data-schema.md`: persistence schema.
- `docs/model-prompts.md`: model roles and prompt contracts.
- `docs/testing.md`: verification procedures.
- `docs/privacy.md`: data handling and model transmission.
- `docs/evaluation.md`: assessment quality evaluation.

Documentation should describe actual behaviour, not merely intended functionality.

---

## 30. Final acceptance criteria

The plugin is considered functionally complete when:

- It installs into a supported LearnHarness version.
- It discovers existing and newly created graph nodes.
- It generates appropriate, versioned rubrics.
- It assesses learner responses using validated evidence.
- It distinguishes multiple knowledge dimensions.
- It separates understanding, retention and assessment confidence.
- It assesses relevant relationships between concepts.
- It supports retrospective assessment of existing sessions.
- It preserves original evidence timestamps.
- It prevents duplicate evidence.
- It recovers interrupted background operations.
- It exposes inspectable assessment reasoning.
- It identifies consequential knowledge deficiencies.
- It recommends differentiated learning interventions.
- It supports higher-order multi-entity assessment.
- It remains responsive in large workspaces.
- It provides local data export and deletion.
- It passes relevant automated tests.
- Its limitations are documented accurately.

Begin by investigating the actual LearnHarness implementation and establishing the host integration and persistence architecture.

Proceed autonomously through implementation.

Do not stop after creating documentation, scaffolding, mock interfaces or a proposed architecture.

Prioritise a working vertical slice of graph synchronisation, rubric generation, evidence assessment and mastery projection before expanding into advanced features.

Implement historical backfill as soon as this vertical slice is functional.

The governing objective is to maximise durable, interconnected and transferable understanding per unit of learner effort.
