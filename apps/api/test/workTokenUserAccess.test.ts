import assert from "node:assert/strict";
import { serviceTokenAllowsWorkRoute } from "../src/lib/serviceTokenScopes.ts";
import { WORK_TOKEN_USER_FIELDS } from "../src/routes/work.ts";

const workUsers = serviceTokenAllowsWorkRoute("GET", "/api/work/users");
assert.equal(workUsers.allowed, true);
assert.equal(workUsers.requiredScope, "work:read");

const orgUsers = serviceTokenAllowsWorkRoute("GET", "/api/org/users");
assert.equal(orgUsers.allowed, false);

const projectMembers = serviceTokenAllowsWorkRoute(
  "GET",
  "/api/projects/proj-abc/members",
);
assert.equal(projectMembers.allowed, true);
assert.equal(projectMembers.requiredScope, "work:read");

assert.deepEqual([...WORK_TOKEN_USER_FIELDS], ["id", "name", "email"]);

console.log("workTokenUserAccess.test.ts: ok");