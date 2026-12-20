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

test('atomic entity store persists and reloads entities with schema version', async () => {
  const fs = new MemoryFileSystem();
  const store = await AtomicJsonEntityStore.open(fs, 'data/entities.json');
  await store.putEntity(entity('node:1'));
  await store.close();
  assert.equal(JSON.parse(fs.files.get('data/entities.json')).schemaVersion, 1);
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
