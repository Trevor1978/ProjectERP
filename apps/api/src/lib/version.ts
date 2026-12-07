import { readFileSync } from "node:fs";

function readBuiltAtFile(): string | null {
  try {
    const v = readFileSync("/app/.built-at", "utf8").trim();
    return v || null;
  } catch {
    return null;
  }
}

/** Deploy metadata exposed on GET /api/version (no secrets). */
export function getApiVersion(): { commit: string; builtAt: string } {
  const commit =
    (process.env.SOURCE_COMMIT ?? process.env.GIT_COMMIT ?? "").trim() ||
    "unknown";
  const builtAt =
    (process.env.BUILT_AT ?? "").trim() || readBuiltAtFile() || "unknown";
  return { commit, builtAt };
}