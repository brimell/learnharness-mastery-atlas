const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { pathToFileURL } = require("node:url");
const { execFileSync } = require("node:child_process");

async function smoke(activate) {
  try {
    let view,
      approved = false,
      queued = false,
      batch = "idle",
      ran = false;
    const idea = {
      name: "Test concept",
      statement: "Graph statement",
      aliases: [],
      id: "x",
    };
    const session = {
      sessionId: "s",
      updatedAt: 1,
      result: { outcome: "scanned", reviewed: 0, deferred: 1, excluded: 0 },
      concepts: [],
    };
    const ctx = {
      cleanup() {},
      registerView(v) {
        view = v;
      },
      registerAction() {},
      placeAction() {},
      ui: { mountButton: () => ({ dispose() {} }) },
      async call(name, i) {
        if (name === "list-ideas") return [idea];
        if (name !== "history") throw Error();
        if (i.action === "preview")
          return { token: "token", page: { sessions: [session] } };
        if (i.action === "tasks")
          return {
            version: 1,
            candidates: [
              {
                digest: "digest",
                kind: "practice-working",
                task: { prompt: "Explain" },
                source: { originalTimestamp: 1 },
                taskContext: { kind: "practice", mode: "recall" },
                quoteSources: [{ channel: "working", text: "example" }],
              },
            ],
            matching: approved
              ? [
                  {
                    digest: "digest",
                    criterion: "Criterion",
                    example: "Example",
                    dimension: "conceptual",
                  },
                ]
              : [],
            tutors: [],
          };
        if (i.action === "approve" && i.confirm && i.concept === "x") {
          approved = true;
          session.concepts = [
            { title: "Test concept", conceptId: "node:x", matched: 1 },
          ];
          return true;
        }
        if (i.action === "enqueue" && i.selection[0]?.conceptId === "node:x") {
          queued = true;
          return [];
        }
        if (i.action === "start-batch") batch = "running";
        if (i.action === "stop-batch") batch = "stopped";
        if (["start-batch", "stop-batch", "batch-status"].includes(i.action))
          return { state: batch, attempts: 0 };
        if (i.action === "jobs" && queued)
          return [
            {
              id: "job",
              payload: { sessionId: "s" },
              createdAt: 1,
              attemptCount: 0,
              maxAttempts: 3,
              status: ran ? "completed" : "pending",
            },
          ];
        if (i.action === "run") {
          ran = true;
          return {};
        }
        throw Error("Unexpected operation");
      },
    };
    activate(ctx);
    const dispose = view.mount(document.body, new AbortController().signal);
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
    await tick();
    async function click(text) {
      const button = [...document.querySelectorAll("button")].find(
        (b) => b.innerText === text && b.getClientRects().length,
      );
      if (!button) throw Error("Missing " + text);
      button.click();
      await tick();
    }
    await click("Test concept");
    await click("Explore history");
    const [from, to] = document.querySelectorAll('input[type="date"]');
    from.value = "2026-12-10";
    to.value = "2026-12-01";
    await click("Preview by session");
    if (
      document.activeElement !== to ||
      document.querySelector(".atlas-session")
    )
      throw Error("Invalid range accepted");
    await click("Clear dates");
    if (from.value || to.value) throw Error("Dates not reset");
    await click("Preview by session");
    const panel = document.querySelector(".mastery-atlas");
    panel.style.width = "280px";
    if (panel.scrollWidth > panel.clientWidth)
      throw Error("Narrow layout overflow");
    panel.style.width = "";
    await click("Review tasks");
    document.querySelector("summary").click();
    for (const field of document.querySelectorAll("details input")) {
      field.value = "Example";
      field.checked = true;
    }
    await click("Hide tasks");
    if (document.querySelector("summary").getClientRects().length)
      throw Error("Tasks still visible");
    await click("Review tasks");
    await click("Approve scope");
    if (!document.body.textContent.includes("Check proposal"))
      throw Error("No proposal form");
    await click("Preview by session");
    document.querySelectorAll("input[type=checkbox]")[1].click();
    await click("Queue selected sessions");
    await click("Run up to 5 due jobs");
    await click("Stop batch");
    await click("Run next due job");
    if (!document.body.innerText.includes("completed"))
      throw Error("Job not completed");
    dispose();
    if (document.querySelector(".mastery-atlas")) throw Error("Leaked panel");
    document.body.textContent = "ATLAS_OK";
  } catch (e) {
    document.body.textContent = "FAILED " + e.message;
  }
}

test(
  "built workspace navigates concept, task approval, selection and jobs in Chrome",
  { skip: !process.env.CHROME_BIN },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "atlas-browser-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const bundle = readFileSync(join(__dirname, "../dist/main.js")).toString(
      "base64",
    );
    const path = join(dir, "test.html");
    writeFileSync(
      path,
      "<!doctype html><style>:root{--foreground:#222;--background:white;--border:#aaa}" +
        readFileSync(join(__dirname, "../dist/styles.css"), "utf8") +
        '</style><body><script type="module">import {activate} from "data:text/javascript;base64,' +
        bundle +
        '";await (' +
        smoke.toString() +
        ")(activate);</script>",
    );
    const output = execFileSync(
      process.env.CHROME_BIN,
      [
        "--headless",
        "--disable-background-networking",
        "--no-first-run",
        "--user-data-dir=" + join(dir, "profile"),
        "--virtual-time-budget=5000",
        "--dump-dom",
        pathToFileURL(path).href,
      ],
      { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "pipe"] },
    );
    assert.match(output.slice(-300), /<body>ATLAS_OK<\/body>/);
  },
);
