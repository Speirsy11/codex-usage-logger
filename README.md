# codex-usage-logger

Reusable TypeScript wrapper around `codex exec` that appends structured usage records to JSONL.

The package runs the locally authenticated Codex CLI. It does not call OpenAI APIs directly.

## Install

```sh
npm install codex-usage-logger
```

## Usage

```ts
import { runCodex } from "codex-usage-logger";

const result = await runCodex({
  prompt: "Review this repo",
  cwd: "/path/to/repo",
  metadata: { project: "budget-buddy", workflow: "review" },
  logging: {
    jsonlPath: "~/.codex-usage/runs.jsonl"
  }
});

console.log(result.success, result.record.usage);
```

By default, `runCodex` invokes:

```sh
npx -y @openai/codex exec -
```

The prompt is written to stdin, not passed through argv. If you configure the command, array form is safest:

```ts
await runCodex({
  prompt: "Fix the failing tests",
  codexCommand: ["npx", "-y", "@openai/codex"],
  codexArgs: ["--sandbox", "workspace-write"],
  model: "gpt-5.2"
});
```

String commands such as `"npx -y @openai/codex"` are split with basic shell-like quote handling, but no shell is used.

## Privacy Defaults

Logging is enabled by default and writes to `~/.codex-usage/runs.jsonl`.

Raw prompt, stdout, and stderr are not stored by default. Records include character counts and SHA-256 hashes so duplicate content can be correlated without storing the content itself.

To opt in:

```ts
await runCodex({
  prompt,
  logging: {
    storePrompt: "redacted",
    storeOutput: false,
    storeStderr: "redacted"
  }
});
```

Redaction covers OpenAI-style `sk-...` tokens, dotenv assignments containing key/token/secret/password/pass/credential, private keys, GitHub tokens, and bearer tokens.

## Pricing

Pricing is configurable. The library does not hardcode provider pricing as authoritative.

```ts
await runCodex({
  prompt,
  model: "example-model",
  pricing: {
    models: {
      "example-model": {
        inputPerMillion: 1.25,
        outputPerMillion: 10,
        currency: "USD",
        source: "internal config"
      }
    },
    fallback: {
      inputPerMillion: 2,
      outputPerMillion: 8,
      currency: "USD",
      source: "fallback estimate"
    }
  }
});
```

Costs are numeric dollar amounts, not formatted strings. Cost estimates are marked estimated if token usage is estimated or the pricing entry does not explicitly set `estimated: false`.

## Token Usage

If Codex emits recognizable JSONL or text usage metadata, the library records parsed usage with `estimated: false`. Otherwise it uses a deterministic estimate of roughly four normalized characters per token and records `estimated: true`.

## Logger Instance

```ts
import { createCodexLogger } from "codex-usage-logger";

const codex = createCodexLogger({
  cwd: "/path/to/repo",
  logging: { jsonlPath: "~/.codex-usage/runs.jsonl" }
});

await codex.run({
  prompt: "Summarize open TODOs",
  metadata: { project: "AgentWorkbench" }
});
```

## Utilities

Named exports include:

- `runCodex(options)`
- `createCodexLogger(options)`
- `estimateTokens(text, options?)`
- `estimateCost(usage, pricing)`
- `appendJsonl(path, record)`
- `redactText(text, options?)`
- useful TypeScript types

## Development

```sh
npm install
npm test
npm run coverage
npm run build
```
