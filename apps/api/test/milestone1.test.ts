import assert from "node:assert/strict";
import {
  inferAccessLogEntity,
  serviceTokenAllowsWorkRoute,
} from "../src/lib/serviceTokenScopes.ts";

// Test waiting-on endpoint (GET /api/waiting-on)
const waitingOnRead = serviceTokenAllowsWorkRoute("GET", "/api/waiting-on?who=Trevor");
assert.equal(waitingOnRead.allowed, true);
assert.equal(waitingOnRead.requiredScope, "work:read");

// Test waiting-on should not allow POST
const waitingOnWrite = serviceTokenAllowsWorkRoute("POST", "/api/waiting-on");
assert.equal(waitingOnWrite.allowed, false);

// Test project documents read (GET /api/projects/:id/documents)
const documentsRead = serviceTokenAllowsWorkRoute("GET", "/api/projects/proj-123/documents");
assert.equal(documentsRead.allowed, true);
assert.equal(documentsRead.requiredScope, "work:read");

// Test document link create (POST /api/documents)
const documentCreate = serviceTokenAllowsWorkRoute("POST", "/api/documents");
assert.equal(documentCreate.allowed, true);
assert.equal(documentCreate.requiredScope, "work:write");

// Test document link update (PATCH /api/documents/:id)
const documentUpdate = serviceTokenAllowsWorkRoute("PATCH", "/api/documents/doc-456");
assert.equal(documentUpdate.allowed, true);
assert.equal(documentUpdate.requiredScope, "work:write");

// Test document link delete (DELETE /api/documents/:id)
const documentDelete = serviceTokenAllowsWorkRoute("DELETE", "/api/documents/doc-789");
assert.equal(documentDelete.allowed, true);
assert.equal(documentDelete.requiredScope, "work:write");

// Test project creation (POST /api/projects) - now allowed under work:write
const projectCreate = serviceTokenAllowsWorkRoute("POST", "/api/projects");
assert.equal(projectCreate.allowed, true);
assert.equal(projectCreate.requiredScope, "work:write");

// Test entity inference for waiting-on endpoint
const waitingOnEntity = inferAccessLogEntity("/api/waiting-on?who=Trevor");
assert.equal(waitingOnEntity.entityType, "todo");
assert.equal(waitingOnEntity.entityId, null);

// Test entity inference for document link
const documentEntity = inferAccessLogEntity("/api/documents/doc-uuid");
assert.equal(documentEntity.entityType, "document");
assert.equal(documentEntity.entityId, "doc-uuid");

console.log("milestone1.test.ts: ok");
