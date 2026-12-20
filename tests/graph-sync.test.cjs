const test = require('node:test');
const assert = require('node:assert/strict');
const { listActiveGraphNodes, reconcileGraph } = require('../dist/build/application/graph-sync/reconcile.js');

class Store {
  entities = [];
  async listHostEntities() { return this.entities; }
  async putEntities(entities) {
    for (const entity of entities) {
      const index = this.entities.findIndex(item => item.id === entity.id);
      if (index < 0) this.entities.push(entity);
      else this.entities[index] = entity;
    }
  }
}
async function* rows(values) { yield* values; }
const host = (overrides = {}) => ({ id: 'n1', title: 'Cell', description: 'Basic cell unit', topicId: 'biology', updatedAt: 10, ...overrides });

test('inserts graph nodes with stable identity and deterministic content hash', async () => {
  const store = new Store();
  const result = await reconcileGraph(rows([host()]), store, 100);
  assert.deepEqual(result.inserted, ['node:n1']);
  assert.equal(store.entities[0].version, 1);
  assert.equal(store.entities[0].origin, 'host');
});

test('unchanged reconciliation is idempotent; semantic edit increments version', async () => {
  const store = new Store();
  await reconcileGraph(rows([host()]), store, 100);
  const unchanged = await reconcileGraph(rows([host()]), store, 200);
  assert.equal(unchanged.unchanged, 1);
  assert.equal(store.entities[0].version, 1);
  await reconcileGraph(rows([host({ description: 'A basic cell unit' })]), store, 300);
  assert.equal(store.entities[0].version, 2);
  assert.equal(store.entities[0].createdAt, 100);
});

test('missing host nodes are archived, and rediscovered nodes restore identity', async () => {
  const store = new Store();
  await reconcileGraph(rows([host()]), store, 100);
  const archived = await reconcileGraph(rows([]), store, 200);
  assert.deepEqual(archived.archived, ['node:n1']);
  assert.equal(store.entities[0].archivedAt, 200);
  await reconcileGraph(rows([host()]), store, 300);
  assert.equal(store.entities[0].id, 'node:n1');
  assert.equal(Object.hasOwn(store.entities[0], 'archivedAt'), false);
});

test('rejects duplicate host IDs rather than partially treating an incomplete scan as deletion', async () => {
  const store = new Store();
  await assert.rejects(reconcileGraph(rows([host(), host()]), store, 100), /duplicate identifier/);
  assert.deepEqual(store.entities, []);
});

test('an interrupted scan neither updates discovered nodes nor archives missing nodes', async () => {
  const store = new Store();
  await reconcileGraph(rows([host(), host({ id: 'n2' })]), store, 100);
  const before = structuredClone(store.entities);
  async function* interrupted() {
    yield host({ title: 'New title' });
    throw new Error('scan interrupted');
  }
  await assert.rejects(reconcileGraph(interrupted(), store, 200), /scan interrupted/);
  assert.deepEqual(store.entities, before);
});

test('alias additions update search metadata without reversioning the proposition', async () => {
  const store = new Store();
  const graphNode = host({ createdAt: 10, updatedAt: undefined, topicId: undefined, aliases: [] });
  await reconcileGraph(rows([graphNode]), store, 100);
  await reconcileGraph(rows([{ ...graphNode, aliases: ['Cytology'] }]), store, 200);
  const [entity] = await listActiveGraphNodes(store);
  assert.equal(entity.version, 1);
  assert.equal(entity.createdAt, 10);
  assert.equal(entity.updatedAt, 200);
  assert.deepEqual(entity.aliases, ['Cytology']);
  assert.equal(Object.hasOwn(entity, 'topicId'), false);
});

test('proposition reconciliation does not archive other host entity kinds', async () => {
  const store = new Store();
  await reconcileGraph(rows([host()]), store, 100);
  store.entities.push({ ...store.entities[0], id: 'relationship:n1', kind: 'relationship' });
  const result = await reconcileGraph(rows([]), store, 200);
  assert.deepEqual(result.archived, ['node:n1']);
  assert.deepEqual(await listActiveGraphNodes(store), []);
  assert.equal(store.entities[1].archivedAt, undefined);
});

test('rejects invalid timestamps and required fields', async () => {
  const store = new Store();
  await assert.rejects(reconcileGraph(rows([host({ updatedAt: NaN })]), store, 100), /invalid updatedAt/);
  await assert.rejects(reconcileGraph(rows([host({ title: ' ' })]), store, 100), /non-empty/);
});
