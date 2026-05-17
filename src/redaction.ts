import type { RedactionOptions } from "./types.js";

const DEFAULT_REPLACEMENT = "[REDACTED]";

const REDACTION_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bghp_[A-Za-z0-9_]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}\b/gi,
  /(^|\n)([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL)[A-Z0-9_]*\s*=\s*)(["']?)[^\s"']+(\3)/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
];

export function redactText(text: string, options: RedactionOptions = {}): string {
  const replacement = options.replacement ?? DEFAULT_REPLACEMENT;
  return REDACTION_PATTERNS.reduce((current, pattern) => {
    if (pattern.source.includes("KEY|TOKEN")) {
      return current.replace(pattern, (_match, prefix: string, assignment: string) => `${prefix}${assignment}${replacement}`);
    }

    return current.replace(pattern, replacement);
  }, text);
}
