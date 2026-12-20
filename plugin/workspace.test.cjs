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
      settings,
      humanReview = false,
      approved = false,
      includeApproved,
      queued = false,
      batch = "idle",
      ran = false;
    const reviewed = new Set();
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
      registerSettings(mount) {
        settings = mount;
      },
      registerView(v) {
        view = v;
      },
      registerAction() {},
      placeAction() {},
      ui: { mountButton: () => ({ dispose() {} }) },
      async call(name, i) {
        if (name === "list-ideas")
          return [
            idea,
            ...Array.from({ length: 30 }, (_, n) => ({
              ...idea,
              id: String(n),
              name: `Topic ${n}`,
              aliases: [`Alias-${n}`],
            })),
          ];
        if (name === "concepts")
          return {
            drafting: false,
            notice: "",
            snapshot: {
              nodes: [
                {
                  ...idea,
                  folder: "Example folder",
                  level: "unassessed",
                  confidence: "insufficient",
                  lastStudiedAt: null,
                  assessedCriteria: 0,
                  applicableCriteria: 0,
                  thinking: [
                    {
                      process: "analyze",
                      independent: [],
                      unknown: [],
                      assisted: [],
                      other: [],
                    },
                  ],
                  practice: "Compare two examples.",
                  items: [],
                  evidence: [],
                  prerequisites: [],
                },
              ],
            },
          };
        if (name !== "history") throw Error();
        if (i.action === "review-mode") return humanReview;
        if (i.action === "set-review-mode")
          return (humanReview = i.humanReview);
        if (
          i.action === "automatic" &&
          i.sessionId === "s" &&
          i.concept === "x"
        ) {
          includeApproved = i.includeApproved;
          return { saved: 1, failed: 0, skipped: 0, next: null };
        }
        if (i.action === "automatic") {
          reviewed.add(i.sessionId + i.concept);
          return { saved: 0, failed: 0, skipped: 1, next: null };
        }
        if (i.action === "sessions")
          return [
            { id: "s", title: "Lesson", updatedAt: 1 },
            { id: "t", title: "Other", updatedAt: 0 },
          ];
        if (i.action === "preview") {
          if (i.sessionId === "t" && !i.concept)
            return {
              humanReview,
              token: "other",
              page: { sessions: [{ ...session, sessionId: "t" }] },
            };
          if (i.concept === "9" && !i.sessionId && Number.isFinite(i.from))
            return {
              humanReview,
              token: "empty",
              page: { conceptId: "node:9", sessions: [] },
            };
          if (i.sessionId === "s" && !i.concept)
            return {
              humanReview,
              token: "token",
              page: { sessions: [session] },
            };
          if (i.concept === "x" && !i.sessionId)
            return {
              humanReview,
              token: "token",
              page: { conceptId: "node:x", sessions: [session] },
            };
          throw Error("Wrong scope");
        }
        if (
          i.action === "assess" &&
          i.confirm &&
          i.citation.quote === "example"
        )
          return "partial";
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
        if (i.action === "enqueue" && i.selection[0]?.sessionId === "s") {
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
    const action = "Backfill mastery from selection";
    if (!document.querySelector(".atlas-primary").disabled)
      throw Error("Empty selection enabled");
    const visible = (selector) =>
      [...document.querySelectorAll(selector)].find(
        (el) => el.getClientRects().length,
      );
    function search(text) {
      const field = visible("input[type=search]");
      field.value = text;
      field.dispatchEvent(new Event("input"));
    }
    function check(id) {
      const box = visible(`.atlas-list input[value="${id}"]`);
      if (!box) throw Error("Missing row " + id);
      box.parentElement.click();
    }
    check("x");
    await click("Next");
    check("9");
    search("Alias-9");
    if (
      !visible(".atlas-list input").checked ||
      !document.body.innerText.includes("2 selected")
    )
      throw Error("Lost concept selection");
    document.querySelector("details").open = true;
    const [from, to] = document.querySelectorAll('input[type="date"]');
    from.value = "2026-12-10";
    to.value = "2026-12-01";
    await click(action);
    if (
      document.activeElement !== to ||
      document.querySelector(".atlas-session")
    )
      throw Error("Invalid range accepted");
    await click("Clear dates");
    if (from.value || to.value) throw Error("Dates not reset");
    from.value = "2026-12-01";
    await click(action);
    await click("Next concept");
    if (
      !document.body.innerText.includes("Topic 9") ||
      !document.body.innerText.includes("No saved sessions found")
    )
      throw Error("Wrong second concept or lost dates");
    await click("Previous concept");
    const panel = document.querySelector(".mastery-atlas");
    panel.style.width = "280px";
    if (panel.scrollWidth > panel.clientWidth)
      throw Error("Narrow layout overflow");
    panel.style.width = "";

    if (document.body.innerText.includes("Review tasks"))
      throw Error("Manual review exposed");
    await click("Run automatic review");
    if (!document.body.innerText.includes("1 saved"))
      throw Error("No automatic review");
    if (includeApproved !== false)
      throw Error("Approved scopes not private by default");
    visible(".mastery-atlas input[type=checkbox]").click();
    await click("Run automatic review");
    if (includeApproved !== true) throw Error("Missing scope opt-in");
    await click("Sessions");
    check("s");
    check("t");
    await click(action);
    await click("Run automatic review");
    if (!reviewed.has("s29") || !reviewed.has("tx"))
      throw Error("Incomplete session review");
    await click("Change selection");
    await click("Clear selection");
    await click("Concepts");
    await click(action);
    const settingsRoot = document.createElement("div");
    document.body.append(settingsRoot);
    const closeSettings = settings(settingsRoot, new AbortController().signal);
    await tick();
    settingsRoot.querySelector("input[type=checkbox]").click();
    await tick();
    closeSettings();
    await click("Change selection");
    await click(action);
    await click("Review tasks");
    document.querySelector(".atlas-results summary").click();
    for (const field of document.querySelectorAll(
      ".atlas-results details input",
    )) {
      field.value = "Example";
      field.checked = true;
    }
    await click("Hide tasks");
    if (
      document.querySelector(".atlas-results summary").getClientRects().length
    )
      throw Error("Tasks still visible");
    await click("Review tasks");
    await click("Approve scope");
    if (!document.body.textContent.includes("Check proposal"))
      throw Error("No proposal form");
    const task = document.querySelector(".atlas-results details");
    task.querySelector("textarea").value = "example";
    task.querySelectorAll("select")[1].value = "partial";
    task.querySelector("input[type=checkbox]").click();
    await click("Save assessment");
    if (!task.innerText.includes("Saved")) throw Error("Not saved");
    await click("Sessions");
    const choose = (picker) => {
      picker.selectedIndex = 1;
      picker.dispatchEvent(new Event("change"));
    };
    search("Lesson");
    await click("Select all matches");
    search("");
    if (visible('.atlas-list input[value="t"]').checked)
      throw Error("Selected hidden session");
    check("t");
    await click(action);
    await click("Next session");
    if (document.querySelector(".atlas-session code").innerText !== "t")
      throw Error("Wrong session");
    await click("Change selection");
    if (!document.body.innerText.includes("2 selected"))
      throw Error("Lost sessions");
    await click("Clear selection");
    if (!visible(".atlas-primary").disabled) throw Error("Clear failed");
    check("s");
    await click(action);
    choose(document.querySelector("select"));
    await click("Review tasks");
    if (!document.body.textContent.includes("Explain"))
      throw Error("Missing tasks");
    [...document.querySelectorAll("summary")]
      .find((s) => s.textContent === "Discovery jobs")
      .click();
    await click("Queue discovery");
    await click("Run up to 5 due jobs");
    await click("Stop batch");
    await click("Run next due job");
    if (!document.body.innerText.includes("completed"))
      throw Error("Job not completed");
    await click("Mastery");
    const folder = document.querySelector(".atlas-mastery-columns details");
    if (!folder || folder.open) throw Error("Expected closed mastery folders");
    search("Test concept");
    await click("Test concept · — · —");
    if (!document.body.innerText.includes("Override calibration"))
      throw Error("Missing checklist");
    if (
      !document.body.innerText.includes("analyze — unassessed") ||
      !document.body.innerText.includes("Compare two examples.")
    )
      throw Error("Thinking evidence missing");
    await click("Close details");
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
