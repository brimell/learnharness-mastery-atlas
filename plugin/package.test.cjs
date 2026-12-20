const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const dist = join(__dirname, '../dist');
const manifest = require(join(dist, 'manifest.json'));

test('packaged frontend contributes a sidebar action that opens its registered view', async () => {
  const js = await readFile(join(dist, manifest.main), 'utf8');
  const { activate } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
  const views = [], actions = [], placements = [], opened = [];
  const register = entries => entry => { entries.push(entry); return () => entries.pop(); };
  const cleanups = [];
  activate({
    registerView: register(views), registerAction: register(actions), placeAction: register(placements),
    cleanup: dispose => cleanups.push(dispose), app: { openView: id => opened.push(id) },
  });
  assert.equal(placements[0].location, 'sidebar');
  assert.equal(placements[0].actionId, actions[0].id);
  actions[0].run();
  assert.deepEqual(opened, [views[0].id]);
  for (const dispose of cleanups.reverse()) dispose();
  assert.deepEqual([views, actions, placements], [[], [], []]);
});

test('packaged backend exposes only proposition display fields and respects cancellation', () => {
  const { activate } = require(join(dist, manifest.backend));
  const idea = { id: 'n_1', name: 'Example', statement: '<b>Literal text</b>', aliases: [] };
  const controller = new AbortController();
  const handlers = new Map();
  const cleanups = [];
  activate({
    signal: controller.signal,
    learning: { graph: () => ({ nodes: [{ id: 'derived' }], propositions: [{ ...idea, provenance: ['not returned'] }] }) },
    handle: (name, handler) => { handlers.set(name, handler); return () => handlers.delete(name); },
    cleanup: dispose => cleanups.push(dispose),
  });
  const list = handlers.get('list-ideas');
  assert.deepEqual(list(null), [idea]);
  assert.throws(() => list({}), /no parameters/);
  controller.abort();
  assert.throws(() => list(null), { name: 'AbortError' });
  cleanups[0]();
  assert.equal(handlers.size, 0);
});
