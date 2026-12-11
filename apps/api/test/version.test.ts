import assert from "node:assert/strict";
import { getApiVersion } from "../src/lib/version.ts";

const original = {
  SOURCE_COMMIT: process.env.SOURCE_COMMIT,
  GIT_COMMIT: process.env.GIT_COMMIT,
  BUILT_AT: process.env.BUILT_AT,
};

function restoreEnv() {
  for (const [k, v] of Object.entries(original)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

try {
  delete process.env.SOURCE_COMMIT;
  delete process.env.GIT_COMMIT;
  delete process.env.BUILT_AT;
  const v = getApiVersion();
  assert.equal(v.commit, "unknown");
  assert.equal(typeof v.builtAt, "string");
  assert.deepEqual(Object.keys(v).sort(), ["builtAt", "commit"]);

  process.env.SOURCE_COMMIT = " abc123 ";
  process.env.BUILT_AT = "2026-01-01T00:00:00Z";
  const v2 = getApiVersion();
  assert.equal(v2.commit, "abc123");
  assert.equal(v2.builtAt, "2026-01-01T00:00:00Z");

  delete process.env.SOURCE_COMMIT;
  process.env.GIT_COMMIT = "deadbeef";
  const v3 = getApiVersion();
  assert.equal(v3.commit, "deadbeef");
} finally {
  restoreEnv();
}

console.log("version.test.ts: ok");