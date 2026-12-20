const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, readFile, readdir, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const dist = join(__dirname, "../dist");
const manifest = require(join(dist, "manifest.json"));

test("packaged frontend contributes a sidebar action that opens its registered view", async () => {
  const js = await readFile(join(dist, manifest.main), "utf8");
  const { activate } = await import(
    `data:text/javascript;base64,${Buffer.from(js).toString("base64")}`
  );
  const views = [],
    actions = [],
    placements = [],
    opened = [];
  const register = (entries) => (entry) => {
    entries.push(entry);
    return () => entries.pop();
  };
  const cleanups = [];
  activate({
    registerView: register(views),
    registerAction: register(actions),
    placeAction: register(placements),
    cleanup: (dispose) => cleanups.push(dispose),
    app: { openView: (id) => opened.push(id) },
  });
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

function startBackend(dataDirectory, graph) {
  const controller = new AbortController();
  const handlers = new Map();
  const cleanups = [];
  activate({
    dataDirectory,
    signal: controller.signal,
    learning: { graph },
    handle: (name, handler) => {
      handlers.set(name, handler);
      return () => handlers.delete(name);
    },
    cleanup: (dispose) => cleanups.push(dispose),
  });
  return {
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
