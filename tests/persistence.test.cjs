const test = require('node:test');
const assert = require('node:assert/strict');
const { AtomicJsonEntityStore } = require('../dist/build/infrastructure/persistence/entity-store.js');

class MemoryFileSystem {
  files = new Map();
  failRenameTo;
  async readFile(path) { return this.files.get(path) ?? null; }
  async writeFile(path, contents) { this.files.set(path, contents); }
  async rename(from, to) {
    if (to === this.failRenameTo) throw new Error('rename failed');
    if (!this.files.has(from)) throw new Error(`missing temp file ${from}`);
    this.files.set(to, this.files.get(from));
    this.files.delete(from);
  }
  async remove(path) { this.files.delete(path); }
}

const entity = (id, title = 'Concept') => ({
  id, kind: 'node', hostId: id, title, description: 'Description', topicId: 'topic',
  contentHash: 'hash', version: 1, origin: 'host', createdAt: 1, updatedAt: 2,
});

const job = (id, overrides = {}) => ({
  id, type: 'historical_assessment', idempotencyKey: `history:${id}`, payload: {},
  priority: 0, maxAttempts: 2, availableAt: 100, ...overrides,
});

test('atomic entity store persists and reloads entities with schema version', async () => {
  const fs = new MemoryFileSystem();
  const store = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  await store.putEntity(entity('node:1'));
  await store.close();
  assert.deepEqual(JSON.parse(fs.files.get('data/entities.json')), {
    schemaVersion: 3, entities: [entity('node:1')], jobs: [],
  });
  const reopened = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  assert.deepEqual(await reopened.listHostEntities(), [entity('node:1')]);
});

test('store recovers from corrupt primary snapshot using backup', async () => {
  const fs = new MemoryFileSystem();
  const store = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  await store.putEntity(entity('node:1', 'Old'));
  await store.putEntity(entity('node:1', 'New'));
  fs.files.set('data/entities.json', '{broken');
  const recovered = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  assert.equal((await recovered.listHostEntities())[0].title, 'Old');
  fs.failRenameTo = 'data/entities.json';
  await assert.rejects(recovered.putEntity(entity('node:2')), /rename failed/);
  await recovered.close();
  const retried = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  assert.deepEqual(await retried.listHostEntities(), [entity('node:1', 'Old')]);
});

test('store rejects unknown schema versions and invalid records', async () => {
  const fs = new MemoryFileSystem();
  fs.files.set('data/entities.json', JSON.stringify({ schemaVersion: 9, entities: [] }));
  fs.files.set('data/entities.json.bak', JSON.stringify({ schemaVersion: 1, entities: [] }));
  await assert.rejects(AtomicJsonEntityStore.open(fs, 'data/entities.json'), /Unsupported entity-store schema version/);
  const emptyFs = new MemoryFileSystem();
  const store = await AtomicJsonEntityStore.open(emptyFs, 'data/entities.json');
  await assert.rejects(store.putEntities([entity('good'), { ...entity('bad'), version: 0 }]), /invalid entity/);
  assert.deepEqual(await store.listHostEntities(), []);
});

test('a failed batch is not visible or included in a subsequent successful write', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  const store = await AtomicJsonEntityStore.open(fs, path);
  await store.putEntity(entity('node:1'));
  fs.failRenameTo = path;
  await assert.rejects(store.putEntities([entity('node:1', 'Updated'), entity('node:2')]), /rename failed/);
  assert.deepEqual(await store.listHostEntities(), [entity('node:1')]);
  fs.failRenameTo = undefined;
  await store.putEntities([entity('node:3'), entity('node:4')]);
  await store.close();
  const reopened = await AtomicJsonEntityStore.open(fs, path);
  assert.deepEqual(await reopened.listHostEntities(), [entity('node:1'), entity('node:3'), entity('node:4')]);
});

test('v1 migrates to v3 and stays on disk until the first mutation and is backed up verbatim', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  const entities = [entity('node:1')];
  const original = JSON.stringify({ schemaVersion: 1, entities }, null, 2);
  fs.files.set(path, original);

  const store = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  assert.deepEqual(await store.listHostEntities(), entities);
  assert.equal(await store.getJob('first'), null);
  assert.equal(fs.files.get(path), original);
  assert.equal(fs.files.has(`${path}.bak`), false);

  fs.failRenameTo = path;
  await assert.rejects(store.enqueueJob(job('first')), /rename failed/);
  assert.equal(fs.files.get(path), original);
  assert.equal(fs.files.get(`${path}.bak`), original);
  assert.equal(await store.getJob('first'), null);
  fs.failRenameTo = undefined;

  const first = await store.enqueueJob(job('first'));
  assert.equal(fs.files.get(`${path}.bak`), original);
  assert.deepEqual(JSON.parse(fs.files.get(path)), { schemaVersion: 3, entities, jobs: [first] });
  await store.close();

  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  assert.deepEqual(await reopened.listHostEntities(), entities);
  assert.deepEqual(await reopened.getJob('first'), first);
});

