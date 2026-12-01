/** Canonical filter tokens per column (pipe-separated). Used for exact value matching in table filters. */
export function filterCell(...parts: (string | number | null | undefined)[]): string {
  const seen = new Set<string>();
  for (const p of parts) {
    if (p == null) continue;
    const t = String(p).trim().toLowerCase();
    if (t) seen.add(t);
  }
  return [...seen].join("|");
}

export function columnFilterMatches(cellFilterValue: string, userFilter: string): boolean {
  const fv = userFilter.trim().toLowerCase();
  if (!fv) return true;
  const tokens = cellFilterValue
    .split("|")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.some((t) => t === fv);
}

/** Workspace table headers that store ISO timestamps and should use a date-range filter. */
const DATE_COLUMN_HEADERS = new Set(["Start", "End", "Due", "Need by"]);

export function isDateColumnHeader(header: string): boolean {
  return DATE_COLUMN_HEADERS.has(header);
}

export type DateRangeFilter = {
  from: string;
  to: string;
};

export function isDateRangeFilterActive(range: DateRangeFilter | undefined): boolean {
  if (!range) return false;
  return Boolean(range.from.trim() || range.to.trim());
}

/** Local calendar day (YYYY-MM-DD) from an ISO/date cell value; null if empty or invalid. */
export function cellDateDay(value: string | number | null | undefined): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Inclusive day-only range match. Empty from/to means open-ended on that side. */
export function dateRangeMatches(
  cellValue: string | number | null | undefined,
  range: DateRangeFilter,
): boolean {
  const from = range.from.trim();
  const to = range.to.trim();
  if (!from && !to) return true;
  const day = cellDateDay(cellValue);
  if (!day) return false;
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function formatDateRangeFilterLabel(range: DateRangeFilter): string {
  const from = range.from.trim();
  const to = range.to.trim();
  if (from && to) return `${from} – ${to}`;
  if (from) return `from ${from}`;
  if (to) return `to ${to}`;
  return "";
}

export type CompletedTab =
  | "projects"
  | "tasks"
  | "todos"
  | "procurement";

export function isCompletedStatus(tab: CompletedTab, status: string): boolean {
  switch (tab) {
    case "projects":
      return status === "closed";
    case "tasks":
      return false;
    case "todos":
      return status === "done" || status === "cancelled";
    case "procurement":
      return status === "closed" || status === "cancelled";
    default:
      return false;
  }
}

export const TABS_WITH_COMPLETED: CompletedTab[] = ["projects", "tasks", "todos", "procurement"];
