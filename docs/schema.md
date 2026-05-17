# JSONL Schema

Each run appends one JSON object line. The v1 record shape is stable:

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

## Field Notes

`schemaVersion` is currently `1`.

`id` is a random UUID for the individual wrapper run.

`command` and `args` record the exact spawned executable and argument array. `shell` is not used.

`usage.source` is:

- `codex-json` when usage was parsed from JSON output.
- `parsed-output` when usage was parsed from recognizable text output.
- `estimate` when no exact usage was found.

`content` stores raw text only when explicitly configured with `storePrompt`, `storeOutput`, or `storeStderr`. By default it stores character counts and SHA-256 hashes.

`cost` is omitted when no applicable pricing config is supplied.

`metadata` is caller-defined JSON-compatible context such as project, workflow, branch, task type, or integration name.
