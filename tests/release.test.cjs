const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

function makeArchive(root, directory, archive) {
  const created = spawnSync(
    "python3",
    [join(root, "scripts/create-archive.py"), directory, archive],
    { encoding: "utf8" },
  );
  assert.equal(created.status, 0, created.stderr);
  return spawnSync(
    "python3",
    [join(root, "scripts/validate-archive.py"), archive],
    { encoding: "utf8" },
  );
}

test("archive preflight accepts the exact built package and rejects stray build files", () => {
  const root = join(__dirname, "..");
  const temporary = mkdtempSync(join(tmpdir(), "mastery-atlas-release-test-"));
  const directory = join(temporary, "package");
  const archive = join(temporary, "learnharness-mastery-atlas-0.1.0.zip");
  mkdirSync(directory);
  writeFileSync(
    join(directory, "manifest.json"),
    JSON.stringify({
      id: "learnharness-mastery-atlas",
      name: "Mastery Atlas",
      version: "0.1.0",
      apiVersion: 1,
      minAppVersion: "0.9.2",
      main: "main.js",
      backend: "backend.cjs",
      styles: "styles.css",
    }),
  );
  for (const name of ["main.js", "backend.cjs", "styles.css"])
    writeFileSync(join(directory, name), "export {}");
  try {
    const valid = makeArchive(root, directory, archive);
    assert.equal(valid.status, 0, valid.stderr);
    rmSync(archive);
    mkdirSync(join(directory, "build"));
    writeFileSync(
      join(directory, "build", "index.js"),
      "unexpected source output",
    );
    const invalid = makeArchive(root, directory, archive);
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /unexpected distributable/);
    rmSync(archive);
    rmSync(join(directory, "build"), { recursive: true });
    writeFileSync(join(directory, "credentials.json"), "{}");
    const privateFile = makeArchive(root, directory, archive);
    assert.notEqual(privateFile.status, 0);
    assert.match(privateFile.stderr, /credential or private-data filename/);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
