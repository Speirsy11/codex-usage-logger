import { mkdir, appendFile } from "node:fs/promises";
import { dirname } from "node:path";
import { expandPath } from "./paths.js";

export async function appendJsonl(path: string, record: unknown): Promise<void> {
  const expanded = expandPath(path);
  await mkdir(dirname(expanded), { recursive: true });
  await appendFile(expanded, `${JSON.stringify(record)}\n`, "utf8");
}
