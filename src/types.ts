export type ContentStorageMode = false | "raw" | "redacted";

export type UsageSource = "codex-json" | "parsed-output" | "estimate";

export type RedactionOptions = {
  replacement?: string;
};

export type LoggingOptions = {
  jsonlPath?: string;
  enabled?: boolean;
  storePrompt?: ContentStorageMode;
  storeOutput?: ContentStorageMode;
  storeStderr?: ContentStorageMode;
  hashContent?: boolean;
  redaction?: RedactionOptions;
};

export type TokenEstimateOptions = {
  charsPerToken?: number;
};

export type TokenEstimate = {
  tokens: number;
  estimated: true;
  chars: number;
};

export type Usage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimated: boolean;
  source: UsageSource;
};

export type PricingForModel = {
  inputPerMillion: number;
  outputPerMillion: number;
  currency?: "USD" | string;
  source?: string;
  estimated?: boolean;
};

export type PricingTable = {
  models?: Record<string, PricingForModel>;
  fallback?: PricingForModel;
};

export type CostEstimate = {
  inputCost: number;
  outputCost: number;
  totalCost: number;
  currency: "USD" | string;
  estimated: boolean;
  pricingSource?: string;
};

export type CodexRunOptions = {
  prompt: string;
  cwd?: string;
  codexCommand?: string | string[];
  codexArgs?: string[];
  model?: string;
  metadata?: Record<string, unknown>;
  logging?: LoggingOptions;
  pricing?: PricingTable | PricingForModel;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  dryRun?: boolean;
};

export type CodexUsageRecord = {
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
  usage: Usage;
  cost?: CostEstimate;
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

export type CodexRunResult = {
  record: CodexUsageRecord;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  success: boolean;
  timedOut: boolean;
};

export type CodexUsageLogger = {
  run(options: Omit<CodexRunOptions, "logging"> & { logging?: LoggingOptions }): Promise<CodexRunResult>;
  append(record: CodexUsageRecord): Promise<void>;
};