test('job idempotency survives concurrent enqueue and restart', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  const duplicate = job('duplicate', { idempotencyKey: 'history:first', priority: 10 });
  const [first, second] = await Promise.all([
    store.enqueueJob(job('first')),
    store.enqueueJob(duplicate),
  ]);
  assert.equal(first.id, 'first');
  assert.deepEqual(second, first);
  assert.equal(await store.getJob('duplicate'), null);
  await store.close();

  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  assert.deepEqual(await reopened.enqueueJob(duplicate), first);
  await assert.rejects(reopened.enqueueJob(job('first', { idempotencyKey: 'history:other' })));
  assert.deepEqual(await reopened.getJob('first'), first);
  assert.equal(await reopened.getJob('duplicate'), null);
});

test('concurrent claims take distinct due jobs in priority, time, then id order', async () => {
  const fs = new MemoryFileSystem();
  let now = 100;
  const store = await AtomicJsonEntityStore.open(fs, 'data/entities.json', undefined, () => now);
  for (const request of [
    job('future', { priority: 10, availableAt: 101 }),
    job('low', { priority: 1, availableAt: 80 }),
    job('b', { priority: 2, availableAt: 95 }),
    job('a', { priority: 2, availableAt: 95 }),
    job('early', { priority: 2, availableAt: 90 }),
  ]) await store.enqueueJob(request);

  const claims = await Promise.all(Array.from({ length: 5 }, () => store.claimJob(20)));
  assert.deepEqual(claims.map(claim => claim?.job.id ?? null), ['early', 'a', 'b', 'low', null]);
  for (const { job: claimed, lease } of claims.slice(0, 4)) {
    assert.equal(claimed.status, 'running');
    assert.deepEqual(lease, { id: claimed.id, attemptCount: 1 });
  }
  now = 101;
  const future = await store.claimJob(20);
  assert.equal(future.job.id, 'future');
  assert.equal(await store.completeJob(future.lease), true);
  assert.equal((await store.getJob('future')).status, 'completed');
  assert.equal(await store.claimJob(20), null);
});

test('a minute of ready time outranks fresh priority across restart, but scheduled time does not', async () => {
  const fs = new MemoryFileSystem();
  let now = 100;
  const open = () => AtomicJsonEntityStore.open(fs, 'data/entities.json', undefined, () => now);
  const store = await open();
  await store.enqueueJob(job('old', { priority: -1 }));
  await store.enqueueJob(job('scheduled', { availableAt: 60_100 }));
  now += 59_999;
  await store.enqueueJob(job('interactive', { type: 'live_assessment', priority: 10 }));
  const first = await store.claimJob(100);
  assert.equal(first.job.id, 'interactive');
  await store.completeJob(first.lease);
  await store.close();
  now++;
  const reopened = await open();
  await reopened.enqueueJob(job('fresh', { priority: 100, availableAt: 0 }));
  assert.equal((await reopened.claimJob(100)).job.id, 'old');
  assert.equal((await reopened.claimJob(100)).job.id, 'fresh');
  assert.equal((await reopened.claimJob(100)).job.id, 'scheduled');
});

test('entity and job mutations share atomic writes; failed checkpoints do not leak', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  await Promise.all([store.putEntity(entity('node:1')), store.enqueueJob(job('first'))]);
  const { lease } = await store.claimJob(20);
  assert.equal(await store.checkpointJob(lease, { processed: 1, cursor: 'one' }, 30), true);
  const before = await store.getJob('first');
  const snapshot = fs.files.get(path);

  fs.failRenameTo = path;
  await assert.rejects(store.checkpointJob(lease, { processed: 2, cursor: 'two' }, 40), /rename failed/);
  assert.deepEqual(await store.getJob('first'), before);
  assert.equal(fs.files.get(path), snapshot);

  fs.failRenameTo = undefined;
  await store.putEntity(entity('node:2'));
  await store.close();
  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  assert.deepEqual(await reopened.listHostEntities(), [entity('node:1'), entity('node:2')]);
  assert.deepEqual(await reopened.getJob('first'), before);
});

test('checkpoint renewal and progress survive restart; expiry fences stale workers and exhausts attempts', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  let now = 100;
  const clock = () => now;
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  await store.enqueueJob(job('resumable'));
  const { lease } = await store.claimJob(10);
  const progress = { processed: 3, cursor: 'third' };
  now = 105;
  assert.equal(await store.checkpointJob(lease, progress, 20), true);
  await assert.rejects(store.checkpointJob(lease, { processed: 2, cursor: 'second' }, 100), /progress cannot move backwards/);
  await store.close();

  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  now = 111;
  assert.equal(await reopened.claimJob(10), null);
  assert.deepEqual((await reopened.getJob('resumable')).progress, progress);
  now = 126;
  assert.equal(await reopened.checkpointJob(lease, { processed: 4 }, 10), false);
  assert.equal(await reopened.completeJob(lease), false);
  assert.equal(await reopened.failJob(lease, 'network'), false);
  const resumed = await reopened.claimJob(10);
  assert.deepEqual(resumed.lease, { id: 'resumable', attemptCount: 2 });
  assert.deepEqual(resumed.job.progress, progress);
  assert.equal(await reopened.checkpointJob(lease, { processed: 4 }, 10), false);
  assert.equal(await reopened.completeJob(lease), false);
  assert.equal(await reopened.failJob(lease, 'network'), false);
  assert.deepEqual(await reopened.getJob('resumable'), resumed.job);

  now = 137;
  assert.equal(await reopened.claimJob(10), null);
  const exhausted = await reopened.getJob('resumable');
  assert.equal(exhausted.status, 'failed');
  assert.equal(exhausted.attemptCount, 2);
  assert.equal(await reopened.completeJob(resumed.lease), false);
});

