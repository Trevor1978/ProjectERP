import assert from "node:assert/strict";
import {
  serviceTokenAllowsWorkRoute,
  inferAccessLogEntity,
} from "../src/lib/serviceTokenScopes.ts";

// Test dashboard endpoint accessibility via service tokens
const dashboardRead = serviceTokenAllowsWorkRoute("GET", "/api/dashboard");
assert.equal(dashboardRead.allowed, true);
assert.equal(dashboardRead.requiredScope, "work:read");

// Dashboard should not allow write operations
const dashboardWrite = serviceTokenAllowsWorkRoute("POST", "/api/dashboard");
assert.equal(dashboardWrite.allowed, false);

const dashboardPatch = serviceTokenAllowsWorkRoute("PATCH", "/api/dashboard");
assert.equal(dashboardPatch.allowed, false);

// Test entity inference for dashboard endpoint
const dashboardEntity = inferAccessLogEntity("/api/dashboard");
assert.equal(dashboardEntity.entityType, "dashboard");
assert.equal(dashboardEntity.entityId, null);

console.log("dashboard.test.ts: ok");
