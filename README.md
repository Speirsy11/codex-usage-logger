# codex-usage-logger

Reusable TypeScript wrapper around `codex exec` that runs the locally authenticated Codex CLI and appends structured usage records (tokens, model, cost) to JSONL. Prompts and outputs are redacted by default — the logger only records hashes and character counts unless explicitly opted in.

Use `runCodex({ prompt, cwd, metadata })` from any Node project to instrument Codex usage, or wire a per-project `createCodexLogger` to keep state out of the global process.