test('retry waits until due; cancellation is terminal and invalidates a live lease', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  let now = 100;
  const clock = () => now;
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  const request = job('retry', { maxAttempts: 3 });
  await store.enqueueJob(request);
  const first = await store.claimJob(10);
  assert.equal(await store.failJob(first.lease, 'network', 120), true);
  const waiting = await store.getJob('retry');
  assert.equal(waiting.status, 'retry_wait');
  assert.equal(waiting.lastError, 'network');
  assert.equal(waiting.availableAt, 120);
  now = 119;
  assert.equal(await store.claimJob(10), null);
  now = 120;
  const second = await store.claimJob(10);
  assert.deepEqual(second.lease, { id: 'retry', attemptCount: 2 });

  assert.equal(await store.cancelJob('retry'), true);
  assert.equal(await store.checkpointJob(second.lease, { processed: 1 }, 10), false);
  assert.equal(await store.completeJob(second.lease), false);
  assert.equal(await store.failJob(second.lease, 'network', 140), false);
  assert.equal(await store.cancelJob('retry'), false);
  await store.close();

  now = 150;
  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  const cancelled = await reopened.getJob('retry');
  assert.equal(cancelled.status, 'cancelled');
  assert.deepEqual(await reopened.enqueueJob(request), cancelled);
  assert.equal(await reopened.claimJob(10), null);
});

test('job schema rejects invalid records and preserves the backup on recovery', async () => {
  const fs = new MemoryFileSystem();
  const path = 'data/entities.json';
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
  await assert.rejects(store.enqueueJob(job('invalid', { payload: { value: Infinity } })), /invalid job request/);
  const pending = await store.enqueueJob(job('first'));
  const safe = fs.files.get(path);
  await store.claimJob(10);
  const valid = JSON.parse(fs.files.get(path));
  await store.close();

  for (const jobs of [
    [{ ...valid.jobs[0], leaseExpiresAt: null }],
    [pending, { ...pending, id: 'other' }],
  ]) {
    fs.files.set(path, JSON.stringify({ ...valid, jobs }));
    const recovered = await AtomicJsonEntityStore.open(fs, path, undefined, () => 100);
    assert.deepEqual(await recovered.getJob('first'), pending);
    assert.equal(fs.files.get(`${path}.bak`), safe);
    await recovered.close();
  }
});


test('discovery claims only its type and atomically checkpoints a validated result', async () => {
  const fs = new MemoryFileSystem();
  const path = 'entities.json';
  const clock = () => 100;
  const pending = job('other');
  const v2 = JSON.stringify({ schemaVersion: 2, entities: [], jobs: [
    { ...pending, status: 'pending', attemptCount: 0, createdAt: 100, updatedAt: 100 },
  ] });
  fs.files.set(path, v2);
  const store = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  await store.enqueueJob(job('discover', { type: 'historical_discovery', payload: { sessionId: 's', updatedAt: 10, reviewRevision: 'r' } }));
  assert.equal(fs.files.get(`${path}.bak`), v2);
  const claim = await store.claimJob(10, 'historical_discovery');
  assert.equal(claim.job.id, 'discover');
  assert.equal((await store.getJob('other')).status, 'pending');
  await assert.rejects(store.completeJob(claim.lease), /requires a result/);
  await assert.rejects(store.completeHistoricalDiscovery(claim.lease, { outcome: 'session_missing', text: 'sensitive' }), /Invalid/);
  const result = { outcome: 'scanned', concepts: {}, reviewed: 1, deferred: 3, excluded: 4 };
  fs.failRenameTo = path;
  await assert.rejects(store.completeHistoricalDiscovery(claim.lease, result), /rename failed/);
  assert.equal((await store.getJob('discover')).discoveryResult, undefined);
  fs.failRenameTo = undefined;
  assert.equal(await store.completeHistoricalDiscovery(claim.lease, result), true);
  await store.close();
  const reopened = await AtomicJsonEntityStore.open(fs, path, undefined, clock);
  const completed = await reopened.getJob('discover');
  assert.equal(completed.status, 'completed');
  assert.deepEqual(completed.progress, { processed: 1 });
  assert.deepEqual(completed.discoveryResult, result);
});
