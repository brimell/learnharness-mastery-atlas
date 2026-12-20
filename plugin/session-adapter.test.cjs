const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { buildSync } = require('esbuild');

const [{ text: bundle }] = buildSync({
  entryPoints: [join(__dirname, 'session-adapter.ts')],
  bundle: true, write: false, format: 'esm', platform: 'node',
}).outputFiles;
const adapter = import(`data:text/javascript;base64,${Buffer.from(bundle).toString('base64')}`);
const updatedAt = '2026-01-02T00:00:00.000Z';
const timestamp = Date.parse(updatedAt);
const collect = async iterable => { const values = []; for await (const value of iterable) values.push(value); return values; };
const summary = id => ({ id, updatedAt, title: 'Not projected' });

async function mock(learning, signal = new AbortController().signal) {
  const { createSessionReader } = await adapter;
  return createSessionReader({ learning, signal });
}

test('session discovery only reads summaries and pages by ID within inclusive time bounds', async () => {
  let records = [summary('c'), { ...summary('old'), updatedAt: '2026-01-01T00:00:00.000Z' }, summary('a'), summary('b')];
  const reader = await mock({ listSessions: () => records, getSession: () => assert.fail('Discovery must not read transcripts') });
  const range = { fromTimestamp: timestamp, toTimestamp: timestamp };
  const page = await collect(reader.listSessions({ ...range, limit: 1 }));
  assert.deepEqual(page, [{ id: 'a', updatedAt: timestamp }]);
  records = [records[3], records[0], records[1]]; // Change order and remove the cursor record.
  assert.deepEqual(await collect(reader.listSessions({ ...range, cursor: page[0].id })), [
    { id: 'b', updatedAt: timestamp }, { id: 'c', updatedAt: timestamp },
  ]);
  await assert.rejects(collect(reader.listSessions({ limit: 0 })), /Invalid session query/);
  await assert.rejects(collect(reader.listSessions({ fromTimestamp: timestamp, toTimestamp: 0 })), /Invalid session query/);
});

test('session and message reads preserve source order, IDs, exact text and timestamps', async () => {
  const learner = { id: 'learner', role: 'user', timestamp, content: ' \nMy reasoning. ' };
  const tutor = { id: 'tutor', role: 'assistant', timestamp: timestamp + 1, content: [
    { type: 'thinking', thinking: 'Not transcript text' }, { type: 'text', text: 'A hint' },
  ] };
  const messages = [learner, tutor,
    { ...learner, id: 'multi', content: [{ type: 'text', text: 'One' }, { type: 'text', text: 'Two' }] },
    { ...learner, id: 'image-only', content: [{ type: 'image' }] },
    { ...learner, id: 'marker', role: 'custom', content: 'Model-facing guidance' },
    { ...learner, id: 'tool', role: 'toolResult', content: [{ type: 'text', text: 'Not proven learner text' }] },
  ];
  const reader = await mock({ getSession: id => id === 'a' ? { ...summary(id), messages, sideChats: [{ private: true }] } : null });
  const expectedLearner = { id: learner.id, kind: 'text', author: 'learner', text: learner.content, timestamp };
  assert.deepEqual(await reader.getSession('a'), {
    id: 'a', updatedAt: timestamp,
    messages: [expectedLearner, { id: 'tutor', kind: 'text', author: 'tutor', text: 'A hint', timestamp: tutor.timestamp }],
  });
  const lookup = reader.getMessage;
  assert.deepEqual(await lookup('a', 'learner'), expectedLearner);
  assert.equal(await lookup('a', 'marker'), null);
  assert.equal(await lookup('missing', 'learner'), null);
  assert.equal(await reader.getSession('missing'), null);
});

const call = (name, args, toolCallId = 'call-1') => ({
  id: 'pose', role: 'assistant', stopReason: 'toolUse', timestamp,
  content: [{ type: 'thinking', thinking: 'Not source text' }, { type: 'toolCall', id: toolCallId, name, arguments: args }],
});
const result = (toolName, details) => ({
  id: 'submission', role: 'toolResult', toolName, toolCallId: 'call-1', isError: false,
  content: [{ type: 'text', text: 'Model-facing serialization' }], details, timestamp: timestamp + 20,
});
const occurrence = toolName => ({ messageId: 'pose', contentIndex: 1, toolCallId: 'call-1', toolName });
const baseAnswer = { questionText: 'Why?', answers: [], dontKnow: false, answeredAt: updatedAt };

