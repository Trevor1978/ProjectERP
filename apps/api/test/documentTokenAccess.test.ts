import assert from "node:assert/strict";
import {
  serviceTokenAllowsWorkRoute,
} from "../src/lib/serviceTokenScopes.ts";

// Test that document link routes are accessible via service tokens
// (These routes were moved from extra.ts to work.ts to fix the 403 bug)

// GET /api/projects/:id/documents - should be allowed (work:read)
const getProjectDocs = serviceTokenAllowsWorkRoute("GET", "/api/projects/proj-123/documents");
assert.equal(getProjectDocs.allowed, true);
assert.equal(getProjectDocs.requiredScope, "work:read");

// POST /api/documents - should be allowed (work:write)
const createDoc = serviceTokenAllowsWorkRoute("POST", "/api/documents");
assert.equal(createDoc.allowed, true);
assert.equal(createDoc.requiredScope, "work:write");

// PATCH /api/documents/:id - should be allowed (work:write)
const updateDoc = serviceTokenAllowsWorkRoute("PATCH", "/api/documents/doc-456");
assert.equal(updateDoc.allowed, true);
assert.equal(updateDoc.requiredScope, "work:write");

// DELETE /api/documents/:id - should be allowed (work:write)
const deleteDoc = serviceTokenAllowsWorkRoute("DELETE", "/api/documents/doc-789");
assert.equal(deleteDoc.allowed, true);
assert.equal(deleteDoc.requiredScope, "work:write");

// Verify other extra.ts routes still blocked for service tokens
// GET /api/saved-filters - should be blocked (stays in extra.ts with denyServiceAccount)
const savedFilters = serviceTokenAllowsWorkRoute("GET", "/api/saved-filters");
assert.equal(savedFilters.allowed, false);

// GET /api/notifications - should be blocked
const notifications = serviceTokenAllowsWorkRoute("GET", "/api/notifications");
assert.equal(notifications.allowed, false);

// GET /api/projects/:id/handover - should be blocked (handover stays in extra.ts)
const handover = serviceTokenAllowsWorkRoute("GET", "/api/projects/proj-123/handover");
assert.equal(handover.allowed, false);

console.log("documentTokenAccess.test.ts: ok");
