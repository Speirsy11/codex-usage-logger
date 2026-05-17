import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  appendJsonl,
  buildCodexArgs,
  createCodexLogger,
  estimateCost,
  estimateTokens,
  resolveCommand,
  redactText,
  runCodex,
  splitCommand
} from "../src/index.js";
import { homedir } from "node:os";
import { expandPath } from "../src/paths.js";
import type { CodexUsageRecord } from "../src/index.js";

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "codex-usage-logger-"));
}

async function readJsonl(path: string): Promise<unknown[]> {
  const text = await readFile(path, "utf8");
  return text.trim().split("\n").map((line) => JSON.parse(line));
}

async function writeFakeCodex(dir: string, script: string): Promise<string> {
  const path = join(dir, "fake-codex.mjs");
  await writeFile(path, script, "utf8");
  return path;
}

describe("commands", () => {
  it("splits command strings with quotes", () => {
    expect(splitCommand('npx -y "@openai/codex" --flag value')).toEqual(["npx", "-y", "@openai/codex", "--flag", "value"]);
  });

  it("splits escaped spaces, repeated whitespace, and trailing escapes", () => {
    expect(splitCommand("  cmd   a\\ b trailing\\")).toEqual(["cmd", "a b", "trailing\\"]);
  });

  it("resolves default and array commands", () => {
    expect(resolveCommand()).toEqual({ command: "npx", baseArgs: ["-y", "@openai/codex"] });
    expect(resolveCommand(["node", "script.mjs"])).toEqual({ command: "node", baseArgs: ["script.mjs"] });
  });

  it("builds codex exec args with model and stdin marker", () => {
    expect(buildCodexArgs({ baseArgs: ["-y", "@openai/codex"], codexArgs: ["--sandbox", "workspace-write"], model: "gpt-5" })).toEqual([
      "-y",
      "@openai/codex",
      "--sandbox",
      "workspace-write",
      "exec",
      "--model",
      "gpt-5",
      "-"
    ]);
  });

  it("rejects unterminated quoted command strings", async () => {
    await expect(runCodex({ prompt: "x", codexCommand: '"node', dryRun: true, logging: { enabled: false } })).rejects.toThrow("Unterminated quote");
  });

  it("rejects empty array commands", async () => {
    await expect(runCodex({ prompt: "x", codexCommand: [], dryRun: true, logging: { enabled: false } })).rejects.toThrow("must not be empty");
  });
});

