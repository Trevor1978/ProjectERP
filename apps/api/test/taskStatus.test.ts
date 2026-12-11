import assert from "node:assert/strict";
import {
  backfillTaskStatusFromPercent,
  resolveTaskWriteState,
  taskCountsAsComplete,
} from "../src/lib/taskStatus.ts";
import { percentCompleteFromTodos } from "../src/lib/deriveTaskPercent.ts";
import {
  serviceTokenAllowsWorkRoute,
} from "../src/lib/serviceTokenScopes.ts";

assert.equal(backfillTaskStatusFromPercent(0), "backlog");
assert.equal(backfillTaskStatusFromPercent(50), "in_progress");
assert.equal(backfillTaskStatusFromPercent(100), "done");
assert.equal(backfillTaskStatusFromPercent(150), "done");

const base = {
  status: "backlog" as const,
  percentComplete: 40,
  useDerivedPercent: true,
};
const donePatch = resolveTaskWriteState({ status: "done" }, base);
assert.equal(donePatch.status, "done");
assert.equal(donePatch.percentComplete, 100);
assert.equal(donePatch.useDerivedPercent, false);

assert.equal(taskCountsAsComplete("done", 0), true);
assert.equal(taskCountsAsComplete("cancelled", 50), true);
assert.equal(taskCountsAsComplete("in_progress", 100), true);
assert.equal(taskCountsAsComplete("backlog", 10), false);

assert.equal(percentCompleteFromTodos([]), null);
assert.equal(percentCompleteFromTodos([{ status: "done" }]), 100);
assert.equal(
  percentCompleteFromTodos([{ status: "done" }, { status: "backlog" }]),
  50,
);

const taskPatch = serviceTokenAllowsWorkRoute("PATCH", "/api/tasks/task-uuid");
assert.equal(taskPatch.allowed, true);
assert.equal(taskPatch.requiredScope, "work:write");

console.log("taskStatus.test.ts: ok");