test('built-in answers keep separate learner channels and bound call provenance', async () => {
  const pose = call('quiz', {
    type: 'check', nodeId: 'node', question: ' Why? ', options: [{ label: 'Option A' }, { label: 'Option B' }],
    correctAnswer: 'Option A', explanation: 'Tutor explanation',
  });
  const details = {
    ...baseAnswer, tool: 'quiz', kind: 'quiz', answers: [{ index: 2, label: 'Option B', value: 'Option B' }],
    options: [{ index: 1, label: 'Option A' }, { index: 2, label: 'Option B' }], optionOrder: { A: 1, B: 2 },
    thinking: ' \nMy reasoning. ', note: 'Do not use the deprecated channel when current text exists',
    readingThinking: 'While reading…', committed: 'Tutor commitment', correct: false, explanation: 'Tutor explanation',
  };
  const submission = result('quiz', details);
  const learner = { id: 'learner', role: 'user', timestamp: timestamp + 29, content: 'A follow-up' };
  const reader = await mock({ getSession: id => ({ ...summary(id), messages: [pose, submission, learner] }) });
  const expected = {
    id: submission.id, timestamp: submission.timestamp, kind: 'question-answer', author: 'learner',
    question: occurrence('quiz'), prompt: ' Why? ', purpose: 'knowledge-check',
    answeredAt: updatedAt, dontKnow: false, selections: details.answers,
    taskContext: { kind: 'choice', multiSelect: false, options: [
      { index: 1, label: 'Option A', value: 'Option A' }, { index: 2, label: 'Option B', value: 'Option B' },
    ] },
    thinking: details.thinking, readingThinking: details.readingThinking,
  };
  assert.deepEqual((await reader.getSession('a')).messages, [
    expected, { id: learner.id, kind: 'text', author: 'learner', text: learner.content, timestamp: learner.timestamp },
  ]);
  assert.deepEqual(await reader.getMessage('a', submission.id), expected);
});

test('choice provenance binds the saved index, label and value to the displayed and authored options', async () => {
  const authored = [{ label: ' First ', value: ' a ' }, { label: 'Second' }];
  const args = { question: 'Why?', options: JSON.stringify(authored), multiSelect: true };
  const options = [{ index: 1, label: 'Second' }, { index: 2, label: 'First' }];
  const answers = [{ index: 1, label: 'Second', value: 'Second' }, { index: 2, label: 'First', value: 'a' }];
  const details = { ...baseAnswer, kind: 'quiz', options, answers };
  let messages;
  const reader = await mock({ getSession: id => ({ ...summary(id), messages }) });
  for (const optionOrder of [undefined, { A: 2, B: 1 }]) {
    messages = [call('quiz', args), result('quiz', { ...details, optionOrder })];
    const submission = await reader.getMessage('a', 'submission');
    assert.deepEqual(submission.selections, answers);
    assert.deepEqual(submission.taskContext, { kind: 'choice', multiSelect: true, options: answers });
  }
  for (const [label, input, response] of [
    ['missing display snapshot', args, { ...details, options: undefined }],
    ['wrong displayed index', args, { ...details, answers: [{ ...answers[0], index: 2 }] }],
    ['wrong value', args, { ...details, answers: [{ ...answers[0], value: 'a' }] }],
    ['inconsistent order', args, { ...details, optionOrder: { A: 1, B: 2 } }],
    ['duplicate order entry', args, { ...details, optionOrder: { A: 2, B: 2 } }],
    ['duplicate authored value', { ...args, options: [{ label: 'First', value: 'Second' }, authored[1]] }, details],
    ['multiple selections on single select', { ...args, multiSelect: false }, details],
    ['forged display option', args, { ...details, options: [{ index: 1, label: 'Other' }, options[1]] }],
    ['legacy ambiguous labels', { ...args, options: [{ label: 'First', value: 'b' }, authored[0]] },
      { ...details, options: [{ index: 1, label: 'First' }, options[1]], answers: [answers[1]] }],
  ]) {
    messages = [call('quiz', input), result('quiz', response)];
    assert.equal(await reader.getMessage('a', 'submission'), null, label);
  }

  messages = [call('ask_user_question', args), result('ask_user_question', { ...details, kind: 'ask' })];
  assert.equal(await reader.getMessage('a', 'submission'), null, 'ask display cannot reorder the authored options');
  const askSelection = { index: 1, label: 'First', value: 'a' };
  messages = [call('ask_user_question', args), result('ask_user_question', {
    ...details, kind: 'ask', options: [{ index: 1, label: 'First' }, { index: 2, label: 'Second' }], answers: [askSelection],
  })];
  assert.deepEqual((await reader.getMessage('a', 'submission')).selections, [askSelection]);
});

