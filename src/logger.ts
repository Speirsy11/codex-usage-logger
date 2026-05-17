import { appendJsonl } from "./jsonl.js";
import { DEFAULT_JSONL_PATH } from "./paths.js";
import { runCodex } from "./runCodex.js";
import type { CodexRunOptions, CodexUsageLogger, CodexUsageRecord, LoggingOptions } from "./types.js";

export function createCodexLogger(defaultOptions: Omit<CodexRunOptions, "prompt"> & { logging?: LoggingOptions } = {}): CodexUsageLogger {
  const defaultLogging = defaultOptions.logging;

  return {
    run(options) {
      return runCodex({
        ...defaultOptions,
        ...options,
        logging: {
          ...defaultLogging,
          ...options.logging
        }
      });
    },
    append(record: CodexUsageRecord) {
      const logging = defaultLogging ?? {};
      if (logging.enabled === false) {
        return Promise.resolve();
      }
      return appendJsonl(logging.jsonlPath ?? DEFAULT_JSONL_PATH, record);
    }
  };
}
