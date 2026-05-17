export function splitCommand(command: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: "'" | "\"" | undefined;
  let escaping = false;

  for (const char of command) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }

    if (char === "\\") {
      escaping = true;
      continue;
    }

    if (quote) {
      if (char === quote) {
        quote = undefined;
      } else {
        current += char;
      }
      continue;
    }

    if (char === "'" || char === "\"") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current) {
        parts.push(current);
        current = "";
      }
      continue;
    }

    current += char;
  }

  if (escaping) {
    current += "\\";
  }

  if (quote) {
    throw new Error(`Unterminated quote in command: ${command}`);
  }

  if (current) {
    parts.push(current);
  }

  return parts;
}

export function resolveCommand(codexCommand: string | string[] = "npx -y @openai/codex"): { command: string; baseArgs: string[] } {
  const parts = Array.isArray(codexCommand) ? codexCommand : splitCommand(codexCommand);
  if (parts.length === 0) {
    throw new Error("codexCommand must not be empty");
  }

  return {
    command: parts[0],
    baseArgs: parts.slice(1)
  };
}

export function buildCodexArgs(options: { baseArgs?: string[]; codexArgs?: string[]; model?: string }): string[] {
  const args = [...(options.baseArgs ?? []), ...(options.codexArgs ?? []), "exec"];
  if (options.model) {
    args.push("--model", options.model);
  }
  args.push("-");
  return args;
}
