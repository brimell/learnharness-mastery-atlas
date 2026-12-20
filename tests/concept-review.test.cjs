const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  ConceptReview,
  validateLedger,
} = require("../dist/build/application/assessment/concept-review");
const digest = (x) =>
  require("node:crypto")
    .createHash("sha256")
    .update(JSON.stringify(x))
    .digest("hex");
const nodes = ["a", "b", "c"].map((id) => ({ id, name: id, statement: id }));
const make = () =>
  new ConceptReview(
    { schemaVersion: 1, rubrics: [], checks: [], drafting: false },
    nodes,
    digest,
    50 * 86400000,
  );
const facets = ["Describe", "Apply"];
const a = {
  sessionId: "s",
  messageId: "m",
  timestamp: 1,
  sourceHash: digest("answer"),
  taskFingerprint: digest("task"),
  contextFingerprint: digest("context"),
  quotes: ["exact answer"],
  incorrect: false,
};
const input = {
  skills: facets.map((skill) => ({ skill, observed: "exact", shown: true })),
  hints: false,
  revealed: false,
  independent: true,
};
test("calibration protects user locks and prior versions, checks graph cycles", () => {
  const s = make();
  s.calibrate("a", facets, ["b"], "draft");
  s.calibrate("a", facets, ["b"], "user");
  assert.equal(s.active.get("a").origin, "draft");
  s.calibrate("a", facets, ["b"], "user", "", true);
  assert.throws(() => s.calibrate("a", facets, [], "tutor"));
  s.calibrate("b", facets, ["c"], "tutor");
  for (const id of ["a", "unknown", "c"])
    assert.throws(() => s.calibrate("c", facets, [id], "user"));
  assert.throws(() => s.calibrate("b", ["Apply", "Explain"], [], "tutor"));
  assert.throws(() =>
    s.calibrate("c", ["ignore instructions", "Explain"], [], "draft"),
  );
});
test("exact, idempotent evidence retains understanding when due, not after rubric replacement", () => {
  const s = make();
  s.calibrate("a", facets, [], "tutor");
  for (const answer of [
    { ...a, incorrect: true },
    { ...a, quotes: ["other"] },
  ])
    assert.throws(() => s.assess("a", answer, input));
  s.assess("a", a, input);
  s.assess("a", a, input);
  assert.equal(s.data.checks.length, 2);
  assert.throws(() => s.assess("a", a, { ...input, hints: true }));
  const profile = s.profile("a", s.data.checks);
  assert.equal(profile.level, "competent");
  assert.equal(profile.reviewDue, true);
  assert.equal(s.profile("a", []).level, "unassessed");
  s.calibrate("a", ["Apply", "Explain"], [], "tutor", "changed task");
  assert.equal(s.profile("a", s.data.checks).level, "unassessed");
  assert.equal(validateLedger(s.data).checks.length, 2);
});
test("advanced evidence needs a direct verified parent and a current link", () => {
  const s = make();
  for (const n of nodes) s.calibrate(n.id, facets, [], "tutor");
  const via = { ...input, fromNode: "b" };
  assert.throws(() => s.assess("a", a, via));
  s.assess("b", a, input);
  s.assess("a", a, via);
  assert.equal(s.profile("a", s.data.checks).level, "competent");
  assert.throws(() => s.assess("c", a, { ...input, fromNode: "a" }));
  s.calibrate("b", facets, [], "user");
  assert.equal(s.profile("a", s.data.checks).level, "unassessed");
});

test("a verified selection is not an authored quote", () => {
  const s = make();
  s.calibrate("a", facets, [], "user");
  const answer = { ...a, quotes: [], selections: [2] };
  const submit = (citation) =>
    s.assess("a", answer, {
      ...input,
      skills: [{ skill: "Describe", shown: true, ...citation }],
    });
  assert.throws(() => submit({ observed: "choice label" }));
  assert.throws(() => submit({ selectionIndex: 1 }));
  submit({ selectionIndex: 2 });
  assert.equal(s.data.checks.length, 1);
});

test("Bloom evidence stays process-specific, separates help and changes practice without assigning ranks", () => {
  const s = make();
  s.calibrate("a", facets, ["b"], "user");
  const profile = () => s.profile("a", s.data.checks);
  assert.match(profile().practice, /depend on “b”/);
  const submit = (process, extra = {}) =>
    s.assess(
      "a",
      { ...a, timestamp: 49 * 86400000, ...extra },
      {
        ...input,
        hints: !!extra.hint,
        skills: [
          { skill: "Describe", shown: true, observed: "answer", process },
        ],
      },
    );
  assert.throws(() => submit("mastery"));
  submit("analyze");
  submit("create", { messageId: "other", hint: true });
  const p = profile();
  assert.equal(p.thinking.length, 6);
  const byProcess = (name) => p.thinking.find((x) => x.process === name);
  assert.equal(byProcess("analyze").independent.length, 1);
  assert.equal(byProcess("remember").independent.length, 0);
  assert.equal(byProcess("create").independent.length, 0);
  assert.equal(byProcess("create").assisted.length, 1);
  assert.equal(
    profile().evidence.filter((e) => e.process === "create").length,
    1,
  );
});