test('question projection handles native tool aliases, legacy notes, free text and explicit non-answers', async () => {
  for (const [tool, kind, fields] of [
    ['probe', 'quiz', { dontKnow: true }],
    ['recall', 'explain', { text: ' A response. ', note: ' Legacy thinking. ' }],
    ['explain', 'explain', { text: ' My explanation. ' }],
    ['ask_user_question', 'ask', { other: 'Other response' }],
  ]) {
    const submission = result(tool, { ...baseAnswer, kind, ...fields });
    const pose = call(tool, { question: 'Why?', ...(kind === 'explain' ? { correctAnswer: 'Because', details: ' Use the diagram description. ' } : {}),
      ...(kind === 'quiz' ? { options: [{ label: 'A' }, { label: 'B' }], correctAnswer: 'A', explanation: 'Because' } : {}) });
    const reader = await mock({ getSession: id => ({ ...summary(id), messages: [pose, submission] }) });
    const { note, ...channels } = fields;
    assert.deepEqual(await reader.getMessage('a', submission.id), {
      id: submission.id, timestamp: submission.timestamp, kind: 'question-answer', author: 'learner',
      question: occurrence(tool), prompt: 'Why?', purpose: kind === 'ask' ? 'unspecified' : 'knowledge-check',
      answeredAt: updatedAt, selections: [], dontKnow: false, ...channels,
      ...(kind === 'explain' ? { taskContext: { kind: 'free-text', details: ' Use the diagram description. ' } } : {}),
      ...(note ? { thinking: note } : {}),
    }, tool);
  }
});

test('a typed choice response is retained even when its task cannot be reconstructed for review', async () => {
  const options = [{ index: 1, label: 'A' }, { index: 2, label: 'B' }];
  const args = { question: 'Why?', options: [{ label: 'B' }, { label: 'A' }], details: 'Use the passage above.' };
  const details = { ...baseAnswer, kind: 'quiz', other: 'Neither option', options, optionOrder: { A: 2, B: 1 } };
  let pose = call('quiz', args);
  let submission = result('quiz', details);
  const reader = await mock({ getSession: id => ({ ...summary(id), messages: [pose, submission] }) });
  assert.deepEqual((await reader.getMessage('a', 'submission')).taskContext, {
    kind: 'choice', details: args.details, multiSelect: false,
    options: options.map(option => ({ ...option, value: option.label })),
  });
  for (const change of [{ options: undefined }, { optionOrder: { A: 1, B: 2 } }]) {
    submission = result('quiz', { ...details, ...change });
    const message = await reader.getMessage('a', 'submission');
    assert.equal(message.other, details.other);
    assert.equal(message.taskContext, undefined);
  }
  submission = result('quiz', details);
  pose = call('quiz', { ...args, details: ['not a saved details string'] });
  assert.equal((await reader.getMessage('a', 'submission')).taskContext, undefined);
});

test('unbound, interrupted, malformed or ambiguous tool results are not learner responses', async () => {
  const pose = call('explain', { question: 'Why?', correctAnswer: 'Because' });
  const data = { ...baseAnswer, kind: 'explain', text: 'Answer' };
  const answer = result('explain', data);
  const cases = {
    orphan: [answer], beforeCall: [answer, pose], wrongTool: [pose, { ...answer, toolName: 'recall' }],
    failedCall: [{ ...pose, stopReason: 'error' }, answer], interrupted: [pose, result('explain', undefined)],
    failedResult: [pose, { ...answer, isError: true }], dismissed: [pose, result('explain', { ...data, dismissed: true })],
    wrongKind: [pose, result('explain', { ...data, kind: 'quiz' })],
    wrongQuestion: [pose, result('explain', { ...data, questionText: 'When?' })],
    malformed: [pose, result('explain', { ...data, readingThinking: 42 })],
    invalidTimestamp: [pose, result('explain', { ...data, answeredAt: 'invalid' })],
    missingText: [pose, result('explain', { ...data, text: ' ' })],
    pluginAnswer: [pose, { ...answer, lhQuestionOccurrence: occurrence('explain') }],
    reusedCallId: [pose, answer, { ...call('unrelated', {}), id: 'later' }],
    duplicateResult: [pose, answer, { ...answer, id: 'duplicate' }],
  };
  for (const [name, messages] of Object.entries(cases)) {
    const reader = await mock({ getSession: id => ({ ...summary(id), messages }) });
    assert.deepEqual((await reader.getSession('a')).messages, [], name);
  }
});

