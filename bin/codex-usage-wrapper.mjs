#!/usr/bin/env node
import { runCodex } from "../dist/index.js";

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", async () => {
  const prompt = Buffer.concat(chunks).toString("utf8");
  const argv = process.argv.slice(2);
  let model;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--model" && argv[index + 1]) {
      model = argv[index + 1];
      index += 1;
    }
  }

  try {
    const result = await runCodex({
      prompt,
      cwd: process.cwd(),
      codexCommand: ["npx", "-y", "@openai/codex"],
      model: model && !["default", "codex-default", ""].includes(model) ? model : undefined,
      timeoutMs: Number(process.env.CODEX_USAGE_LOGGER_TIMEOUT_MS ?? 300000),
      logging: {
        jsonlPath: process.env.CODEX_USAGE_LOGGER_JSONL ?? "~/.codex-usage/runs.jsonl",
        storePrompt: process.env.CODEX_USAGE_LOGGER_STORE_PROMPT === "true" ? "redacted" : false,
        storeOutput: process.env.CODEX_USAGE_LOGGER_STORE_OUTPUT === "true" ? "redacted" : false,
        storeStderr: process.env.CODEX_USAGE_LOGGER_STORE_STDERR === "true" ? "redacted" : false
      },
      pricing: process.env.CODEX_USAGE_LOGGER_PRICE_INPUT_PER_MILLION && process.env.CODEX_USAGE_LOGGER_PRICE_OUTPUT_PER_MILLION
        ? {
            fallback: {
              inputPerMillion: Number(process.env.CODEX_USAGE_LOGGER_PRICE_INPUT_PER_MILLION),
              outputPerMillion: Number(process.env.CODEX_USAGE_LOGGER_PRICE_OUTPUT_PER_MILLION),
              currency: process.env.CODEX_USAGE_LOGGER_PRICE_CURRENCY ?? "USD",
              source: process.env.CODEX_USAGE_LOGGER_PRICE_SOURCE ?? "environment"
            }
          }
        : undefined,
      metadata: {
        project: "AgentWorkbench",
        integration: "TRADINGAGENTS_CODEX_COMMAND",
        workflow: process.env.AGENTWORKBENCH_WORKFLOW ?? "trading_agents_legacy",
        subject: process.env.AGENTWORKBENCH_SUBJECT,
        wrapperArgv: argv
      }
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exit(result.exitCode ?? (result.success ? 0 : 1));
  } catch (error) {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exit(1);
  }
});
process.stdin.resume();
