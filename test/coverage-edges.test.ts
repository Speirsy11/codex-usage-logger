import { describe, expect, it } from "vitest";
import { writeFile, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCodexArgs, resolveCommand, splitCommand } from "../src/command.js";
import { estimateCost, resolvePricing } from "../src/cost.js";
import { createCodexLogger, runCodex } from "../src/index.js";
import { expandPath } from "../src/paths.js";
import { extractUsage, estimateTokens } from "../src/tokens.js";

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "codex-usage-logger-edges-"));
}

async function writeFakeCodex(dir: string, script: string): Promise<string> {
  const path = join(dir, "fake-codex.mjs");
  await writeFile(path, script, "utf8");
  return path;
}

describe("command edge cases", () => {
  it("handles escaping, single quotes, whitespace, trailing escapes, defaults, and empty commands", () => {
    expect(splitCommand("  codex  exec\\ value 'two words' trailing\\")).toEqual(["codex", "exec value", "two words", "trailing\\"]);
    expect(resolveCommand()).toEqual({ command: "npx", baseArgs: ["-y", "@openai/codex"] });
    expect(resolveCommand(["codex", "--foo"])).toEqual({ command: "codex", baseArgs: ["--foo"] });
    expect(() => resolveCommand([])).toThrow("must not be empty");
    expect(buildCodexArgs({})).toEqual(["exec", "-"]);
  });
});

describe("pricing and path edge cases", () => {
  it("resolves model-specific and fallback pricing and exact costs", () => {
    const table = {
      models: { "gpt-test": { inputPerMillion: 3, outputPerMillion: 6, source: "model" } },
      fallback: { inputPerMillion: 1, outputPerMillion: 2, source: "fallback" }
    };
    expect(resolvePricing(table, "gpt-test")?.source).toBe("model");
    expect(resolvePricing(table, "missing")?.source).toBe("fallback");
    expect(resolvePricing(undefined, "missing")).toBeUndefined();
    expect(
      estimateCost(
        { inputTokens: 1_000, outputTokens: 2_000, totalTokens: 3_000, estimated: false, source: "codex-json" },
        { inputPerMillion: 10, outputPerMillion: 20, currency: "EUR", estimated: false }
      )
    ).toMatchObject({ inputCost: 0.01, outputCost: 0.04, totalCost: 0.05, currency: "EUR", estimated: false });
  });

  it("expands home and relative paths", () => {
    expect(expandPath("~")).toContain(process.env.HOME ?? "");
    expect(expandPath("~/x")).toContain("x");
    expect(expandPath("relative/path")).toContain("relative/path");
  });
});

describe("token extraction edge cases", () => {
  it("extracts string token counts and ignores malformed candidates", () => {
    const usage = extractUsage('{"not":"usage"}\nnot json\n{"usage":{"input_tokens":"12","completion_tokens":"13"}}', "");
    expect(usage).toMatchObject({ inputTokens: 12, outputTokens: 13, totalTokens: 25, estimated: false, source: "codex-json" });
    expect(extractUsage("input tokens: 1", "output missing")).toBeUndefined();
    expect(estimateTokens("123456789", { charsPerToken: 3 })).toEqual({ chars: 9, tokens: 3, estimated: true });
  });
});

describe("runCodex edge cases", () => {
  it("supports env merging, stderr storage, hash disabling, and model-specific pricing", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(
      dir,
      `
+process.stdin.resume();
+process.stdin.on("end", () => {
+  console.error("custom secret: " + process.env.CUSTOM_SECRET);
+  console.log("ok");
+});
+`.replace(/^\+/gm, "")
    );

    const result = await runCodex({
      prompt: "prompt",
      codexCommand: [process.execPath, script],
      model: "priced",
      env: { CUSTOM_SECRET: "present" },
      logging: { enabled: false, storeStderr: "raw", hashContent: false },
      pricing: { models: { priced: { inputPerMillion: 1, outputPerMillion: 1, source: "priced" } } }
    });

    expect(result.stderr).toContain("present");
    expect(result.record.content.stderr).toContain("present");
    expect(result.record.content.promptSha256).toBeUndefined();
    expect(result.record.cost?.pricingSource).toBe("priced");
  });

  it("handles spawn errors and logger append disabled", async () => {
    const result = await runCodex({
      prompt: "x",
      codexCommand: ["/definitely/not/a/real/codex"],
      logging: { enabled: false }
    });
    expect(result.success).toBe(false);
    expect(result.exitCode).toBeNull();
    expect(result.stderr).toBeTruthy();

    const logger = createCodexLogger({ logging: { enabled: false } });
    await expect(logger.append(result.record)).resolves.toBeUndefined();
  });

  it("keeps stderr content when timing out", async () => {
    const dir = await tempDir();
    const script = await writeFakeCodex(dir, 'console.error("before"); setTimeout(() => {}, 5000);');
    const path = join(dir, "runs.jsonl");
    const result = await runCodex({ prompt: "x", codexCommand: [process.execPath, script], timeoutMs: 100, logging: { jsonlPath: path, storeStderr: "raw" } });
    expect(result.stderr).toContain("before");
    expect(result.stderr).toContain("Timed out");
    const logged = JSON.parse(await readFile(path, "utf8"));
    expect(logged.content.stderr).toContain("Timed out");
  });
});
