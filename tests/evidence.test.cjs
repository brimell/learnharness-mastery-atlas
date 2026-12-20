const test = require('node:test');
const assert = require('node:assert/strict');
const { validateEvidence, evidenceIdempotencyKey } = require('../dist/build/domain/evidence.js');

const message = {
  id: 'm1', sessionId: 's1', author: 'learner',
  text: 'A mitochondrion produces ATP through oxidative phosphorylation.', timestamp: 1234,
};
const target = {
  entityId: 'node:mitochondrion', rubricId: 'r1', rubricItemId: 'c1',
  dimension: 'factual', outcome: 'demonstrated',
  excerpts: ['produces ATP through oxidative phosphorylation'], reasoning: 'The response identifies the process and its function.',
};
const proposed = (overrides = {}) => ({
  id: 'e1', sessionId: 's1', messageId: 'm1', taskFingerprint: 'task1',
  contextFingerprint: 'context1', assistance: 'independent', targets: [target], ...overrides,
});
const known = new Set(['node:mitochondrion\0r1\0c1']);

test('valid learner evidence preserves original timestamp and supports Unicode-normalised quotes', () => {
  const composed = { ...message, text: 'The learner knows café metabolism.' };
  const result = validateEvidence(composed, proposed({ targets: [{ ...target, excerpts: ['cafe\u0301 metabolism'] }] }), known);
  assert.equal(result.originalTimestamp, 1234);
  assert.equal(result.sourceHash.length, 8);
  assert.equal(result.status, 'active');
});

test('rejects missing, non-learner, mismatched session and mismatched message sources', () => {
  assert.throws(() => validateEvidence(null, proposed(), known), /learner message/);
  assert.throws(() => validateEvidence({ ...message, author: 'tutor' }, proposed(), known), /learner message/);
  assert.throws(() => validateEvidence(message, proposed({ sessionId: 'other' }), known), /does not match/);
  assert.throws(() => validateEvidence(message, proposed({ messageId: 'other' }), known), /does not match/);
});

test('rejects fabricated quotations and unknown targets', () => {
  assert.throws(() => validateEvidence(message, proposed({ targets: [{ ...target, excerpts: ['invented quote'] }] }), known), /not present/);
  assert.throws(() => validateEvidence(message, proposed({ targets: [{ ...target, entityId: 'unknown' }] }), known), /unknown entity/);
});

test('rejects repeated criterion targets and requires rationale and elicited evidence', () => {
  assert.throws(() => validateEvidence(message, proposed({ targets: [target, target] }), known), /duplicate criterion/);
  assert.throws(() => validateEvidence(message, proposed({ targets: [{ ...target, reasoning: '  ' }] }), known), /reasoning is required/);
  assert.throws(() => validateEvidence(message, proposed({ targets: [{ ...target, outcome: 'demonstrated', excerpts: [] }] }), known), /supporting source excerpt/);
});

test('indeterminate target can abstain without a quotation but still requires rationale', () => {
  const result = validateEvidence(message, proposed({ targets: [{ ...target, outcome: 'indeterminate', excerpts: [] }] }), known);
  assert.equal(result.targets[0].outcome, 'indeterminate');
});

test('idempotency key is stable across target order and changes with source identity', () => {
  const first = validateEvidence(message, proposed(), known);
  const second = { ...first, targets: [...first.targets, { ...target, entityId: 'node:ATP', rubricId: 'r2', rubricItemId: 'c2' }] };
  const reversed = { ...second, targets: [...second.targets].reverse() };
  assert.equal(evidenceIdempotencyKey(second), evidenceIdempotencyKey(reversed));
  assert.notEqual(evidenceIdempotencyKey(first), evidenceIdempotencyKey(second));
  assert.notEqual(evidenceIdempotencyKey(first), evidenceIdempotencyKey({ ...first, messageId: 'm2' }));
});
