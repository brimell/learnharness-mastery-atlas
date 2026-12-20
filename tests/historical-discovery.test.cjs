const test = require('node:test');
const assert = require('node:assert/strict');
const { AtomicJsonEntityStore, HistoricalDiscovery } = require('../dist/build/index.js');

const concept = (id, overrides = {}) => ({
  id, kind: 'node', title: 'Same title', description: '', contentHash: 'hash',
  version: 1, origin: 'user', createdAt: 1, updatedAt: 1, ...overrides,
});
const response = id => ({
  id, timestamp: 10, kind: 'question-answer', author: 'learner',
  question: { messageId: `pose-${id}`, toolCallId: 'call', toolName: 'recall', contentIndex: 0 },
  prompt: 'Explain the mechanism', purpose: 'knowledge-check', answeredAt: '2025-01-01T00:00:00.000Z',
  dontKnow: false, selections: [], text: 'private answer', taskContext: { kind: 'free-text' },
});
const rubric = (entityId, entityVersion = 1) => ({
  entityId, entityVersion, id: `rubric-${entityId}`, version: 1, status: 'active',
  items: [{ id: 'criterion', dimension: 'conceptual' }],
});
const approval = (sessionId, message, target) => ({
  reviewId: 'review', sessionId, task: { prompt: message.prompt, context: message.taskContext, occurrence: message.question },
  criteria: [{ entityId: target.entityId, rubricId: target.id, rubricVersion: target.version, rubricItemId: 'criterion' }],
});
const request = { conceptId: 'selected', reviewRevision: 'r1' };

async function fixture() {
  const files = new Map();
  const fs = {
    async readFile(path) { return files.get(path) ?? null; },
    async writeFile(path, data) { files.set(path, data); },
    async rename(from, to) { files.set(to, files.get(from)); files.delete(from); },
    async remove(path) { files.delete(path); },
  };
  let now = 1000;
  const clock = () => now;
  const open = () => AtomicJsonEntityStore.open(fs, 'data.json', undefined, clock);
  const store = await open();
  await store.putEntities([concept('selected'), concept('elsewhere'), concept('archived', { archivedAt: 0 })]);
  const selectedRubric = rubric('selected');
  const otherRubric = rubric('elsewhere');
  const oldSelectedRubric = { ...rubric('selected', 0), version: 2 };
  const [matched, outside, pending, stale, excluded, old] = ['one', 'two', 'three', 'four', 'five', 'six'].map(response);
  excluded.dontKnow = true;
  const sessions = new Map([
    ['a', { id: 'a', updatedAt: 100, messages: [matched, outside, pending, stale, excluded, old] }],
    ['b', { id: 'b', updatedAt: 200, messages: [] }],
    ['c', { id: 'c', updatedAt: 300, messages: [] }],
  ]);
  const reads = [];
  const host = {
    async *listSessions({ cursor, limit, fromTimestamp, toTimestamp }) {
      const page = [...sessions.values()].filter(({ id, updatedAt }) =>
        (!cursor || id > cursor) && updatedAt >= (fromTimestamp ?? 0) && updatedAt <= (toTimestamp ?? Infinity));
      for (const { id, updatedAt } of page.slice(0, limit)) yield { id, updatedAt };
    },
    async getSession(id) { reads.push(id); return sessions.get(id) ?? null; },
  };
  const reviews = {
    async read(id) {
      return { activeRubrics: [selectedRubric, otherRubric, oldSelectedRubric], approvalsByMessageId: id !== 'a' ? new Map() : new Map([
        [matched.id, approval(id, matched, selectedRubric)],
        [outside.id, approval(id, outside, otherRubric)],
        [old.id, approval(id, old, oldSelectedRubric)],
        [stale.id, { ...approval(id, stale, selectedRubric), task: { prompt: 'edited prompt' } }],
      ]) };
    },
  };
  const create = (jobStore = store, reader = host, reviewReader = reviews, random = () => 0.5) =>
    new HistoricalDiscovery(reader, jobStore, reviewReader, jobStore, clock, random);
  return { files, store, open, clock, tick: ms => { now += ms; }, host, reviews, sessions, reads, create, discovery: create() };
}

const counts = { outcome: 'scanned', concepts: { selected: { conceptVersion: 1, matched: 1, deferred: 1 }, elsewhere: { conceptVersion: 1, matched: 1, deferred: 0 } }, reviewed: 3, deferred: 2, excluded: 1 };

