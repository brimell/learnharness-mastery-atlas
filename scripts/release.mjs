import { execFileSync } from "node:child_process";
import {
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const mode = process.argv[2];
const manifestPath = join(root, "dist", "manifest.json");
const fail = (message) => {
  throw new Error(message);
};

function versions(tag) {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const version = pkg.version;
  if (!/^\d+\.\d+\.\d+$/.test(version) || manifest.version !== version)
    fail(
      "package.json and built manifest versions must be identical plain x.y.z versions",
    );
  for (const part of version.split("."))
    if (part.length > 8 || (part.length > 1 && part.startsWith("0")))
      fail(`Invalid version component: ${part}`);
  if (tag !== undefined && tag !== `v${version}` && tag !== version)
    fail(`Tag ${tag} does not match version ${version}`);
  return { pkg, manifest, version };
}

function validateDist(tag) {
  const { manifest } = versions(tag);
  const id = manifest.id;
  if (
    typeof id !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
    id.length > 80
  )
    fail("Invalid plugin ID");
  if (!manifest.name?.trim() || manifest.name.length > 128)
    fail("Invalid manifest name");
  if (
    manifest.description !== undefined &&
    (!manifest.description.trim() || manifest.description.length > 512)
  )
    fail("Invalid manifest description");
  if (
    manifest.author !== undefined &&
    (!manifest.author.trim() || manifest.author.length > 128)
  )
    fail("Invalid manifest author");
  if (manifest.apiVersion !== 1)
    fail("Only LearnHarness plugin API v1 is supported");
  if (!/^\d+\.\d+\.\d+$/.test(manifest.minAppVersion ?? ""))
    fail("minAppVersion must be plain x.y.z");
  for (const part of manifest.minAppVersion.split("."))
    if (part.length > 8 || (part.length > 1 && part.startsWith("0")))
      fail(`Invalid minAppVersion component: ${part}`);
  if (!(
    typeof manifest.main === "string" || typeof manifest.backend === "string"
  ))
    fail("Manifest must declare a main or backend entry");
  if (manifest.styles && !manifest.main) fail("Manifest styles require main");
  const allowed = new Set(
    ["manifest.json", manifest.main, manifest.backend, manifest.styles].filter(
      Boolean,
    ),
  );
  for (const [field, extension] of [
    ["main", ".js"],
    ["backend", ".cjs"],
    ["styles", ".css"],
  ]) {
    const entry = manifest[field];
    if (!entry) continue;
    if (entry !== entry.split("/").at(-1) || !entry.endsWith(extension))
      fail(`Invalid ${field} entry path or extension`);
    const path = join(root, "dist", entry);
    if (
      !existsSync(path) ||
      !lstatSync(path).isFile() ||
      statSync(path).size === 0
    )
      fail(`Missing or empty manifest ${field}: ${entry}`);
  }
  const manifestBytes = readFileSync(manifestPath);
  if (manifestBytes.length > 32768) fail("Manifest exceeds 32 KiB");
  const children = execFileSync(
    "find",
    [join(root, "dist"), "-mindepth", "1", "-maxdepth", "1", "-type", "f"],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .filter(Boolean);
  for (const file of children)
    if (!allowed.has(file.slice(join(root, "dist").length + 1)))
      fail(`Unexpected distributable file: ${file}`);
  return { manifest, version: versions(tag).version };
}

if (mode === "check") {
  const { manifest } = validateDist(process.argv[3]);
  console.log(
    `Release metadata valid for ${manifest.id}@${manifest.version} (API ${manifest.apiVersion}, min LearnHarness ${manifest.minAppVersion}).`,
  );
} else if (mode === "package") {
  const { manifest, version } = validateDist(process.argv[3]);
  const output = join(root, "release");
  mkdirSync(output, { recursive: true });
  const archive = join(output, `${manifest.id}-${version}.zip`);
  const stage = mkdtempSync(join(tmpdir(), "mastery-atlas-release-"));
  try {
    const dist = join(root, "dist");
    for (const name of [
      "manifest.json",
      manifest.main,
      manifest.backend,
      manifest.styles,
    ].filter(Boolean)) {
      cpSync(join(dist, name), join(stage, name));
    }
    const assets = join(dist, "assets");
    if (existsSync(assets)) {
      if (!lstatSync(assets).isDirectory())
        fail("dist/assets must be a regular directory");
      cpSync(assets, join(stage, "assets"), {
        recursive: true,
        dereference: false,
      });
    }
    rmSync(archive, { force: true });
    execFileSync(
      "python3",
      [join(root, "scripts", "create-archive.py"), stage, archive],
      {
        stdio: "inherit",
      },
    );
    execFileSync(
      process.execPath,
      [import.meta.filename, "archive-check", archive],
      { stdio: "inherit" },
    );
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    console.log(
      `Created ${archive} (${statSync(archive).size} bytes, sha256 ${hash.digest("hex")}).`,
    );
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
} else if (mode === "archive-check") {
  const archive = resolve(process.argv[3]);
  if (!archive.endsWith(".zip") || !existsSync(archive))
    fail("Archive path must name an existing lowercase .zip file");
  const info = execFileSync(
    "python3",
    [join(root, "scripts", "validate-archive.py"), archive],
    { encoding: "utf8" },
  );
  console.log(info.trim());
} else
  fail(
    "Usage: node scripts/release.mjs check [tag] | package [tag] | archive-check <zip>",
  );
