import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export async function writeJsonAtomically(filePath: string, value: unknown, beforeReplace?: () => Promise<void>): Promise<void> {
  const directory = dirname(filePath);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, "." + basename(filePath) + "." + randomUUID() + ".tmp");
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + "\n", "utf8");
    if (beforeReplace) await beforeReplace();
    await rename(temporary, filePath);
  } catch (error) {
    try {
      await rm(temporary, { force: true });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Could not write ${filePath} or clean up ${temporary}.`);
    }
    throw error;
  }
}
