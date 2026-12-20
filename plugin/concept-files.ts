import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import {
  validateLedger,
  type Ledger,
} from "../src/application/assessment/concept-review";
import { files, replaceJson } from "./entity-persistence";
const checksum = (body: string) =>
  createHash("sha256").update(body).digest("hex");
const age = 180 * 86400000;
export function conceptFiles(directory: string, signal: AbortSignal) {
  const fs = files(directory, signal);
  const path = join(directory, "concept-checks.json");
  const archives = new Set<string>();
  let notice = "";
  async function read(file: string) {
    try {
      const stat = await lstat(file);
      if (!stat.isFile() || stat.nlink !== 1)
        throw Error("Unsafe concept file");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    return fs.readFile(file);
  }
  async function load(): Promise<Ledger> {
    archives.clear();
    const raw = await read(path);
    if (raw === null)
      return { schemaVersion: 1, rubrics: [], checks: [], drafting: false };
    const data = JSON.parse(raw);
    if (data?.schemaVersion === 1) return validateLedger(data);
    if (
      data?.schemaVersion !== 2 ||
      !Array.isArray(data.archives) ||
      !Array.isArray(data.checks)
    )
      throw Error("Invalid concept index");
    for (const name of data.archives) {
      if (
        typeof name !== "string" ||
        !/^evidence-\d{4}-[a-f0-9]{64}\.jsonl$/.test(name) ||
        archives.has(name)
      )
        throw Error("Invalid archive reference");
      const body = await read(join(directory, name));
      if (
        !body ||
        !body.endsWith("\n") ||
        !name.endsWith(checksum(body) + ".jsonl")
      )
        throw Error("Missing or damaged concept archive");
      for (const line of body.trimEnd().split("\n"))
        data.checks.push(JSON.parse(line));
      archives.add(name);
    }
    return validateLedger({
      schemaVersion: 1,
      rubrics: data.rubrics,
      drafting: data.drafting,
      ...(data.chatSince !== undefined ? { chatSince: data.chatSince } : {}),
      ...(data.chatReceipts !== undefined
        ? { chatReceipts: data.chatReceipts }
        : {}),
      checks: data.checks,
    });
  }
  async function save(data: Ledger) {
    validateLedger(data);
    const cutoff = Date.now() - age;
    const years = new Map<number, string[]>();
    const checks = [];
    for (const check of data.checks) {
      if (check.timestamp >= cutoff) {
        checks.push(check);
        continue;
      }
      const year = new Date(check.timestamp).getUTCFullYear();
      const rows = years.get(year) ?? [];
      rows.push(JSON.stringify(check));
      years.set(year, rows);
    }
    const next = new Set<string>();
    try {
      for (const [year, rows] of years) {
        const body = rows.join("\n") + "\n";
        const name = "evidence-" + year + "-" + checksum(body) + ".jsonl";
        const target = join(directory, name);
        if (!archives.has(name)) {
          const prior = await read(target);
          if (prior === null) {
            const tmp = target + ".tmp-" + crypto.randomUUID();
            try {
              await fs.writeFile(tmp, body);
              await fs.rename(tmp, target);
            } finally {
              await fs.remove(tmp);
            }
          } else if (prior !== body) throw Error("Invalid existing archive");
        }
        next.add(name);
      }
    } catch {
      signal.throwIfAborted();
      notice =
        "Archiving paused. Check file permissions and links. All checks saved in the live index.";
      next.clear();
      checks.splice(0, checks.length);
      for (const c of data.checks) checks.push(c);
    }
    // Only the atomic index replacement makes a new archive generation authoritative.
    await replaceJson(fs, path, {
      ...data,
      schemaVersion: 2,
      checks,
      archives: [...next],
    });
    for (const name of archives)
      if (!next.has(name)) {
        try {
          await fs.remove(join(directory, name));
        } catch {
          notice = "A superseded archive could not be removed.";
        }
      }
  }
  return {
    load,
    save,
    get notice() {
      return notice;
    },
    async snapshot(value: unknown) {
      const output = join(directory, "mastery-snapshot.json");
      if ((await read(output)) !== JSON.stringify(value))
        await replaceJson(fs, output, value);
    },
  };
}