test('dry run is read-only, paged, bounded, and matches by reviewed criterion, not title or wording', async () => {
  const { files, reads, discovery } = await fixture();
  const before = files.get('data.json');
  const page = await discovery.preview({ ...request, limit: 1, toTimestamp: 200 });
  assert.deepEqual(page.sessions, [{ sessionId: 'a', updatedAt: 100, result: { outcome: 'scanned', concepts: { selected: counts.concepts.selected }, reviewed: 2, deferred: 2, excluded: 1 } }]);
  assert.deepEqual(reads, ['a']);
  assert.equal(page.nextCursor, 'a');
  const next = await discovery.preview({ ...request, limit: 1, toTimestamp: 200, cursor: page.nextCursor });
  assert.equal(next.nextCursor, undefined);
  assert.deepEqual(next.sessions.map(s => s.sessionId), ['b']);
  const other = await discovery.preview({ ...request, conceptId: 'elsewhere', limit: 1 });
  assert.equal(other.sessions[0].result.outcome, 'scanned');
  for (const conceptId of ['missing', 'archived']) await assert.rejects(discovery.preview({ ...request, conceptId }), /active concept/);
  await assert.rejects(discovery.preview({ ...request, limit: 21 }), /Invalid/);
  await assert.rejects(discovery.enqueue({ ...page }), /Preview/);
  assert.equal(files.get('data.json'), before);
});

test('repeat discovery is idempotent per concept, saved timestamp and review revision; stores no transcript', async () => {
  const { discovery, store, files, open, create } = await fixture();
  const preview = await discovery.preview({ ...request, limit: 1 });
  const queued = await discovery.enqueue(preview);
  assert.deepEqual(await discovery.enqueue(preview), queued);
  const finished = await discovery.runNext();
  assert.equal(finished.status, 'completed');
  assert.deepEqual(finished.discoveryResult, counts);
  assert.equal(await discovery.runNext(), null);
  assert.doesNotMatch(files.get('data.json'), /private answer|Explain the mechanism|pose-one/);
  await store.close();
  const reopened = await open();
  const restarted = create(reopened);
  assert.deepEqual(await restarted.enqueue(await restarted.preview({ ...request, limit: 1 })), [finished]);
  const [revision] = await restarted.enqueue(await restarted.preview({ ...request, reviewRevision: 'r2', limit: 1 }));
  const [otherConcept] = await restarted.enqueue(await restarted.preview({ ...request, conceptId: 'elsewhere', limit: 1 }));
  assert.equal(revision.id === finished.id, false);
  assert.equal(otherConcept.id, finished.id);
});

test('cancellation fences a blocked scan and interruption resumes after restart without replaying completed jobs', async () => {
  const { discovery, store, open, create, host, tick } = await fixture();
  const [first, second, third] = await discovery.enqueue(await discovery.preview(request));
  const stop = new AbortController();
  const blocked = create(store, {
    ...host, getSession(id) { stop.abort(); return host.getSession(id); },
  });
  await assert.rejects(blocked.runNext(stop.signal), { name: 'AbortError' });
  const jobs = [first, second, third];
  const interrupted = (await Promise.all(jobs.map(({ id }) => store.getJob(id)))).find(job => job.status === 'running');
  assert.ok(interrupted);
  await store.close();
  const reopened = await open();
  tick(60_000);
  const restarted = create(reopened);
  let reviewReads = 0;
  const cancelling = create(reopened, {
    ...host, async getSession(id) {
      const job = jobs.find(entry => entry.payload.sessionId === id);
      assert.equal(await restarted.cancel(job.id), true);
      return host.getSession(id);
    },
  }, { async read() { reviewReads++; throw new Error('unexpected review'); } });
  const cancelled = await cancelling.runNext();
  assert.equal(reviewReads, 0);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.discoveryResult, undefined);
  assert.equal((await restarted.runNext()).status, 'completed');
  const recovered = await restarted.runNext();
  assert.equal(recovered.id, interrupted.id);
  assert.equal(recovered.attemptCount, 2);
  assert.equal(recovered.status, 'completed');
  assert.equal(await restarted.runNext(), null);
});

test('edited or missing sessions and changed concepts are not substituted; rediscovery uses new timestamp', async () => {
  const { sessions, store, discovery } = await fixture();
  const jobs = await discovery.enqueue(await discovery.preview(request));
  sessions.get('a').updatedAt++;
  sessions.delete('b');
  for (let i = 0; i < jobs.length; i++) await discovery.runNext();
  assert.deepEqual((await store.getJob(jobs[0].id)).discoveryResult, { outcome: 'session_changed' });
  assert.deepEqual((await store.getJob(jobs[1].id)).discoveryResult, { outcome: 'session_missing' });
  const preview = await discovery.preview({ ...request, limit: 1 });
  const [changed] = await discovery.enqueue(preview);
  assert.notEqual(changed.id, jobs[0].id);
  await store.putEntity(concept('selected', { version: 2 }));
  await assert.rejects(discovery.enqueue(preview), /concept changed/);
  assert.equal((await discovery.runNext()).discoveryResult.outcome, 'scanned');
});

