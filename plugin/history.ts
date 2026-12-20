import { automaticReview } from "./automatic-review";
import { createHash, randomUUID } from "node:crypto";
import type { PluginBackendContext } from "index";
import {
  tasks,
  catalog,
  validApproval,
  assessedApproval,
  checkProposal,
  reviewedLevel,
  type Approval,
} from "../src/application/assessment/local-review";
import { record } from "../src/application/assessment/response-binding";
import {
  HistoricalDiscovery,
  ReviewRevisionChangedError,
  type HistoricalSessionPreview,
  type HistoricalDiscoveryPreview,
} from "../src/application/backfill/historical-discovery";
import { stableEntityId } from "../src/domain/entities";
import type { AtomicJsonEntityStore } from "../src/infrastructure/persistence/entity-store";
import { createSessionReader } from "./session-adapter";
import { reviewFile, reviewSettings } from "./entity-persistence";

const digest = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
function id(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 512)
    throw Error("Invalid reference");
  return value;
}
export function history(
  ctx: PluginBackendContext,
  store: AtomicJsonEntityStore,
) {
  const { signal } = ctx;
  const reader = createSessionReader(ctx);
  const settings = reviewSettings(ctx.dataDirectory, signal);
  const file = reviewFile(ctx.dataDirectory, signal);
  async function state() {
    const rows = await file.load();
    const entities = await store.listHostEntities();
    const relevant = new Set(rows.map((a) => a.entityId));
    const revision = digest([
      rows,
      entities
        .filter((e) => relevant.has(e.id))
        .map((e) => [e.id, e.version, e.archivedAt]),
    ]);
    return { rows, entities, revision };
  }
  const service = new HistoricalDiscovery(
    reader,
    store,
    {
      async read(_, revision, _signal, session) {
        const current = await state();
        if (!session || current.revision !== revision)
          throw new ReviewRevisionChangedError("Reviews changed; preview again");
        return catalog(session, current.rows, current.entities, digest);
      },
    },
    store,
  );
  let plan:
    | {
        token: string;
        revision: string;
        page: HistoricalSessionPreview | HistoricalDiscoveryPreview;
      }
    | undefined;
  async function execute(input: unknown) {
    signal.throwIfAborted();
    const i = record(input);
    if (!i) throw Error("Expected a history operation");
    if (i.action === "review-mode") return settings.load();
    if (i.action === "set-review-mode") return settings.save(i.humanReview);
    if (i.action === "sessions") {
      const list = [];
      for await (const item of reader.listSessions({ includeTitle: true })) list.push(item);
      return list.sort((a, b) => b.updatedAt - a.updatedAt);
    }
    if (i.action === "jobs") return store.listDiscoveryJobs().reverse();
    if (i.action === "cancel") return service.cancel(id(i.id));
    if (i.action === "run") return service.runNext(signal);
    const { rows, entities, revision } = await state();
    if (i.action === "reviews")
      return rows.map((a) => ({ ...a, key: digest(a), level: reviewedLevel(a) }));
    if (i.action === "revoke") {
      const next = rows.filter((a) => digest(a) !== i.key);
      if (next.length === rows.length) throw Error("Approval not found");
      await file.save(next);
      return true;
    }
    if (i.action === "preview") {
      const request = {
        reviewRevision: revision,
        limit: 5,
        ...(i.sessionId === undefined ? {} : { sessionId: id(i.sessionId) }),
        ...(i.cursor === undefined ? {} : { cursor: id(i.cursor) }),
        ...(i.from === undefined ? {} : { fromTimestamp: Number(i.from) }),
        ...(i.to === undefined ? {} : { toTimestamp: Number(i.to) }),
      };
      const page =
        i.concept === undefined
          ? await service.previewSessions(request, signal)
          : await service.preview(
              { ...request, conceptId: stableEntityId("node", id(i.concept)) },
              signal,
            );
      plan = { token: randomUUID(), revision, page };
      return { token: plan.token, page, humanReview: await settings.load() };
    }
    if (i.action === "enqueue") {
      if (!plan || plan.token !== i.token || revision !== plan.revision)
        throw Error("Preview again");
      const { page } = plan;
      if ("conceptId" in page) return service.enqueue(page, signal);
      if (
        !Array.isArray(i.selection) ||
        !i.selection.length ||
        i.selection.length > 2000
      )
        throw Error("Select sessions");
      return service.enqueueSelection(
        page,
        i.selection.map((entry) => {
          const s = record(entry);
          const sessionId = id(s?.sessionId);
          if (
            !page.sessions.find((s) => s.sessionId === sessionId)?.concepts
              .length
          )
            throw Error("No reviewed concepts");
          return {
            sessionId,
            ...(s?.conceptId === undefined
              ? {}
              : { conceptId: id(s.conceptId) }),
          };
        }),
        signal,
      );
    }
    if (!["automatic", "tasks", "approve", "check", "assess"].includes(String(i.action)))
      throw Error("Unknown history operation");
    if ((await settings.load()) !== (i.action !== "automatic"))
      throw Error("Review mode changed; preview again");
    const seen = plan?.page.sessions.find((s) => s.sessionId === i.sessionId);
    if (!seen || seen.result.outcome !== "scanned" || i.token !== plan?.token)
      throw Error("Preview session first");
    const session = await reader.getSession(seen.sessionId);
    if (
      !session ||
      session.id !== seen.sessionId ||
      session.updatedAt !== seen.updatedAt ||
      session.messages.length > 2000
    )
      throw Error("Session changed");
    const entity = entities.find(
      (e) =>
        e.hostId === i.concept &&
        e.kind === "node" &&
        e.archivedAt === undefined,
    );
    if (!entity || (plan && "conceptId" in plan.page &&
        (plan.page.conceptId !== entity.id || plan.page.conceptVersion !== entity.version)))
      throw Error("Select an active concept");
    const candidates = tasks(session, digest);
    const matching = rows.filter(
      (a) =>
        a.sessionId === session.id &&
        a.entityId === entity.id &&
        a.version === entity.version,
    );
    if (i.action === "automatic") {
      const offset = i.offset ?? 0;
      if (typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0)
        throw Error("Invalid task offset");
      const reviewed = new Map(matching.map(a => [a.digest, a]));
      const pending = [];
      let next = offset;
      while (next < candidates.length && pending.length < 5) {
        const candidate = candidates[next++]!;
        const scope = reviewed.get(candidate.digest);
        if (scope && (i.includeApproved !== true || scope.assessment || scope.reviewer ||
            scope.messageId !== candidate.source.messageId)) continue;
        pending.push({ candidate, scope });
      }
      const result = await automaticReview(ctx, entity, session, pending, digest);
      if (result.missingModel) return { missingModel: true };
      if (result.rows.length) {
        const fresh = await reader.getSession(session.id);
        const concept = ctx.learning.graph().propositions.find(p => p.id === entity.hostId);
        if (!fresh || digest(fresh) !== digest(session) || !concept ||
            concept.name !== entity.title || concept.statement !== entity.description)
          throw Error("Selection changed during review");
        const updates = new Map<Approval, Approval>();
        const additions: Approval[] = [];
        for (const row of result.rows) {
          const prior = reviewed.get(row.digest);
          if (prior) updates.set(prior, row);
          else additions.push(row);
        }
        await file.save([...rows.map(row => updates.get(row) ?? row), ...additions]);
      }
      return { saved: result.rows.length, failed: result.failed,
        skipped: pending.length - result.rows.length - result.failed,
        next: next < candidates.length ? next : null };
    }
    if (i.action === "tasks")
      return {
        version: entity.version,
        candidates,
        matching,
        tutors: session.messages.flatMap((m) =>
          m.kind === "text" && m.author === "tutor"
            ? [{ id: m.id, text: m.text }]
            : [],
        ),
      };
    const candidate = candidates.find((c) => c.digest === i.digest);
    if (!candidate || entity.version !== i.version)
      throw Error("Review changed");
    const prior = matching.find((a) => a.digest === candidate.digest);
    if (i.action === "check" || i.action === "assess") {
      if (!prior || i.approval !== prior.createdAt)
        throw Error("Review required");
      const checked = checkProposal(session, prior, i, digest);
      if (i.action === "check") return checked;
      if (prior.assessment || i.confirm !== true) throw Error("Confirm a new assessment");
      const updated = assessedApproval(prior, checked, digest, record(i.support)?.quote);
      await file.save(rows.map((row) => row === prior ? updated : row));
      return reviewedLevel(updated);
    }
    if (i.action !== "approve" || prior || i.confirm !== true)
      throw Error("Confirm task scope first");
    const row = {
      sessionId: session.id,
      messageId: candidate.source.messageId,
      digest: candidate.digest,
      entityId: entity.id,
      version: entity.version,
      criterion: i.criterion,
      example: i.example,
      dimension: i.dimension,
      createdAt: Date.now(),
    } as Approval;
    if (!validApproval(row)) throw Error("Invalid rubric");
    await file.save([...rows, row]);
    return true;
  }
  return execute;
}
export type TaskPage = {
  version: number;
  candidates: ReturnType<typeof tasks>;
  matching: Approval[];
  tutors: { id: string; text: string }[];
};
