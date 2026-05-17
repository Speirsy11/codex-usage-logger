import type { TokenEstimate, TokenEstimateOptions, Usage } from "./types.js";

const DEFAULT_CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string, options: TokenEstimateOptions = {}): TokenEstimate {
  const charsPerToken = options.charsPerToken ?? DEFAULT_CHARS_PER_TOKEN;
  const normalizedLength = text.replace(/\s+/g, " ").trim().length;
  return {
    chars: text.length,
    tokens: Math.max(0, Math.ceil(normalizedLength / charsPerToken)),
    estimated: true
  };
}

export function estimateUsage(prompt: string, stdout: string, stderr: string): Usage {
  const inputTokens = estimateTokens(prompt).tokens;
  const outputTokens = estimateTokens(`${stdout}\n${stderr}`.trim()).tokens;
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimated: true,
    source: "estimate"
  };
}

export function extractUsage(stdout: string, stderr: string): Usage | undefined {
  const combined = `${stdout}\n${stderr}`;
  const jsonUsage = extractJsonUsage(combined);
  if (jsonUsage) {
    return { ...jsonUsage, estimated: false, source: "codex-json" };
  }

  const textUsage = extractTextUsage(combined);
  if (textUsage) {
    return { ...textUsage, estimated: false, source: "parsed-output" };
  }

  return undefined;
}

function extractJsonUsage(text: string): Omit<Usage, "estimated" | "source"> | undefined {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
      continue;
    }

    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate = (isRecord(parsed.usage) ? parsed.usage : parsed) as Record<string, unknown>;
      const input = numberFrom(candidate.inputTokens ?? candidate.input_tokens ?? candidate.promptTokens ?? candidate.prompt_tokens);
      const output = numberFrom(candidate.outputTokens ?? candidate.output_tokens ?? candidate.completionTokens ?? candidate.completion_tokens);
      const total = numberFrom(candidate.totalTokens ?? candidate.total_tokens);
      if (input !== undefined && output !== undefined) {
        return {
          inputTokens: input,
          outputTokens: output,
          totalTokens: total ?? input + output
        };
      }
    } catch {
      continue;
    }
  }

  return undefined;
}

function extractTextUsage(text: string): Omit<Usage, "estimated" | "source"> | undefined {
  const input = matchTokenCount(text, /\b(?:input|prompt)\s*tokens?\s*[:=]\s*([0-9,]+)/i);
  const output = matchTokenCount(text, /\b(?:output|completion)\s*tokens?\s*[:=]\s*([0-9,]+)/i);
  const total = matchTokenCount(text, /\btotal\s*tokens?\s*[:=]\s*([0-9,]+)/i);

  if (input !== undefined && output !== undefined) {
    return {
      inputTokens: input,
      outputTokens: output,
      totalTokens: total ?? input + output
    };
  }

  return undefined;
}

function matchTokenCount(text: string, pattern: RegExp): number | undefined {
  const match = text.match(pattern);
  return match ? Number.parseInt(match[1].replace(/,/g, ""), 10) : undefined;
}

function numberFrom(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && /^\d+$/.test(value)) {
    return Number.parseInt(value, 10);
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