test('persists jittered retry deadlines and resumes only when due after restart', async () => {
  for (const [sample, delay] of [[0, 500], [0.5, 750], [0.9999, 1000]]) {
    const { discovery, create, store, open, host, clock, tick } = await fixture();
    const [job] = await discovery.enqueue(await discovery.preview({ ...request, limit: 1 }));
    const failing = create(store, { ...host, async getSession() { throw new Error(); } }, undefined, () => sample);
    assert.equal((await failing.runNext()).availableAt, clock() + delay);
    const restarted = create(await open());
    tick(delay - 1);
    assert.equal(await restarted.runNext(), null);
    tick(1);
    const completed = await restarted.runNext();
    assert.equal(completed.id, job.id);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.attemptCount, 2);
  }
});

test('caps sessions and retries read failures only to the configured limit', async () => {
  const { sessions, store, host, discovery, create, tick } = await fixture();
  const [job] = await discovery.enqueue(await discovery.preview({ ...request, limit: 1 }));
  const failing = create(store, { ...host, async getSession() { throw new Error('private host text'); } });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const current = await failing.runNext();
    assert.equal(current.id, job.id);
    assert.equal(current.attemptCount, attempt);
    assert.equal(current.lastError, 'discovery');
    assert.equal(current.status, attempt === 3 ? 'failed' : 'retry_wait');
    assert.equal(await failing.runNext(), null);
    if (attempt < 3) {
      const delay = 750 * 2 ** (attempt - 1);
      assert.equal(current.availableAt - current.updatedAt, delay);
      tick(delay);
    }
  }
  sessions.get('a').messages = Array.from({ length: 2001 }, (_, i) => response(String(i)));
  const preview = await discovery.preview({ ...request, limit: 1 });
  assert.deepEqual(preview.sessions[0].result, { outcome: 'session_too_large' });
  assert.deepEqual(await discovery.enqueue(preview), []);
});

test('groups reviewed concepts under their sessions and selects one concept or the whole session', async () => {
  const { discovery, store, sessions, reviews } = await fixture();
  const matched = sessions.get('a').messages[0];
  const multi = response('multi');
  multi.question.messageId = 'pose-multi';
  sessions.set('a', { ...sessions.get('a'), messages: [matched, multi] });
  const selectedRubric = rubric('selected');
  const otherRubric = rubric('elsewhere');
  const both = {
    reviewId: 'both', sessionId: 'a', task: { prompt: multi.prompt, context: multi.taskContext, occurrence: multi.question },
    criteria: [
      { entityId: 'selected', rubricId: selectedRubric.id, rubricVersion: 1, rubricItemId: 'criterion' },
      { entityId: 'elsewhere', rubricId: otherRubric.id, rubricVersion: 1, rubricItemId: 'criterion' },
    ],
  };
  reviews.read = async id => ({
    activeRubrics: [selectedRubric, otherRubric],
    approvalsByMessageId: id === 'a' ? new Map([[matched.id, approval('a', matched, selectedRubric)], [multi.id, both]]) : new Map(),
  });
  const preview = await discovery.previewSessions({ reviewRevision: 'r-group', limit: 1 });
  assert.equal(preview.sessions[0].sessionId, 'a');
  assert.deepEqual(preview.sessions[0].concepts.map(({ conceptId, matched: count }) => [conceptId, count]), [
    ['elsewhere', 1], ['selected', 2],
  ]);
  assert.deepEqual(preview.sessions[0].result, { outcome: 'scanned', reviewed: 2, deferred: 0, excluded: 0 });

  const selected = await discovery.enqueueSelection(preview, [{ sessionId: 'a', conceptId: 'selected' }]);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].payload.sessionId, 'a');
  assert.equal(selected[0].payload.conceptId, undefined);
  const all = await discovery.enqueueSelection(preview, [{ sessionId: 'a' }]);
  assert.equal(all.length, 1);
  assert.equal(all[0].payload.sessionId, 'a');
  const mixed = await discovery.enqueueSelection(preview, [
    { sessionId: 'a' }, { sessionId: 'a', conceptId: 'selected' },
  ]);
  assert.equal(mixed.length, 1);
  await assert.rejects(discovery.enqueueSelection({ ...preview }, [{ sessionId: 'a' }]), /Preview/);
  await assert.rejects(discovery.enqueueSelection(preview, [{ sessionId: 'a', conceptId: 'not-in-session' }]), /reviewed concept/);
  await assert.rejects(discovery.enqueueSelection(preview, [{ sessionId: 'b' }]), /previewed session/);
  assert.equal((await store.getJob(selected[0].id)).status, 'pending');
  const completed = await discovery.runNext();
  assert.deepEqual(Object.keys(completed.discoveryResult.concepts).sort(), ['elsewhere', 'selected']);
});
