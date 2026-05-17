import { homedir } from "node:os";
import { resolve } from "node:path";

export const DEFAULT_JSONL_PATH = "~/.codex-usage/runs.jsonl";

export function expandPath(path: string): string {
  if (path === "~") {
    return homedir();
  }

  if (path.startsWith("~/")) {
    return resolve(homedir(), path.slice(2));
  }

  return resolve(path);
}
