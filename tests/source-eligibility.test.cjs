const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyAssessmentSource } = require('../dist/build/application/assessment/source-eligibility.js');

const occurrence = { messageId: 'pose', toolCallId: 'call', toolName: 'quiz', contentIndex: 1 };
const identity = { id: 'submission', timestamp: 123, author: 'learner' };
const source = { sessionId: 'session', messageId: 'submission', originalTimestamp: 123 };
const question = overrides => ({
  ...identity, kind: 'question-answer', question: occurrence, prompt: ' Why? ', purpose: 'knowledge-check',
  answeredAt: '2026-01-02T00:00:00.000Z', dontKnow: false, selections: [], ...overrides,
});
const classify = message => classifyAssessmentSource('session', message);

test('a recorded selection is potentially assessable but not a learner quote or an independent answer', () => {
  const selections = [{ index: 2, label: 'Tutor wording', value: 'option-b' }];
  const message = question({ selections, thinking: 'Not a committed response', readingThinking: 'While reading' });
  assert.deepEqual(classify(message), {
    source, decision: 'candidate', kind: 'question-answer', assistance: 'unknown',
    task: { prompt: ' Why? ', occurrence }, answeredAt: message.answeredAt, selections, quoteSources: [],
  });
});

test('question text and other response remain distinct exact quote sources', () => {
  const result = classify(question({ text: ' First. ', other: '\nSecond.', thinking: 'Supplementary' }));
  assert.equal(result.decision, 'candidate');
  assert.deepEqual(result.quoteSources, [
    { channel: 'text', text: ' First. ' }, { channel: 'other', text: '\nSecond.' },
  ]);
});

test('non-answer and thinking-only channels do not proceed as question responses', () => {
  assert.deepEqual(classify(question({ dontKnow: true, text: 'Conflicting stale answer' })), {
    source, decision: 'exclude', reason: 'explicit-dont-know',
  });
  for (const fields of [{}, { readingThinking: 'I read this.' }, { thinking: 'My working.', text: ' ' }]) {
    assert.deepEqual(classify(question(fields)), { source, decision: 'exclude', reason: 'no-task-response' });
  }
});

test('ordinary learner prose and generic questions are deferred rather than treated as answers', () => {
  for (const text of ['Is this right?', 'I already know this.', 'My answer is four.']) {
    assert.deepEqual(classify({ ...identity, kind: 'text', text }), {
      source, decision: 'defer', reason: 'unclassified-prose',
    });
  }
  assert.deepEqual(classify(question({ purpose: 'unspecified', text: 'Please continue.' })), {
    source, decision: 'defer', reason: 'unspecified-question-purpose',
  });
  assert.deepEqual(classify(question({ prompt: ' ', text: 'A response' })), {
    source, decision: 'defer', reason: 'missing-task-prompt',
  });
  for (const author of ['tutor', 'system']) {
    assert.deepEqual(classify({ ...identity, kind: 'text', author, text: 'An answer' }), {
      source, decision: 'exclude', reason: 'not-learner',
    });
  }
});

test('practice working keeps the task and acknowledgement without implying a final answer', () => {
  const problem = { ...occurrence, toolName: 'problem' };
  assert.deepEqual(classify({ ...identity, kind: 'practice-thinking', problem,
    prompt: 'Solve this.', acknowledgementId: 'ack', text: ' Try substitution. ',
  }), {
    source, decision: 'candidate', kind: 'practice-working', assistance: 'unknown',
    task: { prompt: 'Solve this.', occurrence: problem }, acknowledgementId: 'ack',
    quoteSources: [{ channel: 'working', text: ' Try substitution. ' }],
  });
});