test('practice markers project raw thinking only with an earlier acknowledged native pose', async () => {
  const pose = call('problem', { statement: 'Solve this.', mode: 'recall', modelSolution: 'Tutor solution' });
  const ack = { ...result('problem', null), id: 'ack' };
  const marker = (id, text, problemCallId = 'call-1') => ({
    id, role: 'custom', customType: 'practice-thinking', display: true, timestamp: timestamp + 25,
    content: `Your thinking:\n${text}`, details: { problemCallId, text, images: [{ type: 'image', data: 'not projected' }] },
  });
  const first = marker('first', ' \nMy working. ');
  const second = marker('second', 'My next step.');
  const invalid = [marker('empty', ' '), marker('orphan', 'Unbound', 'missing'), { ...marker('other', 'Not practice input'), customType: 'graph-context' }];
  let record = { ...summary('a'), kind: 'practice', messages: [pose, ack, first, ...invalid, second] };
  const reader = await mock({ getSession: () => record });
  const expected = m => ({
    id: m.id, kind: 'practice-thinking', author: 'learner', timestamp: m.timestamp,
    text: m.details.text, prompt: 'Solve this.', problem: occurrence('problem'), acknowledgementId: ack.id,
    taskContext: { kind: 'practice', mode: 'recall' },
  });
  assert.deepEqual((await reader.getSession('a')).messages, [expected(first), expected(second)]);
  assert.deepEqual(await reader.getMessage('a', first.id), expected(first));
  for (const [name, messages] of Object.entries({
    missingAck: [pose, first], lateAck: [pose, first, ack], failedAck: [pose, { ...ack, isError: true }, first],
    refusedAck: [pose, { ...ack, details: { ok: false } }, first], wrongTool: [pose, { ...ack, toolName: 'conclude' }, first],
    uncleanPose: [{ ...pose, stopReason: 'aborted' }, ack, first], ambiguous: [pose, ack, first, { ...pose, id: 'duplicate' }],
  })) {
    record = { ...record, messages };
    assert.equal(await reader.getMessage('a', first.id), null, name);
  }
  record = { ...record, kind: 'teach', messages: [pose, ack, first] };
  assert.equal(await reader.getMessage('a', first.id), null);
});

test('malformed or ambiguous saved records fail without yielding partial results', async () => {
  let records = [summary('a'), { ...summary('b'), updatedAt: 'invalid' }];
  const message = { id: 'dupe', role: 'user', timestamp, content: 'Synthetic' };
  let record = { ...summary('a'), messages: [message, { ...message, role: 'custom' }] };
  const reader = await mock({ listSessions: () => records, getSession: () => record });
  await assert.rejects(reader.listSessions({})[Symbol.asyncIterator]().next(), /Invalid saved session metadata/);
  records = [summary('a'), summary('a')];
  await assert.rejects(collect(reader.listSessions({})), /Duplicate saved session ID/);
  await assert.rejects(reader.getMessage('a', 'dupe'), /duplicate saved message ID/);
  record = { ...record, id: 'b' };
  await assert.rejects(reader.getSession('a'), /Invalid saved session record/);
  record = { ...summary('a'), messages: [{ ...message, timestamp: 'invalid' }] };
  await assert.rejects(reader.getSession('a'), /Invalid saved message timestamp/);
});

test('cancellation stops resumed iteration and prevents session access after abort', async () => {
  const controller = new AbortController();
  const reader = await mock({ listSessions: () => [summary('a'), summary('b')], getSession: () => assert.fail('Host was called after abort') }, controller.signal);
  const iterator = reader.listSessions({})[Symbol.asyncIterator]();
  assert.equal((await iterator.next()).value.id, 'a');
  controller.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  await assert.rejects(reader.getSession('a'), { name: 'AbortError' });

  const duringRead = new AbortController();
  const other = await mock({ getSession: () => { duringRead.abort(); return null; } }, duringRead.signal);
  await assert.rejects(other.getMessage('a', 'm'), { name: 'AbortError' });
});
