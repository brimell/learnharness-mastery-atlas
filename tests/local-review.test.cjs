const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const {
  tasks,
  catalog,
  validApproval,
  checkProposal,
} = require("../dist/build/application/assessment/local-review");
const digest = (x) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
const session = {
  id: "s",
  updatedAt: 10,
  messages: [
    { id: "h", kind: "text", author: "tutor", text: "hint", timestamp: 1 },
    {
      id: "m",
      kind: "practice-thinking",
      author: "learner",
      acknowledgementId: "a",
      prompt: "Explain",
      text: "answer",
      timestamp: 2,
      problem: {
        messageId: "p",
        toolCallId: "t",
        toolName: "problem",
        contentIndex: 0,
      },
      taskContext: { kind: "practice", mode: "recall" },
    },
  ],
};
const row = {
  sessionId: "s",
  messageId: "m",
  digest: tasks(session, digest)[0].digest,
  entityId: "node:x",
  version: 1,
  criterion: "Explain why",
  example: "Reason",
  dimension: "conceptual",
  createdAt: 5,
};
test("local scopes require the same response, context and active concept version", () => {
  assert.ok(validApproval(row));
  assert.ok(!validApproval({ ...row, example: "" }));
  const count = (s, version) =>
    catalog(s, [row], [{ id: "node:x", version }], digest).approvalsByMessageId
      .size;
  assert.equal(count(session, 1), 1);
  assert.equal(count(session, 2), 0);
  const edited = structuredClone(session);
  edited.messages[1].text = "edited";
  assert.equal(count(edited, 1), 0);
});
test("proposal preview cannot claim independence, fabricate support or turn working into an answer", () => {
  const input = {
    outcome: "demonstrated",
    level: "unknown",
    citation: { kind: "quote", channel: "working", quote: "answer" },
  };
  const check = (extra) =>
    checkProposal(session, row, { ...input, ...extra }, digest);
  assert.equal(check({}).dimension.level, "partial");
  assert.equal(check({}).proposal.source.originalTimestamp, 2);
  assert.throws(() => check({ level: "independent" }));
  assert.throws(() =>
    check({ citation: { ...input.citation, channel: "text" } }),
  );
  assert.throws(() =>
    check({
      level: "minor_prompt",
      support: { messageId: "h", quote: "made up" },
    }),
  );
  assert.equal(
    check({ level: "minor_prompt", support: { messageId: "h", quote: "hint" } })
      .assistance,
    "minor_prompt",
  );
});
