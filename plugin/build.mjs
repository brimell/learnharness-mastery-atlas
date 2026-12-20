import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const authoring = process.argv[2] ?? process.env.LEARNHARNESS_PLUGIN_AUTHORING;
if (!authoring)
  throw new Error(
    "Set LEARNHARNESS_PLUGIN_AUTHORING to the LearnHarness 0.9.2 plugin-authoring directory, or pass its path as the first argument",
  );
const bundle = JSON.parse(readFileSync(join(authoring, "bundle.json"), "utf8"));
if (
  bundle.appVersion !== "0.9.2" ||
  bundle.pluginApiVersion !== 1 ||
  bundle.sdkVersion !== "1.0.0"
) {
  throw new Error(
    "Expected the LearnHarness 0.9.2 authoring bundle (API v1, SDK 1.0.0)",
  );
}
const dist = resolve(
  process.env.LEARNHARNESS_PLUGIN_OUTPUT ?? join(root, "dist"),
);
const unsafe = (path, predicate) => {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  return entry !== undefined && predicate(entry);
};
if (
  unsafe(dist, (entry) => !entry.isDirectory()) ||
  unsafe(join(dist, "data"), () => true)
) {
  throw new Error("Refusing to build into an unsafe dist directory");
}
const stage = mkdtempSync(join(tmpdir(), "mastery-atlas-"));
try {
  const check = (module, entry) =>
    execFileSync(
      process.execPath,
      [
        join(root, "node_modules/typescript/bin/tsc"),
        "--target",
        "ES2022",
        "--strict",
        "--exactOptionalPropertyTypes",
        "--noUncheckedIndexedAccess",
        "--skipLibCheck",
        "--moduleResolution",
        "node",
        "--baseUrl",
        resolve(authoring, "types"),
        "--module",
        module,
        "--noEmit",
        join(import.meta.dirname, entry),
      ],
      { stdio: "inherit" },
    );
  check("ESNext", "main.ts");
  check("CommonJS", "backend.ts");
  check("CommonJS", "session-adapter.ts");
  await Promise.all([
    build({
      entryPoints: [join(import.meta.dirname, "main.ts")],
      outfile: join(stage, "main.js"),
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2022",
    }),
    build({
      entryPoints: [join(import.meta.dirname, "backend.ts")],
      outfile: join(stage, "backend.cjs"),
      bundle: true,
      format: "cjs",
      platform: "node",
      target: "node22",
    }),
  ]);
  mkdirSync(dist, { recursive: true });
  for (const [source, name] of [
    [join(stage, "main.js"), "main.js"],
    [join(stage, "backend.cjs"), "backend.cjs"],
    [join(import.meta.dirname, "styles.css"), "styles.css"],
    [join(import.meta.dirname, "manifest.json"), "manifest.json"],
  ]) {
    const target = join(dist, name);
    if (unsafe(target, (entry) => !entry.isFile()))
      throw new Error(`Unsafe build target: ${name}`);
    copyFileSync(source, target);
  }
  const assets = join(import.meta.dirname, "assets");
  if (unsafe(assets, (entry) => !entry.isDirectory()))
    throw new Error("Unsafe plugin assets directory");
  if (unsafe(join(dist, "assets"), (entry) => !entry.isDirectory()))
    throw new Error("Unsafe build assets directory");
  mkdirSync(join(dist, "assets"), { recursive: true });
  for (const name of ["icon.svg"]) {
    const source = join(assets, name);
    if (unsafe(source, (entry) => !entry.isFile()))
      throw new Error(`Unsafe plugin asset: ${name}`);
    copyFileSync(source, join(dist, "assets", name));
  }
} finally {
  rmSync(stage, { recursive: true, force: true });
}
