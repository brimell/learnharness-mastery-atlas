const test = require('node:test');
const assert = require('node:assert/strict');
const { projectCriterion, projectDimension } = require('../dist/build/domain/mastery.js');

const criterion = { id: 'c1', dimension: 'conceptual', essential: true };
const observation = (id, outcome, timestamp, taskFingerprint = id, assistance = 'independent') => ({
  id, criterionId: 'c1', outcome, assistance, timestamp, taskFingerprint, contextFingerprint: 'ctx-' + taskFingerprint,
});

test('no evidence remains unassessed, not zero mastery', () => {
  assert.equal(projectCriterion(criterion, []).level, 'unassessed');
});

test('single independent demonstration establishes competent with limited confidence', () => {
  const result = projectCriterion(criterion, [observation('e1', 'demonstrated', 10)]);
  assert.equal(result.level, 'competent');
  assert.equal(result.confidence, 'limited');
});

test('repeated equivalent task does not create independent corroboration', () => {
  const result = projectCriterion(criterion, [observation('e1', 'demonstrated', 10, 'same'), observation('e2', 'demonstrated', 20, 'same')]);
  assert.equal(result.level, 'competent');
  assert.equal(result.evidenceIds.length, 1);
});

test('later contradiction surfaces rather than averaging away', () => {
  const result = projectCriterion(criterion, [observation('e1', 'demonstrated', 10), observation('e2', 'contradicted', 20)]);
  assert.equal(result.level, 'not_demonstrated');
});

test('material assistance does not establish independent competence', () => {
  assert.equal(projectCriterion(criterion, [observation('e1', 'demonstrated', 10, 't1', 'substantial_hint')]).level, 'partial');
});

test('essential unassessed criterion prevents competent dimension summary', () => {
  const criteria = [criterion];
  const result = projectDimension('conceptual', criteria, []);
  assert.equal(result.level, 'unassessed');
  assert.equal(result.applicableCriteria, 1);
});
