const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewNativeEvidenceProposal, resolveReviewedTaskScope } = require('../dist/build/index.js');

const occurrence = { messageId: 'pose', toolCallId: 'call', toolName: 'question', contentIndex: 1 };
const task = { prompt: 'Why does the ice melt?', occurrence };
const context = { kind: 'choice', multiSelect: false, details: 'Ice is placed in warm air.', options: [
  { index: 1, label: 'Pressure', value: 'pressure' }, { index: 2, label: 'Heat transfer', value: 'heat' },
] };
const response = {
  id: 'answer', timestamp: 100, kind: 'question-answer', author: 'learner', question: occurrence,
  purpose: 'knowledge-check', prompt: task.prompt, answeredAt: '2026-01-02T00:00:00.000Z', dontKnow: false,
  selections: [context.options[1]], taskContext: context,
  text: 'Ice takes in\nenergy.', other: 'from warmer air', thinking: 'unsubmitted inference',
};
const source = { sessionId: 'session', messageId: response.id, originalTimestamp: response.timestamp };
const criterion = { entityId: 'ice', rubricId: 'melting', rubricVersion: 2, rubricItemId: 'energy' };
const item = { id: criterion.rubricItemId, dimension: 'conceptual', criterion: 'Explains the transfer of energy',
  essential: true, acceptableEvidence: ['Energy enters from warmer surroundings'], insufficientEvidence: [], applicableContexts: [] };
const rubric = { id: criterion.rubricId, entityId: criterion.entityId, version: criterion.rubricVersion, entityVersion: 1,
  status: 'active', origin: 'user', createdAt: 50, items: [item] };
const approval = { reviewId: 'task-review', sessionId: source.sessionId, task: { ...task, context }, criteria: [criterion] };
const session = (messages = [response], id = source.sessionId) => ({ id, updatedAt: 200, messages });
const resolve = (review = approval, rubrics = [rubric], messages = [response]) =>
  resolveReviewedTaskScope(session(messages), source.messageId, review, rubrics);
const { scope } = resolve();
assert.ok(scope);
const quote = { kind: 'quote', channel: 'text', quote: 'in\nenergy' };
const selection = { kind: 'selection', index: 2 };
const target = { ...criterion, outcome: 'demonstrated', citations: [quote, selection] };
const proposal = { source, task, targets: [target] };
const review = (input, reviewed = scope, messages = [response]) =>
  reviewNativeEvidenceProposal(session(messages), source.messageId, reviewed, input);
const reject = reason => ({ decision: 'rejected', reason });
const defer = reason => ({ decision: 'deferred', reason });
const withTarget = changes => ({ ...proposal, targets: [{ ...target, ...changes }] });

test('verifies native quote spans and a saved display index without copying transcript or accepting model assistance or dimension', () => {
  const input = { ...withTarget({ dimension: 'transfer', reasoning: 'freeform model text' }), assistance: 'independent', taskReviewId: 'model-review' };
  assert.deepEqual(review(input), {
    decision: 'provenance-checked', taskReviewId: approval.reviewId, source, occurrence, assistance: 'unknown', targets: [{
      ...criterion, dimension: 'conceptual', proposedOutcome: 'demonstrated',
      citations: [{ kind: 'quote', channel: 'text', start: 10, end: 19 }, selection],
    }],
  });
  assert.equal(review(withTarget({ citations: [{ kind: 'quote', channel: 'other', quote: 'warmer' }] })).decision, 'provenance-checked');
});

test('requires a separately reviewed task scope and cannot take scope from the proposal', () => {
  for (const reviewed of [null, approval, { ...scope }, JSON.parse(JSON.stringify(scope))]) {
    assert.deepEqual(review({ ...proposal, criteria: scope.criteria }, reviewed), defer('unreviewed-task'));
  }
  const anotherSession = session([response], 'another');
  assert.deepEqual(reviewNativeEvidenceProposal(anotherSession, response.id, scope, proposal), defer('unreviewed-task'));
  for (const changed of [{ prompt: 'How does ice melt?' }, { question: { ...occurrence, contentIndex: 0 } }]) {
    assert.deepEqual(review(proposal, scope, [{ ...response, ...changed }]), defer('unreviewed-task'));
  }
  for (const changes of [{ entityId: 'other' }, { rubricId: 'other' }, { rubricVersion: 1 }, { rubricItemId: 'unelicited' }]) {
    assert.deepEqual(review({ ...proposal, targets: [target, { ...target, ...changes, outcome: 'not_demonstrated' }] }),
      reject('unelicited-criterion'));
  }
});