describe("jsonl", () => {
  it("creates parent directories and appends valid JSON lines", async () => {
    const dir = await tempDir();
    const path = join(dir, "nested", "runs.jsonl");
    await appendJsonl(path, { a: 1 });
    await appendJsonl(path, { b: 2 });

    expect(await readJsonl(path)).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("expands home-relative paths", () => {
    expect(expandPath("~")).toBe(homedir());
    expect(expandPath("~/runs.jsonl")).toBe(join(homedir(), "runs.jsonl"));
  });
});

describe("privacy and redaction", () => {
  it("does not store raw content by default and stores hashes", async () => {
    const dir = await tempDir();
    const result = await runCodex({
      prompt: "secret prompt",
      dryRun: true,
      logging: { jsonlPath: join(dir, "runs.jsonl") }
    });

    expect(result.record.content.prompt).toBeUndefined();
    expect(result.record.content.output).toBeUndefined();
    expect(result.record.content.promptSha256).toHaveLength(64);
  });

  it("supports raw and redacted storage modes", async () => {
    const dir = await tempDir();
    const result = await runCodex({
      prompt: "OPENAI_API_KEY=sk-abc12345678901234567890",
      dryRun: true,
      logging: {
        jsonlPath: join(dir, "runs.jsonl"),
        storePrompt: "redacted",
        storeOutput: "raw"
      }
    });

    expect(result.record.content.prompt).toContain("[REDACTED]");
    expect(result.record.content.output).toContain("dry-run codex output");
  });

  it("can disable content hashes", async () => {
    const result = await runCodex({
      prompt: "no hash",
      dryRun: true,
      logging: { enabled: false, hashContent: false }
    });

    expect(result.record.content.promptSha256).toBeUndefined();
    expect(result.record.content.outputSha256).toBeUndefined();
  });

  it("redacts common secrets", () => {
    const text = [
      "Authorization: Bearer abcdefghijklmnopqrstuvwxyz",
      "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz",
      "github_pat_abcdefghijklmnopqrstuvwxyz123456",
      "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----"
    ].join("\n");

    const redacted = redactText(text);
    expect(redacted).not.toContain("abcdefghijklmnopqrstuvwxyz");
    expect(redacted.match(/\[REDACTED\]/g)?.length).toBeGreaterThanOrEqual(4);
  });
});

describe("tokens and cost", () => {
  it("estimates tokens deterministically", () => {
    expect(estimateTokens("12345678")).toEqual({ chars: 8, tokens: 2, estimated: true });
    expect(estimateTokens("   ")).toEqual({ chars: 3, tokens: 0, estimated: true });
  });

  it("estimates configurable cost", () => {
    expect(
      estimateCost(
        { inputTokens: 1_000_000, outputTokens: 500_000, totalTokens: 1_500_000, estimated: true, source: "estimate" },
        { inputPerMillion: 2, outputPerMillion: 10, source: "test" }
      )
    ).toEqual({
      inputCost: 2,
      outputCost: 5,
      totalCost: 7,
      currency: "USD",
      estimated: true,
      pricingSource: "test"
    });
  });

  it("supports exact non-estimated pricing with custom currency", () => {
    expect(
      estimateCost(
        { inputTokens: 500_000, outputTokens: 500_000, totalTokens: 1_000_000, estimated: false, source: "codex-json" },
        { inputPerMillion: 2, outputPerMillion: 4, currency: "EUR", estimated: false }
      )
    ).toMatchObject({
      inputCost: 1,
      outputCost: 2,
      totalCost: 3,
      currency: "EUR",
      estimated: false
    });
  });
});

describe("runCodex", () => {
  it("passes prompt over stdin and uses array command handling", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(
      dir,
      `
const chunks = [];
process.stdin.on("data", chunk => chunks.push(chunk));
process.stdin.on("end", () => {
  console.log(JSON.stringify({ argv: process.argv.slice(2), prompt: Buffer.concat(chunks).toString("utf8"), usage: { inputTokens: 3, outputTokens: 4, totalTokens: 7 } }));
});
`
    );

    const result = await runCodex({
      prompt: "hello from stdin",
      codexCommand: [process.execPath, script],
      codexArgs: ["--extra"],
      model: "test-model",
      logging: { jsonlPath: join(dir, "runs.jsonl") },
      metadata: { project: "demo" }
    });

    const output = JSON.parse(result.stdout);
    expect(output.prompt).toBe("hello from stdin");
    expect(output.argv).toEqual(["--extra", "exec", "--model", "test-model", "-"]);
    expect(result.record.usage).toMatchObject({ inputTokens: 3, outputTokens: 4, totalTokens: 7, estimated: false, source: "codex-json" });
    expect(result.record.metadata).toEqual({ project: "demo" });
    expect((await readJsonl(join(dir, "runs.jsonl")))[0]).toMatchObject({ success: true, model: "test-model" });
  });

  it("parses text usage metadata", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(
      dir,
      `
process.stdin.resume();
process.stdin.on("end", () => {
  console.error("input tokens: 10");
  console.error("output tokens: 20");
  console.error("total tokens: 30");
});
`
    );

    const result = await runCodex({
      prompt: "hello",
      codexCommand: [process.execPath, script],
      logging: { enabled: false }
    });

    expect(result.record.usage).toMatchObject({ inputTokens: 10, outputTokens: 20, totalTokens: 30, estimated: false, source: "parsed-output" });
  });

  it("parses JSON usage with string token values and computed total after invalid JSON lines", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(
      dir,
      `
process.stdin.resume();
process.stdin.on("end", () => {
  console.log("{bad json");
  console.log(JSON.stringify({ input_tokens: "11", completion_tokens: "12" }));
});
`
    );

    const result = await runCodex({
      prompt: "hello",
      codexCommand: [process.execPath, script],
      logging: { enabled: false }
    });

    expect(result.record.usage).toMatchObject({ inputTokens: 11, outputTokens: 12, totalTokens: 23, source: "codex-json" });
  });

  it("computes total for parsed text usage when total is absent", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(
      dir,
      `
process.stdin.resume();
process.stdin.on("end", () => {
  console.log("prompt tokens = 1,234");
  console.log("completion tokens = 6");
});
`
    );

    const result = await runCodex({
      prompt: "hello",
      codexCommand: [process.execPath, script],
      logging: { enabled: false }
    });

    expect(result.record.usage).toMatchObject({ inputTokens: 1234, outputTokens: 6, totalTokens: 1240, source: "parsed-output" });
  });

  it("logs failed command records", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(dir, "process.stdin.resume(); process.exitCode = 9;");
    const path = join(dir, "runs.jsonl");

    const result = await runCodex({
      prompt: "fail",
      codexCommand: [process.execPath, script],
      logging: { jsonlPath: path }
    });

    expect(result.success).toBe(false);
    expect(result.exitCode).toBe(9);
    expect((await readJsonl(path))[0]).toMatchObject({ success: false, exitCode: 9 });
  });

  it("handles timeouts and logs failure records", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(dir, "setTimeout(() => {}, 5000);");
    const path = join(dir, "runs.jsonl");

    const result = await runCodex({
      prompt: "timeout",
      codexCommand: [process.execPath, script],
      timeoutMs: 50,
      logging: { jsonlPath: path }
    });

    expect(result.timedOut).toBe(true);
    expect(result.success).toBe(false);
    expect((await readJsonl(path))[0]).toMatchObject({ success: false });
  });

  it("omits cost for model tables without model or fallback", async () => {
    const result = await runCodex({
      prompt: "cost",
      dryRun: true,
      logging: { enabled: false },
      pricing: { models: { known: { inputPerMillion: 1, outputPerMillion: 1 } } }
    });

    expect(result.record.cost).toBeUndefined();
  });

  it("uses fallback pricing and dryRun without spawning", async () => {
    const dir = await tempDir();
    const result = await runCodex({
      prompt: "dry",
      codexCommand: "definitely-not-a-real-command",
      dryRun: true,
      logging: { jsonlPath: join(dir, "runs.jsonl") },
      pricing: { fallback: { inputPerMillion: 1, outputPerMillion: 2, estimated: false } }
    });

    expect(result.success).toBe(true);
    expect(result.record.cost?.currency).toBe("USD");
    expect((await readJsonl(join(dir, "runs.jsonl"))).length).toBe(1);
  });

  it("uses direct and model-specific pricing", async () => {
    const direct = await runCodex({
      prompt: "direct",
      dryRun: true,
      logging: { enabled: false },
      pricing: { inputPerMillion: 1, outputPerMillion: 1 }
    });
    const modelSpecific = await runCodex({
      prompt: "model",
      model: "known",
      dryRun: true,
      logging: { enabled: false },
      pricing: { models: { known: { inputPerMillion: 2, outputPerMillion: 3 } } }
    });

    expect(direct.record.cost?.totalCost).toBeGreaterThan(0);
    expect(modelSpecific.record.cost?.totalCost).toBeGreaterThan(0);
  });

  it("handles child process spawn errors", async () => {
    const result = await runCodex({
      prompt: "missing",
      codexCommand: ["definitely-not-a-real-command"],
      logging: { enabled: false }
    });

    expect(result.success).toBe(false);
    expect(result.exitCode).toBeNull();
    expect(result.stderr).toContain("definitely-not-a-real-command");
  });

  it("supports createCodexLogger defaults and append", async () => {
    const dir = await tempDir();
    const path = join(dir, "runs.jsonl");
    const logger = createCodexLogger({ dryRun: true, logging: { jsonlPath: path } });
    const result = await logger.run({ prompt: "from logger", metadata: { workflow: "test" } });
    const manual: CodexUsageRecord = { ...result.record, id: "manual" };
    await logger.append(manual);

    const records = await readJsonl(path);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ metadata: { workflow: "test" } });
    expect(records[1]).toMatchObject({ id: "manual" });
  });

  it("createCodexLogger append respects disabled logging", async () => {
    const logger = createCodexLogger({ logging: { enabled: false } });
    const result = await logger.run({ prompt: "disabled", dryRun: true });
    await expect(logger.append(result.record)).resolves.toBeUndefined();
  });
});
