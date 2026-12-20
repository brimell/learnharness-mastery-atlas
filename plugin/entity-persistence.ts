import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AtomicJsonEntityStore, type EntityStore } from "../src/infrastructure/persistence/entity-store";

export function openEntityStore(directory: string, signal: AbortSignal): Promise<EntityStore> {
  const path = join(directory, "entities.json");
  const tempPath = `${path}.${randomUUID()}.tmp`;
  return AtomicJsonEntityStore.open({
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
      await writeFile(path, contents, { encoding: "utf8", flag: "wx", mode: 0o600, signal });
    },
    async rename(from, to) {
      signal.throwIfAborted();
      await rename(from, to);
    },
    async remove(path) { await rm(path, { force: true }); },
  }, path, tempPath);
}