test('rejects stale, moved, ineligible or ambiguous source records', () => {
  for (const changes of [{ originalTimestamp: 99 }, { messageId: 'other' }, { sessionId: 'other' }]) {
    assert.deepEqual(review({ ...proposal, source: { ...source, ...changes } }), reject('unbound-proposal'));
  }
  for (const changedTask of [{ ...task, prompt: 'Different task' }, { ...task, occurrence: { ...occurrence, toolCallId: 'other' } }]) {
    assert.deepEqual(review({ ...proposal, task: changedTask }), reject('unbound-proposal'));
  }
  for (const messages of [[], [response, response], [{ ...response, dontKnow: true }],
    [{ ...response, purpose: 'unspecified' }], [{ ...response, timestamp: NaN }]]) {
    assert.deepEqual(review(proposal, scope, messages), defer('ineligible-source'));
  }
});

test('allows only exact quotes in one learner channel and indices actually selected there', () => {
  for (const citation of [null, { ...quote, quote: 'in energy' }, { ...quote, quote: 'energy.from warmer' },
    { ...quote, channel: 'other' }, { ...quote, quote: 'Heat transfer' }, { ...quote, quote: 'heat' },
    { ...quote, channel: 'thinking', quote: response.thinking }, { ...quote, quote: ' ' },
    { ...selection, index: 0 }, { ...selection, index: '2' }]) {
    assert.deepEqual(review(withTarget({ citations: [quote, citation] })), reject('unverified-citation'));
  }
  assert.deepEqual(review(proposal, scope, [{ ...response, selections: [] }]), reject('unverified-citation'));
});

test('practice working is quoted only from working, never as a question selection or acknowledgement', () => {
  const problem = { ...occurrence, toolName: 'problem' };
  const practiceTask = { ...task, occurrence: problem };
  const practiceContext = { kind: 'practice', mode: 'recall' };
  const working = { id: response.id, timestamp: response.timestamp, kind: 'practice-thinking', author: 'learner',
    problem, prompt: task.prompt, acknowledgementId: 'ack', text: response.text, taskContext: practiceContext };
  const practiceScope = resolve({ ...approval, task: { ...practiceTask, context: practiceContext } }, [rubric], [working]).scope;
  assert.ok(practiceScope);
  const check = citations => review({ ...withTarget({ citations }), task: practiceTask }, practiceScope, [working]);
  assert.equal(check([{ ...quote, channel: 'working' }]).decision, 'provenance-checked');
  for (const citation of [quote, selection, { ...quote, channel: 'working', quote: working.acknowledgementId }]) {
    assert.deepEqual(check([citation]), reject('unverified-citation'));
  }
});

test('rejects malformed batches and requires learner support for assessable outcomes', () => {
  for (const targets of [[], [null], [target, target], [{ ...target, outcome: 'mastered' }],
    [{ ...target, rubricVersion: '2' }], [{ ...target, citations: {} }]]) {
    assert.deepEqual(review({ ...proposal, targets }), reject('invalid-target'));
  }
  for (const outcome of ['demonstrated', 'partial', 'contradicted', 'not_demonstrated']) {
    assert.deepEqual(review(withTarget({ outcome, citations: [] })), reject('unverified-citation'));
  }
  const indeterminate = review(withTarget({ outcome: 'indeterminate', citations: [] }));
  assert.equal(indeterminate.targets[0].proposedOutcome, 'indeterminate');
  assert.deepEqual(review(withTarget({ outcome: 'indeterminate', citations: [null] })), reject('unverified-citation'));
});

test('resolves only explicit task approval against the exact active rubric and copies its dimension', () => {
  const submitted = structuredClone({ ...approval, criteria: [{ ...criterion, dimension: 'transfer' }] });
  const catalog = structuredClone([rubric]);
  const result = resolve(submitted, catalog);
  assert.equal(result.decision, 'reviewed');
  assert.deepEqual(result.scope.criteria, [{ ...criterion, dimension: 'conceptual' }]);
  submitted.task.occurrence.contentIndex = 5;
  submitted.task.context.options[0].label = 'Edited after review';
  catalog[0].items[0].dimension = 'transfer';
  assert.equal(result.scope.task.occurrence.contentIndex, occurrence.contentIndex);
  assert.equal(review(proposal, result.scope).targets[0].dimension, 'conceptual');
  assert.deepEqual(result.scope.task.context, context);
  for (const value of [result.scope, result.scope.task, result.scope.task.occurrence, result.scope.criteria, result.scope.criteria[0],
    result.scope.task.context, result.scope.task.context.options, result.scope.task.context.options[0]]) {
    assert.ok(Object.isFrozen(value));
  }
});

