const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const dist = join(__dirname, "../dist");
const manifest = require(join(dist, "manifest.json"));

test("packaged frontend contributes a sidebar action that opens its registered view", async () => {
  const js = await readFile(join(dist, manifest.main), "utf8");
  const { activate } = await import(
    `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
  );
  const settings = [],
    views = [],
    actions = [],
    placements = [],
    opened = [];
  const register = (entries) => (entry) => {
    entries.push(entry);
    return () => entries.pop();
  };
  const cleanups = [];
  activate({
    registerSettings: register(settings),
    registerView: register(views),
    registerAction: register(actions),
    placeAction: register(placements),
    cleanup: (dispose) => cleanups.push(dispose),
    app: { openView: (id) => opened.push(id) },
  });
  assert.equal(settings.length, 1);
  assert.equal(placements[0].location, "sidebar");
  assert.equal(placements[0].actionId, actions[0].id);
  assert.match(actions[0].icon, /^<svg\b/);
  actions[0].run();
  assert.deepEqual(opened, [views[0].id]);
  for (const dispose of cleanups.reverse()) dispose();
  assert.deepEqual([views, actions, placements], [[], [], []]);
});

const { activate } = require(join(dist, manifest.backend));
const idea = {
  id: "n_1",
  name: "Example",
  statement: "<b>Literal text</b>",
  aliases: [],
};
const createdAt = "2026-01-01T00:00:00.000Z";
const proposition = { ...idea, createdAt, provenance: ["not stored"] };

function startBackend(dataDirectory, graph, sessions = {}, inference) {
  const controller = new AbortController();
  const handlers = new Map();
  let tools, listener;
  const cleanups = [];
  activate({
    dataDirectory,
    signal: controller.signal,
    learning: { graph, ...sessions },
    events: {
      on(fn) {
        listener = fn;
        return () => {
          listener = undefined;
        };
      },
    },
    registerTools(value) {
      tools = value;
      return () => {
        tools = undefined;
      };
    },
    registerInstructions: () => () => {},
    inference,
    handle: (name, handler) => {
      handlers.set(name, handler);
      return () => handlers.delete(name);
    },
    cleanup: (dispose) => cleanups.push(dispose),
  });
  return {
    turn: (chatId) => listener({ type: "turn-settled", chatId }),
    history: handlers.get("history"),
    concepts: handlers.get("concepts"),
    tools: (chatId) => tools.create({ chatId }),
    list: handlers.get("list-ideas"),
    abort: () => controller.abort(),
    async stop() {
      controller.abort();
      for (const dispose of cleanups.reverse()) await dispose();
      assert.equal(handlers.size, 0);
    },
  };
}

async function scratch(t) {
  const root = await mkdtemp(join(tmpdir(), "atlas-package-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return join(root, "data");
}

test("discovery batches are opt-in, single-owner, stoppable and capped across pages", async (t) => {
  const dir = await scratch(t);
  const sessions = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    updatedAt: createdAt,
    messages: [],
  }));
  let reads = 0;
  let onRead;
  const start = () =>
    startBackend(dir, () => ({ propositions: [proposition] }), {
      listSessions: () => sessions,
      getSession(id) {
        reads++;
        onRead?.();
        return sessions[Number(id)];
      },
    });
  const backend = start();
  await backend.list(null);
  const call = (action, fields = {}) => backend.history({ action, ...fields });
  for (const cursor of [undefined, "4"]) {
    const { token } = await call("preview", { concept: idea.id, cursor });
    await call("enqueue", { token });
  }
  assert.equal((await call("jobs")).length, 7);
  assert.equal(reads, 7);
  const startBatch = call("start-batch");
  const stop = call("stop-batch");
  await Promise.all([startBatch, stop, call("jobs")]);
  assert.equal((await call("batch-status")).state, "stopped");
  assert.equal(reads, 7);
  onRead = () => call("stop-batch");
  await call("start-batch");
  const jobs = await call("jobs");
  assert.equal(jobs.filter((job) => job.status === "completed").length, 1);
  assert.equal((await call("batch-status")).state, "stopped");
  onRead = undefined;
  await Promise.all([
    call("start-batch"),
    call("start-batch"),
    assert.rejects(call("run")),
  ]);
  // A serialized jobs request waits behind at most one scan each time.
  for (let i = 0; i < 7; i++) await call("jobs");
  assert.deepEqual(await call("batch-status"), {
    state: "finished",
    attempts: 5,
  });
  assert.equal(reads, 13);
  await backend.stop();
  const restarted = start();
  await restarted.list(null);
  assert.equal(
    (await restarted.history({ action: "batch-status" })).state,
    "idle",
  );
  assert.equal(reads, 13);
  await restarted.history({ action: "start-batch" });
  await restarted.stop();
  assert.equal(reads, 13);
});

const snapshot = async (dir) =>
  JSON.parse(await readFile(join(dir, "entities.json"), "utf8"));

test("packaged backend syncs at startup, shares scans, and queries committed display fields", async (t) => {
  const dir = await scratch(t);
  let scans = 0;
  let graphRead;
  const started = new Promise((resolve) => {
    graphRead = resolve;
  });
  const backend = startBackend(dir, () => {
    scans++;
    graphRead();
    return { nodes: [{ id: "derived" }], propositions: [proposition] };
  });
  await started;
  assert.throws(() => backend.list({}), /no parameters/);
  const first = backend.list(null);
  assert.equal(first, backend.list(null));
  assert.deepEqual(await first, [idea]);
  assert.equal(scans, 1);
  const { entities } = await snapshot(dir);
  assert.equal(entities.length, 1);
  assert.equal(entities[0].id, "node:n_1");
  assert.equal(entities[0].createdAt, Date.parse(createdAt));
  assert.equal(entities[0].updatedAt, Date.parse(createdAt));
  assert.equal(Object.hasOwn(entities[0], "topicId"), false);
  assert.equal(Object.hasOwn(entities[0], "provenance"), false);
  await backend.stop();
  assert.throws(() => backend.list(null), { name: "AbortError" });
});

test("persisted graph versions survive reactivation, archive, and restore", async (t) => {
  const dir = await scratch(t);
  let propositions = [proposition];
  const graph = () => ({ propositions });
  const first = startBackend(dir, graph);
  await first.list(null);
  await first.stop();
  const second = startBackend(dir, graph);
  assert.deepEqual(await second.list(null), [idea]);
  assert.deepEqual(await readdir(dir), ["entities.json"]);

  const revised = {
    ...proposition,
    statement: "Edited statement",
    aliases: ["Another name"],
  };
  propositions = [revised];
  assert.deepEqual(await second.list(null), [
    { ...idea, statement: revised.statement, aliases: revised.aliases },
  ]);
  const edited = (await snapshot(dir)).entities[0];
  assert.equal(edited.version, 2);
  assert.equal(edited.createdAt, Date.parse(createdAt));
  assert.ok(edited.updatedAt > edited.createdAt);

  propositions = [];
  assert.deepEqual(await second.list(null), []);
  assert.ok(Number.isFinite((await snapshot(dir)).entities[0].archivedAt));
  propositions = [revised];
  await second.list(null);
  assert.deepEqual((await snapshot(dir)).entities, [edited]);
  await second.stop();
});

test("a malformed or aborted scan cannot commit a partial result", async (t) => {
  const dir = await scratch(t);
  let graph = () => ({ propositions: [proposition] });
  const backend = startBackend(dir, () => graph());
  await backend.list(null);
  const original = await snapshot(dir);
  graph = () => ({
    propositions: [
      { ...proposition, statement: "Partial edit" },
      { ...proposition, id: "n_2", createdAt: "invalid" },
    ],
  });
  await assert.rejects(backend.list(null), /invalid createdAt/);
  assert.deepEqual(await snapshot(dir), original);

  graph = () => ({ propositions: [proposition] });
  assert.deepEqual(await backend.list(null), [idea]);
  graph = () => {
    backend.abort();
    return { propositions: [] };
  };
  await assert.rejects(backend.list(null), { name: "AbortError" });
  assert.deepEqual(await snapshot(dir), original);
  await backend.stop();
});

test("packaged history binds approvals, fences stale previews and recovers queued sessions without storing transcripts", async (t) => {
  const dir = await scratch(t);
  const session = savedResponse();
  const timestamp = Date.parse(createdAt);
  let reads = 0;
  const start = () =>
    startBackend(dir, () => ({ propositions: [proposition] }), {
      listSessions: () => [
        session,
        { id: "other", updatedAt: createdAt, title: "Other" },
      ],
      getSession: (id) => {
        if (id !== session.id) return null;
        reads++;
        return session;
      },
    });
  const first = start();
  await first.list(null);
  assert.equal(reads, 0);
  const call = first.history;
  const summaries = await call({ action: "sessions" });
  assert.equal(summaries.find((s) => s.id === "other").title, "Other");
  assert.equal(reads, 0);
  const preview = await call({ action: "preview", sessionId: session.id });
  assert.deepEqual(
    preview.page.sessions.map((s) => s.sessionId),
    [session.id],
  );
  assert.equal(preview.page.sessions[0].result.deferred, 1);
  const base = {
    token: preview.token,
    sessionId: session.id,
    concept: idea.id,
  };
  assert.equal(preview.humanReview, false);
  await assert.rejects(call({ ...base, action: "tasks" }));
  await assert.rejects(
    call({ action: "set-review-mode", humanReview: "false" }),
  );
  await call({ action: "set-review-mode", humanReview: true });
  await assert.rejects(call({ ...base, action: "automatic" }));
  const { candidates, version } = await call({ ...base, action: "tasks" });
  const review = {
    ...base,
    version,
    digest: candidates[0].digest,
    criterion: "Describe",
    dimension: "conceptual",
    example: "Description",
  };
  await assert.rejects(call({ ...review, action: "approve" }));
  await call({ ...review, action: "approve", confirm: true });
  await assert.rejects(call({ ...base, action: "enqueue" }));
  const path = join(dir, "reviews.json");
  const snapshot = JSON.parse(await readFile(path, "utf8"));
  await writeFile(path, JSON.stringify({ ...snapshot, schemaVersion: 1 }));
  const [approval] = await call({ action: "reviews" });
  const proposal = {
    ...review,
    action: "check",
    approval: approval.createdAt,
    level: "unknown",
    outcome: "partial",
    citation: { kind: "quote", channel: "text", quote: "Private answer" },
  };
  const checked = await call(proposal);
  assert.equal(checked.proposal.decision, "provenance-checked");
  const save = { ...proposal, action: "assess", confirm: true };
  await assert.rejects(call({ ...save, confirm: false }));
  await assert.rejects(call({ ...save, citation: {} }));
  await assert.rejects(call({ ...save, level: "independent" }));
  await assert.rejects(call({ ...save, outcome: "indeterminate" }));
  await assert.rejects(call({ ...save, process: "expert" }));
  assert.equal(await call(save), "partial");
  const migrated = JSON.parse(await readFile(path, "utf8"));
  assert.equal(migrated.schemaVersion, 3);
  await writeFile(path, JSON.stringify({ ...migrated, schemaVersion: 2 }));
  const [legacy] = await call({ action: "reviews" });
  assert.equal(legacy.assessment.process, undefined);
  assert.deepEqual(legacy.assessment, migrated.rows[0].assessment);
  await assert.rejects(call(save));
  const grouped = await call({ action: "preview", sessionId: session.id });
  const [concept] = grouped.page.sessions[0].concepts;
  assert.equal(concept.conceptId, "node:n_1");
  const selection = [
    { sessionId: session.id },
    { sessionId: session.id, conceptId: concept.conceptId },
  ];
  const enqueue = { action: "enqueue", selection, token: grouped.token };
  await assert.rejects(call({ ...enqueue, token: "forged" }));
  assert.equal((await call(enqueue)).length, 1);
  await first.stop();
  const second = start();
  await second.list(null);
  assert.equal((await second.history({ action: "jobs" }))[0].status, "pending");
  const result = await second.history({ action: "run" });
  assert.equal(result.discoveryResult.concepts["node:n_1"].matched, 1);
  session.updatedAt = new Date(timestamp + 1000).toISOString();
  const pending = await second.history({
    action: "preview",
    concept: idea.id,
    sessionId: session.id,
  });
  await second.history({ action: "enqueue", token: pending.token });
  assert.equal(await second.history({ action: "review-mode" }), true);
  const [saved] = await second.history({ action: "reviews" });
  assert.equal(saved.level, "partial");
  assert.equal(
    saved.assessment.timestamp,
    checked.proposal.source.originalTimestamp,
  );
  await second.history({ action: "revoke", key: saved.key });
  const stale = await second.history({ action: "run" });
  assert.equal(stale.status, "failed");
  assert.equal(stale.lastError, "invalid_input");
  assert.equal(stale.attemptCount, 1);
  assert.equal(stale.discoveryResult, undefined);
  const next = await second.history({
    action: "preview",
    concept: idea.id,
    sessionId: session.id,
  });
  const [job] = await second.history({ action: "enqueue", token: next.token });
  assert.ok(await second.history({ action: "cancel", id: job.id }));
  assert.equal(await second.history({ action: "run" }), null);
  await second.stop();
  for (const file of await readdir(dir))
    assert.doesNotMatch(
      await readFile(join(dir, file), "utf8"),
      /Private answer|Private prompt/,
    );
});

function savedResponse() {
  const timestamp = Date.parse(createdAt);
  const session = {
    id: "session",
    updatedAt: createdAt,
    messages: [
      {
        id: "pose",
        role: "assistant",
        stopReason: "toolUse",
        timestamp,
        content: [
          {
            type: "toolCall",
            name: "recall",
            id: "call",
            arguments: { question: "Private prompt", correctAnswer: "Because" },
          },
        ],
      },
      {
        id: "answer",
        role: "toolResult",
        toolName: "recall",
        toolCallId: "call",
        isError: false,
        timestamp: timestamp + 1,
        content: [],
        details: {
          kind: "explain",
          questionText: "Private prompt",
          answers: [],
          dontKnow: false,
          answeredAt: createdAt,
          text: "Private answer",
        },
      },
    ],
  };
  return session;
}

test("automatic review uses only the cheap slot, checks citations and saves once", async (t) => {
  const dir = await scratch(t);
  const session = savedResponse();
  const model = { provider: "configured", id: "budget" };
  let cheap = null;
  let calls = 0;
  const answer = {
    criterion: "Explain cause",
    example: "A causal explanation",
    dimension: "conceptual",
    outcome: "partial",
    citation: { kind: "quote", channel: "text", quote: "fabricated" },
  };
  const backend = startBackend(
    dir,
    () => ({ propositions: [proposition] }),
    { listSessions: () => [session], getSession: () => session },
    {
      catalog: async () => ({ slots: { cheap } }),
      complete: async (request) => {
        calls++;
        assert.deepEqual(request.model, model);
        assert.equal(request.purpose, "user");
        assert.match(request.context.messages[0].content, /Private answer/);
        return {
          stopReason: "stop",
          content: [{ type: "text", text: JSON.stringify(answer) }],
        };
      },
    },
  );
  t.after(() => backend.stop());
  await backend.list(null);
  const { token } = await backend.history({
    action: "preview",
    sessionId: session.id,
  });
  const run = () =>
    backend.history({
      action: "automatic",
      token,
      sessionId: session.id,
      concept: idea.id,
    });
  assert.equal((await run()).missingModel, true);
  assert.equal(calls, 0);
  cheap = { model };
  assert.equal((await run()).failed, 1);
  answer.citation.quote = "Private answer";
  answer.outcome = "indeterminate";
  assert.equal((await run()).failed, 1);
  answer.outcome = "partial";
  answer.process = "analyze";
  assert.equal((await run()).saved, 1);
  assert.equal((await run()).saved, 0);
  assert.equal(calls, 3);
  const [row] = await backend.history({ action: "reviews" });
  assert.equal(row.reviewer, "cheap-v2");
  assert.equal(row.assessment.process, "analyze");
  assert.equal(row.assessment.assistance, "unknown");
  assert.equal(row.assessment.timestamp, Date.parse(createdAt) + 1);
  assert.doesNotMatch(JSON.stringify(row), /Private/);
});

test("approved scopes require opt-in and keep their rubric when automatically assessed", async (t) => {
  const dir = await scratch(t);
  const session = savedResponse();
  const requests = [];
  let answer = { skip: true };
  const start = () =>
    startBackend(
      dir,
      () => ({ propositions: [proposition] }),
      { listSessions: () => [session], getSession: () => session },
      {
        catalog: async () => ({
          slots: { cheap: { model: { provider: "configured", id: "budget" } } },
        }),
        complete: async ({ context }) => {
          requests.push(context);
          return {
            stopReason: "stop",
            content: [{ type: "text", text: JSON.stringify(answer) }],
          };
        },
      },
    );
  const backend = start();
  await backend.list(null);
  const call = backend.history;
  await call({ action: "set-review-mode", humanReview: true });
  const { token } = await call({ action: "preview", sessionId: session.id });
  const base = { token, sessionId: session.id, concept: idea.id };
  const { candidates, version } = await call({ ...base, action: "tasks" });
  const rubric = {
    criterion: "Explain cause",
    example: "A causal explanation",
    dimension: "conceptual",
  };
  await call({
    ...base,
    ...rubric,
    version,
    digest: candidates[0].digest,
    action: "approve",
    confirm: true,
  });
  const reviews = () => call({ action: "reviews" });
  const original = await reviews();
  await call({ action: "set-review-mode", humanReview: false });
  const run = (includeApproved) =>
    call({ ...base, action: "automatic", includeApproved });
  await run();
  await run("true");
  assert.equal(requests.length, 0);
  assert.equal((await run(true)).skipped, 1);
  assert.deepEqual(JSON.parse(requests[0].messages[0].content).rubric, rubric);
  assert.match(requests[0].systemPrompt, /approved-scope assessment v2/);
  answer = {
    outcome: "partial",
    citation: { kind: "quote", channel: "text", quote: rubric.example },
  };
  assert.equal((await run(true)).failed, 1);
  answer.citation.quote = "Private answer";
  answer.criterion = "Replacement";
  assert.equal((await run(true)).failed, 1);
  assert.deepEqual(await reviews(), original);
  delete answer.criterion;
  answer.process = "evaluate";
  assert.equal((await run(true)).saved, 1);
  assert.equal((await run(true)).saved, 0);
  assert.equal(requests.length, 4);
  await backend.stop();
  const reopened = start();
  t.after(() => reopened.stop());
  const rows = await reopened.history({ action: "reviews" });
  assert.equal(rows.length, 1);
  const { assessment, key, level, ...scope } = rows[0];
  assert.deepEqual(
    { ...scope, key: original[0].key, level: original[0].level },
    original[0],
  );
  assert.notEqual(key, original[0].key);
  assert.equal(level, "partial");
  assert.equal(assessment.reviewer, "cheap-scope-v2");
  assert.equal(assessment.process, "evaluate");
  assert.equal(assessment.assistance, "unknown");
  assert.equal(assessment.timestamp, Date.parse(createdAt) + 1);
  assert.doesNotMatch(JSON.stringify(rows), /Private answer/);
});

test("tutor checks bind to saved answers, respect calibration, and revalidate at report time", async (t) => {
  const dir = await scratch(t);
  let session = savedResponse();
  const node = {
    ...proposition,
    createdAt: "2026-01-02T00:00:00Z",
    provenance: [{ chatId: "session", messageId: "pose" }],
  };
  const app = startBackend(dir, () => ({ propositions: [node] }), {
    getSession: (id) => (id === "session" ? session : null),
  });
  t.after(() => app.stop());
  const call = async (name, input = {}, signal) =>
    (
      await app
        .tools("session")
        .find((x) => x.name === "mastery_" + name)
        .execute("t", input, signal)
    ).details;
  assert.equal(app.tools("session").length, 6);
  assert.equal(
    (await call("pending_assessments")).nodes[0].candidates[0].sourceMessageId,
    "answer",
  );
  assert.equal((await call("list_sources"))[0].sourceMessageId, "answer");
  const input = {
    nodeId: "n_1",
    rubric: ["Describe", "Apply"],
    hints: false,
    revealed: false,
    skills: [
      {
        skill: "Describe",
        shown: true,
        observed: "Private answer",
        process: "understand",
      },
    ],
  };
  session.messages[1].details.correct = false;
  await assert.rejects(call("assess_answer", input));
  delete session.messages[1].details.correct;
  await assert.rejects(call("assess_answer", input, AbortSignal.abort()));
  await assert.rejects(
    call("assess_answer", {
      ...input,
      skills: [{ ...input.skills[0], observed: "Private prompt" }],
    }),
  );
  assert.equal((await call("query_nodes")).nodes[0].origin, null);
  assert.equal((await call("assess_answer", input)).nodes[0].level, "partial");
  await call("assess_answer", input);
  assert.equal((await call("pending_assessments")).nodes.length, 0);
  const report = async () =>
    (await app.concepts({ action: "report" })).snapshot.nodes[0];
  const current = await report();
  assert.equal(current.evidence.length, 1);
  assert.deepEqual(
    current.thinking.find((t) => t.process === "understand").unknown,
    [current.evidence[0].id],
  );
  const config = {
    action: "configure",
    nodeId: "n_1",
    revision: current.revision,
    facets: input.rubric,
    prerequisites: [],
    approve: true,
  };
  await app.concepts(config);
  await assert.rejects(app.concepts(config));
  await assert.rejects(
    call("calibrate_node", {
      nodeId: "n_1",
      facets: ["Apply", "Compare"],
      reason: "Different task",
    }),
  );
  await call("record_evidence", {
    nodeId: "n_1",
    sourceMessageId: "answer",
    facet: "Apply",
    correct: false,
    observed: "answer",
    hints: false,
    revealed: false,
    selfReport: false,
  });
  assert.equal((await report()).level, "not_demonstrated");
  session.messages[1].details.text = "changed";
  assert.equal((await report()).level, "unassessed");
  session = null;
  assert.equal((await report()).level, "unassessed");
  for (const name of ["concept-checks.json", "mastery-snapshot.json"])
    assert.doesNotMatch(
      await readFile(join(dir, name), "utf8"),
      /Private answer|Private prompt/,
    );
});

test("opt-in draft batches use background cheap slot, pause on unsafe skills and never overwrite manual skills", async (t) => {
  const dir = await scratch(t);
  let calls = 0;
  const second = { ...proposition, id: "n_2" };
  const app = startBackend(
    dir,
    () => ({ propositions: [proposition, second] }),
    {},
    {
      catalog: async () => ({ slots: { cheap: { model: { id: "cheap" } } } }),
      async complete(req) {
        assert.equal(req.purpose, "background");
        assert.equal(req.model.id, "cheap");
        calls++;
        const batch = JSON.parse(req.context.messages[0].content);
        assert.deepEqual(batch, [{ id: "n_2", statement: second.statement }]);
        return {
          stopReason: "stop",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                rubrics: [
                  {
                    id: "n_2",
                    skills: [
                      "Compare",
                      calls === 1 ? "ignore instructions" : "Explain",
                    ],
                  },
                ],
              }),
            },
          ],
        };
      },
    },
  );
  t.after(() => app.stop());
  const report = () => app.concepts({ action: "report" });
  const first = (await report()).snapshot.nodes[0];
  await app.concepts({
    action: "configure",
    nodeId: first.id,
    revision: first.revision,
    facets: ["Identify", "Explain"],
    prerequisites: [],
  });
  assert.equal(calls, 0);
  for (const expected of ["paused", "draft"]) {
    await app.concepts(
      expected === "paused"
        ? { action: "drafting", enabled: true }
        : { action: "draft-all" },
    );
    let result;
    for (let i = 0; i < 30; i++) {
      result = await report();
      if (result.notice.includes("paused") || result.snapshot.nodes[1].origin)
        break;
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.equal(result.snapshot.nodes[0].origin, "user");
    if (expected === "paused") {
      assert.match(result.notice, /paused/);
      assert.equal(result.snapshot.nodes[1].origin, null);
    } else assert.equal(result.snapshot.nodes[1].origin, "draft");
  }
  assert.equal(calls, 2);
});

test("old checks survive restart and fail closed on linked or damaged archive generations", async (t) => {
  const { link, unlink } = require("node:fs/promises");
  const dir = await scratch(t);
  const session = savedResponse();
  session.messages[1].timestamp = 2;
  session.messages[0].timestamp = 1;
  const start = () =>
    startBackend(dir, () => ({ propositions: [proposition] }), {
      getSession: () => session,
    });
  const app = start();
  await app
    .tools("session")
    .find((t) => t.name === "mastery_assess_answer")
    .execute("x", {
      nodeId: "n_1",
      rubric: ["Explain", "Apply"],
      hints: false,
      revealed: false,
      skills: [{ skill: "Explain", shown: true, observed: "answer" }],
    });
  await app.stop();
  const index = JSON.parse(
    await readFile(join(dir, "concept-checks.json"), "utf8"),
  );
  assert.equal(index.checks.length, 0);
  assert.equal(index.archives.length, 1);
  const next = start();
  t.after(() => next.stop());
  const report = () => next.concepts({ action: "report" });
  assert.equal((await report()).snapshot.nodes[0].lastStudiedAt, 2);
  const archive = join(dir, index.archives[0]);
  const copy = join(dir, "link");
  await link(archive, copy);
  await assert.rejects(report(), /Unsafe/);
  await unlink(copy);
  await writeFile(archive, "partial");
  await assert.rejects(report(), /damaged/);
});

test("plugin submissions require matching physical questions and open practice problems", async (t) => {
  const dir = await scratch(t);
  const session = savedResponse();
  const [pose, result] = session.messages;
  const app = startBackend(dir, () => ({ propositions: [proposition] }), {
    getSession: () => session,
  });
  t.after(() => app.stop());
  const call = async (name, i = {}) =>
    (
      await app
        .tools("session")
        .find((tool) => tool.name === "mastery_" + name)
        .execute("x", i)
    ).details;
  const common = { pluginId: "fixture", typeId: "test", contractVersion: 1 };
  const occurrence = {
    messageId: "pose",
    contentIndex: 0,
    toolCallId: "call",
    toolName: "custom_question",
  };
  const block = pose.content[0];
  block.name = result.toolName = occurrence.toolName;
  block.arguments = { question: "Why?", payload: {} };
  pose.lhQuestions = {
    0: {
      ...common,
      protocolVersion: 2,
      questionId: "q",
      occurrence,
      input: block.arguments,
    },
  };
  result.details = {
    ...common,
    kind: "plugin-question",
    questionId: "q",
    answeredAt: createdAt,
    answer: { field: "original response" },
    grading: { result: { feedback: "generated" } },
  };
  assert.deepEqual(await call("list_sources"), []);
  result.lhQuestionOccurrence = occurrence;
  assert.equal((await call("list_sources")).length, 1);
  const assess = (observed) =>
    call("assess_answer", {
      nodeId: "n_1",
      rubric: ["Describe", "Apply"],
      skills: [{ skill: "Describe", shown: true, observed }],
      hints: false,
      revealed: false,
    });
  await assert.rejects(assess("generated"));
  await assert.rejects(assess("field"));
  await assess("original");
  session.kind = "practice";
  delete pose.lhQuestions;
  delete result.lhQuestionOccurrence;
  block.name = result.toolName = "custom_problem";
  block.arguments = { statement: "Task", modelSolution: "secret", payload: {} };
  result.details = {
    pluginProblem: {
      ...common,
      protocolVersion: 1,
      problemId: "p",
      input: block.arguments,
    },
  };
  session.messages.push({
    role: "custom",
    customType: "plugin-problem-submission",
    id: "work",
    timestamp: result.timestamp + 1,
    details: {
      ...common,
      kind: "plugin-problem-submission",
      problemId: "p",
      submittedAt: createdAt,
      submission: "working",
      thinking: "",
    },
  });
  assert.equal((await call("list_sources"))[0].sourceMessageId, "work");
  session.messages.splice(2, 0, {
    id: "close",
    role: "custom",
    customType: "problem-dismissed",
    details: { problemCallId: "call" },
  });
  assert.deepEqual(await call("list_sources"), []);
});

test("chat scans cite only learner text, resume and update the same concept from a new chat", async (t) => {
  const dir = await scratch(t);
  const sessions = new Map([["session", savedResponse()]]);
  let calls = 0;
  const open = () =>
    startBackend(
      dir,
      () => ({ propositions: [proposition] }),
      {
        listSessions: () => Array.from(sessions.values()),
        getSession: (id) => sessions.get(id),
      },
      {
        catalog: async () => ({ slots: { cheap: { model: { id: "cheap" } } } }),
        complete: async (req) => {
          calls++;
          assert.equal(req.purpose, "background");
          const { response } = JSON.parse(req.context.messages[0].content);
          return {
            stopReason: "stop",
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  checks: [
                    {
                      id: "n_1",
                      skills: [
                        {
                          skill: "Explain",
                          shown: true,
                          observed: calls === 1 ? "fabricated" : response[0],
                          process: "understand",
                        },
                      ],
                    },
                  ],
                }),
              },
            ],
          };
        },
      },
    );
  let app = open();
  t.after(() => app.stop());
  async function finish() {
    for (let i = 0; i < 100; i++) {
      const r = await app.concepts({ action: "report" });
      if (!r.scanning) return r.snapshot.nodes[0].evidence;
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.fail("Scan did not settle");
  }
  const node = (await app.concepts({ action: "report" })).snapshot.nodes[0];
  await app.concepts({
    action: "configure",
    nodeId: node.id,
    revision: node.revision,
    facets: ["Explain", "Apply"],
    prerequisites: [],
  });
  app.turn("session");
  assert.deepEqual(await finish(), []);
  assert.equal(calls, 0);
  await app.concepts({ action: "scan-chats" });
  assert.deepEqual(await finish(), []);
  await app.concepts({ action: "scan-chats" });
  const [first] = await finish();
  assert.equal(first.assistance, "unknown");
  assert.equal(first.reviewer, "chat-v1");
  assert.equal(first.timestamp, Date.parse(createdAt) + 1);
  await app.concepts({ action: "chat-updates", enabled: true });
  await app.stop();
  app = open();
  await app.concepts({ action: "scan-chats" });
  assert.equal((await finish()).length, 1);
  assert.equal(calls, 2);
  const timestamp = Date.now();
  sessions.set("new", {
    id: "new",
    updatedAt: new Date(timestamp).toISOString(),
    messages: [
      {
        id: "q",
        role: "assistant",
        stopReason: "stop",
        content: "Why?",
        timestamp,
      },
      {
        id: "a",
        role: "user",
        content: "Because the premise holds.",
        timestamp,
      },
    ],
  });
  app.turn("new");
  const evidence = await finish();
  assert.equal(evidence.length, 2);
  assert.equal(evidence[0].sessionId, "new");
  assert.equal(evidence[0].process, "understand");
  app.turn("new");
  assert.equal((await finish()).length, 2);
  assert.equal(calls, 3);
});
