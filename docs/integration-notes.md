# Integration Notes

These notes are for later integrations into `coderabbit-codex-clone`, `AgentWorkbench`, and gstack helpers.

## Recommended Wrapper Pattern

Keep project-specific metadata at the integration boundary:

```ts
import { createCodexLogger } from "codex-usage-logger";

const codex = createCodexLogger({
  logging: { jsonlPath: "~/.codex-usage/runs.jsonl" },
  pricing: {
    fallback: {
      inputPerMillion: 1,
      outputPerMillion: 5,
      source: "local estimate"
    }
  }
});

await codex.run({
  prompt,
  cwd: repoPath,
  metadata: {
    project: "AgentWorkbench",
    workflow: "review",
    branch
  }
});
```

## Privacy

Leave raw content disabled in shared helpers. Use hashes and metadata for aggregation. Only enable redacted storage in local debugging flows where seeing excerpts is worth the storage risk.

## Project Metadata

Suggested metadata fields:

- `project`
- `workflow`
- `repo`
- `branch`
- `commit`
- `taskId`
- `integration`

Avoid storing user prompts or model responses in metadata. Use the content storage options instead so privacy behavior stays centralized.

## CLI Configuration

Prefer command arrays in integrations:

```ts
codexCommand: ["npx", "-y", "@openai/codex"]
```

Use `codexArgs` for stable Codex CLI flags controlled by the integration. The wrapper appends `exec`, optional `--model <model>`, and `-`.

## Aggregation

JSONL is append-only and can be read incrementally by date or copied into a later analytics store. The stable schema is documented in `docs/schema.md`.