test('scope resolution defers for missing or mismatched approvals and ineligible submissions', () => {
  for (const input of [null, proposal, { ...approval, reviewId: ' ' }, { ...approval, sessionId: 'other' },
    { ...approval, task: { ...approval.task, prompt: 'Different prompt' } },
    ...Object.keys(occurrence).map(key => ({ ...approval, task: { ...approval.task, occurrence: { ...occurrence, [key]: 'other' } } }))]) {
    assert.deepEqual(resolve(input), defer('unreviewed-task'));
  }
  for (const messages of [[], [response, response], [{ ...response, dontKnow: true }], [{ ...response, timestamp: -1 }]]) {
    assert.deepEqual(resolve(approval, [rubric], messages), defer('ineligible-source'));
  }
});

test('task approval and issued scope both defer when saved context changes without a prompt or occurrence change', () => {
  for (const taskContext of [
    { ...context, details: 'Ice is placed in cold air.' }, { ...context, multiSelect: true },
    { ...context, options: [{ ...context.options[0], label: 'Changed distractor' }, context.options[1]] },
    { ...context, options: [...context.options].reverse() }, { ...context, kind: 'free-text' },
  ]) {
    const messages = [{ ...response, taskContext }];
    assert.deepEqual(resolve(approval, [rubric], messages), defer('unreviewed-task'));
    assert.deepEqual(review(proposal, scope, messages), defer('unreviewed-task'));
  }
  assert.deepEqual(resolve({ ...approval, task }), defer('unreviewed-task'));
  const noContext = [{ ...response, taskContext: undefined }];
  assert.deepEqual(resolve(approval, [rubric], noContext), defer('missing-task-context'));
  assert.deepEqual(review(proposal, scope, noContext), defer('unreviewed-task'));
  assert.ok(!JSON.stringify(review(proposal)).includes(context.details));
});

test('scope resolution is all-or-nothing for invalid, unavailable or ambiguous criteria', () => {
  for (const criteria of [[], null, [criterion, criterion], [criterion, null], [{ ...criterion, rubricVersion: 0 }]]) {
    assert.deepEqual(resolve({ ...approval, criteria }), defer('invalid-criteria'));
  }
  for (const catalog of [[], [rubric, rubric], [{ ...rubric, status: 'draft' }], [{ ...rubric, status: 'superseded' }],
    [{ ...rubric, entityId: 'other' }], [{ ...rubric, id: 'other' }], [{ ...rubric, version: 3 }],
    [{ ...rubric, items: [] }], [{ ...rubric, items: [item, item] }], [{ ...rubric, items: [{ ...item, dimension: 'other' }] }]]) {
    assert.deepEqual(resolve(approval, catalog), defer('unresolved-criterion'));
  }
  assert.deepEqual(resolve({ ...approval, criteria: [criterion, { ...criterion, rubricItemId: 'missing' }] }), defer('unresolved-criterion'));
  assert.equal(resolve(approval, [rubric, { ...rubric, version: 1, status: 'superseded' }]).decision, 'reviewed');
});

test('catalog membership alone does not approve a sibling rubric item', () => {
  const sibling = { ...item, id: 'transfer', dimension: 'transfer' };
  const catalog = [{ ...rubric, items: [item, sibling] }];
  const siblingCriterion = { ...criterion, rubricItemId: sibling.id };
  const input = { ...proposal, targets: [target, { ...target, ...siblingCriterion }] };
  assert.deepEqual(review(input, resolve(approval, catalog).scope), reject('unelicited-criterion'));
  const both = resolve({ ...approval, criteria: [criterion, siblingCriterion] }, catalog);
  assert.equal(both.decision, 'reviewed');
  assert.deepEqual(review(input, both.scope).targets.map(value => value.dimension), ['conceptual', 'transfer']);
});
