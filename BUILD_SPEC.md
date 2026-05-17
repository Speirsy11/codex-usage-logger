# Build spec: codex-usage-logger

Build a reusable TypeScript npm package named `codex-usage-logger`.

## Product goal

A library-first wrapper around the Codex CLI (`codex exec`) that runs Codex and appends structured usage logs to JSONL. The package should help Charlie track usage, token estimates, durations, model/session metadata, and estimated cost across multiple Codex-backed projects.

Do not call OpenAI APIs directly. This package wraps the locally authenticated Codex CLI, typically via `npx -y @openai/codex` or a configured command.

## User decisions

1. Package name: `codex-usage-logger`.
2. Primary use case: wrap `codex exec` and log every run, then calculate estimated cost from captured usage info.
3. Fields: support all likely fields, but choose privacy-safe important defaults.
4. Storage: JSONL only for v1.
5. Token counting: support exact usage if Codex emits it; otherwise estimate with `estimated: true`.
6. Privacy: do not store raw prompts/outputs by default. Allow opt-in raw/redacted storage.
7. Integration shape: library first.
8. For now, build package with high test coverage; integrations into other projects come later.

## Package API

Expose named exports from `src/index.ts`:

- `runCodex(options): Promise<CodexRunResult>`
- `createCodexLogger(options): CodexUsageLogger`
- `estimateTokens(text, options?): TokenEstimate`
- `estimateCost(usage, pricing): CostEstimate`
- `appendJsonl(path, record): Promise<void>`
- `redactText(text, options?): string`
- useful types

Suggested usage:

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
```

## Required options

`runCodex` options:

- `prompt: string`
- `cwd?: string`
- `codexCommand?: string | string[]` default `npx -y @openai/codex`
- `codexArgs?: string[]` appended before/around exec args as appropriate
- `model?: string`
- `metadata?: Record<string, unknown>`
- `logging?: LoggingOptions`
- `pricing?: PricingTable | PricingForModel`
- `timeoutMs?: number` default sensible, e.g. 30 minutes
- `env?: NodeJS.ProcessEnv`
- `dryRun?: boolean` for tests; should not spawn Codex, returns deterministic fake result and logs if configured

`LoggingOptions`:

- `jsonlPath?: string` default `~/.codex-usage/runs.jsonl`
- `enabled?: boolean` default true if logging object is supplied, otherwise true with default path? Choose sensible. I prefer enabled by default and default path.
- `storePrompt?: false | "raw" | "redacted"` default false
- `storeOutput?: false | "raw" | "redacted"` default false
- `storeStderr?: false | "raw" | "redacted"` default false
- `hashContent?: boolean` default true
- `redaction?: RedactionOptions`

## JSONL record requirements

Each run appends one JSON object line with stable schema:

```ts
type CodexUsageRecord = {
  schemaVersion: 1;
  id: string;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  cwd?: string;
  command: string;
  args: string[];
  codexVersion?: string;
  model?: string;
  sessionId?: string;
  exitCode: number | null;
  signal?: string | null;
  success: boolean;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimated: boolean;
    source: "codex-json" | "parsed-output" | "estimate";
  };
  cost?: {
    inputCost: number;
    outputCost: number;
    totalCost: number;
    currency: "USD" | string;
    estimated: boolean;
    pricingSource?: string;
  };
  content: {
    promptChars: number;
    outputChars: number;
    stderrChars: number;
    promptSha256?: string;
    outputSha256?: string;
    stderrSha256?: string;
    prompt?: string;
    output?: string;
    stderr?: string;
  };
  metadata?: Record<string, unknown>;
};
```

## Codex invocation requirements

- Use `spawn` with `shell: false` and argument arrays.
- Send prompt via stdin using `codex exec -`; do not pass large prompt as argv.
- Support command string splitting for `"npx -y @openai/codex"` but document that array is safest.
- Add model via `--model <model>` if supplied.
- Preserve `codexArgs` safely.
- Capture stdout/stderr.
- Handle timeout, child process error, close, and stdin EPIPE safely without double resolve/reject.

## Token usage extraction

Support exact usage if available, but do not depend on it.

- If Codex emits JSONL or text with recognizable usage metadata, parse it where feasible.
- Otherwise estimate tokens from prompt/stdout/stderr text.
- Use simple deterministic token estimator by default: roughly 4 chars per token, with handling for whitespace and CJK not required.
- Usage must include `estimated: true` unless exact data was parsed.

## Cost estimation

- Never hardcode fragile current provider pricing as authoritative.
- Provide configurable `pricing` with `{ inputPerMillion, outputPerMillion, currency, source }`.
- If model-specific table supplied and model unknown, omit cost or use fallback if supplied.
- Mark cost `estimated: usage.estimated || pricing.estimated !== false`.
- Use dollars as number, not formatted string.

## Privacy and redaction

Default: do not store raw prompt/output/stderr. Store char counts and SHA-256 hashes.

Redact if storing redacted content:

- OpenAI-style `sk-...` tokens
- dotenv assignments containing KEY/TOKEN/SECRET/PASSWORD/PASS/CREDENTIAL
- private keys
- GitHub `ghp_`, `github_pat_`
- Bearer tokens

## Tests and quality

Use Vitest with V8 coverage or Node test + coverage, whichever is easiest. Aim for high coverage, preferably 90%+ lines/branches/functions/statements.

Required tests:

- command splitting and array command handling
- safe codex invocation arg construction
- stdin prompt passing behavior via fake Node script
- JSONL append creates parent dir and appends valid line
- default privacy: no raw prompt/output stored
- raw/redacted storage modes
- redaction patterns
- token estimation
- exact/parsed usage extraction if implemented
- cost estimation with configurable pricing
- timeout/failed command behavior logs failure record
- metadata is included
- dryRun works without spawning

## Docs

Create:

- `README.md` with install, usage, privacy defaults, pricing config, examples.
- `docs/schema.md` documenting JSONL schema.
- `docs/integration-notes.md` for later use in `coderabbit-codex-clone`, `AgentWorkbench`, and gstack helpers.

## Verification

Run:

- `npm install`
- `npm test`
- coverage command
- `npm run build`

Commit only if tests, coverage, and build pass.
