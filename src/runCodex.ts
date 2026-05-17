import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { appendJsonl } from "./jsonl.js";
import { DEFAULT_JSONL_PATH } from "./paths.js";
import { redactText } from "./redaction.js";
import { buildCodexArgs, resolveCommand } from "./command.js";
import { estimateCost, resolvePricing } from "./cost.js";
import { estimateUsage, extractUsage } from "./tokens.js";
import type { CodexRunOptions, CodexRunResult, CodexUsageRecord, ContentStorageMode, LoggingOptions } from "./types.js";

const DEFAULT_TIMEOUT_MS = 30 * 60 * 1000;

export async function runCodex(options: CodexRunOptions): Promise<CodexRunResult> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const commandInfo = resolveCommand(options.codexCommand);
  const args = buildCodexArgs({
    baseArgs: commandInfo.baseArgs,
    codexArgs: options.codexArgs,
    model: options.model
  });

  const execution = options.dryRun
    ? await dryRunExecution(options.prompt)
    : await spawnCodex({
        command: commandInfo.command,
        args,
        prompt: options.prompt,
        cwd: options.cwd,
        env: options.env,
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS
      });

  const endedAtMs = Date.now();
  const usage = extractUsage(execution.stdout, execution.stderr) ?? estimateUsage(options.prompt, execution.stdout, execution.stderr);
  const pricing = resolvePricing(options.pricing, options.model);
  const record: CodexUsageRecord = {
    schemaVersion: 1,
    id: randomUUID(),
    startedAt,
    endedAt: new Date(endedAtMs).toISOString(),
    durationMs: endedAtMs - startedAtMs,
    cwd: options.cwd,
    command: commandInfo.command,
    args,
    model: options.model,
    exitCode: execution.exitCode,
    signal: execution.signal,
    success: execution.exitCode === 0 && !execution.timedOut,
    usage,
    cost: pricing ? estimateCost(usage, pricing) : undefined,
    content: buildContent(options.prompt, execution.stdout, execution.stderr, options.logging),
    metadata: options.metadata
  };

  await maybeLog(options.logging, record);

  return {
    record,
    stdout: execution.stdout,
    stderr: execution.stderr,
    exitCode: execution.exitCode,
    signal: execution.signal,
    success: record.success,
    timedOut: execution.timedOut
  };
}

async function dryRunExecution(prompt: string): Promise<ExecutionResult> {
  return {
    stdout: `dry-run codex output for ${prompt.length} chars`,
    stderr: "",
    exitCode: 0,
    signal: null,
    timedOut: false
  };
}

function spawnCodex(options: {
  command: string;
  args: string[];
  prompt: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs: number;
}): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let stdout = "";
    let stderr = "";
    let child: ChildProcessWithoutNullStreams | undefined;

    const finish = (result: Omit<ExecutionResult, "stdout" | "stderr" | "timedOut">) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({ ...result, stdout, stderr, timedOut });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      stderr += stderr ? "\nTimed out" : "Timed out";
      child?.kill("SIGTERM");
    }, options.timeoutMs);

    try {
      child = spawn(options.command, options.args, {
        cwd: options.cwd,
        env: options.env ? { ...process.env, ...options.env } : process.env,
        shell: false,
        stdio: "pipe"
      });
    } catch (error) {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: error instanceof Error ? error.message : String(error),
        exitCode: null,
        signal: null,
        timedOut
      });
      return;
    }

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      if (!stderr.includes(error.message)) {
        stderr += stderr ? `\n${error.message}` : error.message;
      }
      finish({ exitCode: null, signal: null });
    });
    child.on("close", (exitCode, signal) => {
      finish({ exitCode, signal });
    });
    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") {
        stderr += stderr ? `\nstdin error: ${error.message}` : `stdin error: ${error.message}`;
      }
    });
    child.stdin.end(options.prompt);
  });
}

function buildContent(prompt: string, stdout: string, stderr: string, logging: LoggingOptions | undefined): CodexUsageRecord["content"] {
  const hashContent = logging?.hashContent ?? true;
  const content: CodexUsageRecord["content"] = {
    promptChars: prompt.length,
    outputChars: stdout.length,
    stderrChars: stderr.length
  };

  if (hashContent) {
    content.promptSha256 = sha256(prompt);
    content.outputSha256 = sha256(stdout);
    content.stderrSha256 = sha256(stderr);
  }

  addStoredContent(content, "prompt", prompt, logging?.storePrompt, logging);
  addStoredContent(content, "output", stdout, logging?.storeOutput, logging);
  addStoredContent(content, "stderr", stderr, logging?.storeStderr, logging);

  return content;
}

function addStoredContent(
  content: CodexUsageRecord["content"],
  key: "prompt" | "output" | "stderr",
  text: string,
  mode: ContentStorageMode | undefined,
  logging: LoggingOptions | undefined
): void {
  if (!mode) {
    return;
  }

  content[key] = mode === "redacted" ? redactText(text, logging?.redaction) : text;
}

async function maybeLog(logging: LoggingOptions | undefined, record: CodexUsageRecord): Promise<void> {
  if (logging?.enabled === false) {
    return;
  }

  await appendJsonl(logging?.jsonlPath ?? DEFAULT_JSONL_PATH, record);
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

type ExecutionResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
};
