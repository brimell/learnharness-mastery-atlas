const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewAssessmentAssistance } = require('../dist/build/application/assessment/assistance-review.js');

const occurrence = { messageId: 'pose', toolCallId: 'call', toolName: 'explain', contentIndex: 0 };
const prompt = 'Why does the ice melt?';
const response = {
  id: 'response', timestamp: 100, kind: 'question-answer', author: 'learner', question: occurrence,
  purpose: 'knowledge-check', prompt, answeredAt: '2026-01-02T00:00:00.000Z',
  dontKnow: false, selections: [], text: 'The ice takes in energy.',
};
const hint = { id: 'hint', timestamp: 101, kind: 'text', author: 'tutor', text: 'Think about\nenergy first.' };
const proposal = {
  level: 'substantial_hint', source: { sessionId: 'session', messageId: response.id, originalTimestamp: response.timestamp },
  task: { prompt, occurrence }, support: { messageId: hint.id, quote: 'about\nenergy' },
};
const review = (messages, input, id = response.id) => reviewAssessmentAssistance({ id: 'session', updatedAt: 105, messages }, id, input);
const unknown = reason => ({ decision: 'unknown', assistance: 'unknown', reason });

test('a positive assistance proposal binds to the saved source and exact preceding tutor text, not clock order', () => {
  assert.deepEqual(review([hint, response], proposal), {
    decision: 'provenance-checked', proposedAssistance: 'substantial_hint', source: proposal.source,
    support: { messageId: hint.id, originalTimestamp: hint.timestamp },
  });
});

test('absence of visible assistance cannot establish independence', () => {
  for (const level of ['independent', 'unknown', 'other']) {
    assert.deepEqual(review([hint, response], { ...proposal, level }), unknown('unbound-proposal'));
  }
  for (const input of [null, [], {}, undefined]) {
    assert.deepEqual(review([response], input), unknown('unbound-proposal'));
  }
  assert.deepEqual(review([response], proposal), unknown('unverified-support'));
});

test('stale or cross-source proposals cannot attach to another submission or task', () => {
  for (const source of [{ sessionId: 'other' }, { messageId: 'another-response' }, { originalTimestamp: 99 }]) {
    assert.deepEqual(review([hint, response], { ...proposal, source: { ...proposal.source, ...source } }), unknown('unbound-proposal'));
  }
  for (const changed of [{ prompt: 'Why does the water freeze?' }, { question: { ...occurrence, contentIndex: 1 } }]) {
    assert.deepEqual(review([hint, { ...response, ...changed }], proposal), unknown('unbound-proposal'));
  }
});

test('later, ambiguous, non-tutor and inexact citations do not substantiate assistance', () => {
  for (const messages of [
    [response, { ...hint, timestamp: 98 }], [hint, response, hint], [{ ...hint, author: 'learner' }, response],
    [{ ...hint, author: 'system' }, response], [{ ...hint, text: 'Think about energy first.' }, response],
    [{ ...response, id: hint.id }, response],
  ]) {
    assert.deepEqual(review(messages, proposal), unknown('unverified-support'));
  }
  for (const quote of ['', '\n ', 'fabricated', null]) {
    assert.deepEqual(review([hint, response], { ...proposal, support: { ...proposal.support, quote } }), unknown('unverified-support'));
  }
});

test('a citation cannot turn deferred or excluded messages into candidates', () => {
  const { id, timestamp, author, text } = response;
  for (const messages of [
    [hint], [hint, response, response], [hint, { ...response, dontKnow: true }],
    [hint, { ...response, purpose: 'unspecified' }], [hint, { id, timestamp, author, text, kind: 'text' }],
  ]) {
    assert.deepEqual(review(messages, proposal), unknown('ineligible-source'));
  }
});

test('practice working can bind to a preceding prompt without treating the acknowledgement as tutor text', () => {
  const problem = { ...occurrence, toolName: 'problem' };
  const ack = { ...hint, id: 'ack', author: 'system' };
  const working = {
    id: response.id, timestamp: response.timestamp, kind: 'practice-thinking', author: 'learner',
    problem, prompt, acknowledgementId: ack.id, text: response.text,
  };
  const input = { ...proposal, task: { prompt, occurrence: problem }, level: 'minor_prompt' };
  assert.equal(review([hint, ack, working], input).proposedAssistance, 'minor_prompt');
  assert.deepEqual(review([hint, ack, working], { ...input, support: { ...input.support, messageId: ack.id } }), unknown('unverified-support'));
});
