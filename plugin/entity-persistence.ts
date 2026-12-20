import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AtomicJsonEntityStore } from "../src/infrastructure/persistence/entity-store";

export function openEntityStore(
  directory: string,
  signal: AbortSignal,
): Promise<AtomicJsonEntityStore> {
  const path = join(directory, "entities.json");
  const tempPath = `${path}.${randomUUID()}.tmp`;
  return AtomicJsonEntityStore.open(files(directory, signal), path, tempPath);
}

function files(
  directory: string,
  signal: AbortSignal,
): import("../src/infrastructure/persistence/entity-store").AtomicJsonFileSystem {
  return {
    async readFile(path) {
      try {
        return await readFile(path, { encoding: "utf8", signal });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        return null;
      }
    },
    async writeFile(path, contents) {
      signal.throwIfAborted();
      await mkdir(directory, { recursive: true });
      signal.throwIfAborted();
      await writeFile(path, contents, {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
        signal,
      });
    },
    async rename(from, to) {
      signal.throwIfAborted();
      await rename(from, to);
    },
    async remove(path) {
      await rm(path, { force: true });
    },
  };
}

import {
  validApproval,
  type Approval,
} from "../src/application/assessment/local-review";
export function reviewFile(directory: string, signal: AbortSignal) {
  const fs = files(directory, signal);
  const path = join(directory, "reviews.json");
  return {
    async load(): Promise<Approval[]> {
      const text = await fs.readFile(path);
      if (text === null) return [];
      const data = JSON.parse(text);
      if (
        (data?.schemaVersion !== 1 && data?.schemaVersion !== 2) ||
        !Array.isArray(data.rows) ||
        !data.rows.every(validApproval) ||
        (data.schemaVersion === 1 && data.rows.some((a: Approval) => a.assessment !== undefined))
      )
        throw Error("Invalid review snapshot");
      return data.rows;
    },
    async save(rows: Approval[]) {
      await replaceJson(fs, path, { schemaVersion: 2, rows });
    },
  };
}

async function replaceJson(fs: ReturnType<typeof files>, path: string, value: unknown) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(tmp, JSON.stringify(value));
    await fs.rename(tmp, path);
  } finally {
    await fs.remove(tmp);
  }
}

export function reviewSettings(directory: string, signal: AbortSignal) {
  const fs = files(directory, signal);
  const path = join(directory, "review-settings.json");
  return {
    async load(): Promise<boolean> {
      const text = await fs.readFile(path);
      if (text === null) return false;
      const value = JSON.parse(text)?.humanReview;
      if (typeof value !== "boolean") throw Error("Invalid review settings");
      return value;
    },
    async save(humanReview: unknown) {
      if (typeof humanReview !== "boolean") throw Error("Invalid review mode");
      await replaceJson(fs, path, { humanReview });
      return humanReview;
    },
  };
}

import {validateLedger, type Ledger} from '../src/application/assessment/concept-review';
export function conceptFiles(directory:string,signal:AbortSignal){
 const fs=files(directory,signal);
 const path=join(directory,'concept-checks.json');
 return {
 async load():Promise<Ledger>{const raw=await fs.readFile(path);return raw===null?{schemaVersion:1,rubrics:[],checks:[],drafting:false}:validateLedger(JSON.parse(raw))},
 async save(data:Ledger){await replaceJson(fs,path,validateLedger(data))},
 async snapshot(value:unknown){const output=join(directory,'mastery-snapshot.json');if(await fs.readFile(output)!==JSON.stringify(value))await replaceJson(fs,output,value)}
 };
}
