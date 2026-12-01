import assert from "node:assert/strict";
import {
  cellDateDay,
  dateRangeMatches,
  formatDateRangeFilterLabel,
  isDateColumnHeader,
  isDateRangeFilterActive,
} from "./workspaceTableUtils";

assert.equal(isDateColumnHeader("Due"), true);
assert.equal(isDateColumnHeader("Need by"), true);
assert.equal(isDateColumnHeader("Start"), true);
assert.equal(isDateColumnHeader("End"), true);
assert.equal(isDateColumnHeader("Status"), false);
assert.equal(isDateColumnHeader("Title"), false);

assert.equal(isDateRangeFilterActive(undefined), false);
assert.equal(isDateRangeFilterActive({ from: "", to: "" }), false);
assert.equal(isDateRangeFilterActive({ from: "2025-01-01", to: "" }), true);
assert.equal(isDateRangeFilterActive({ from: "", to: "2025-01-31" }), true);

assert.equal(cellDateDay(null), null);
assert.equal(cellDateDay(""), null);
assert.equal(cellDateDay("not-a-date"), null);

const noonLocal = new Date(2025, 5, 15, 12, 0, 0);
assert.equal(cellDateDay(noonLocal.toISOString()), "2025-06-15");

assert.equal(
  dateRangeMatches("2025-06-15T12:00:00.000Z", { from: "2025-06-01", to: "2025-06-30" }),
  true,
);
assert.equal(
  dateRangeMatches(noonLocal.toISOString(), { from: "2025-06-15", to: "2025-06-15" }),
  true,
);
assert.equal(
  dateRangeMatches(noonLocal.toISOString(), { from: "2025-06-16", to: "" }),
  false,
);
assert.equal(
  dateRangeMatches(noonLocal.toISOString(), { from: "", to: "2025-06-14" }),
  false,
);
assert.equal(dateRangeMatches(null, { from: "2025-01-01", to: "2025-12-31" }), false);
assert.equal(dateRangeMatches(noonLocal.toISOString(), { from: "", to: "" }), true);

assert.equal(
  formatDateRangeFilterLabel({ from: "2025-01-01", to: "2025-01-31" }),
  "2025-01-01 – 2025-01-31",
);
assert.equal(formatDateRangeFilterLabel({ from: "2025-01-01", to: "" }), "from 2025-01-01");
assert.equal(formatDateRangeFilterLabel({ from: "", to: "2025-01-31" }), "to 2025-01-31");

console.log("workspaceTableUtils.test.ts: ok");
