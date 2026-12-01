import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { toAuditEntryViewModel } from "../../lib/auditDisplay";
import { AuditHistoryErrorBoundary } from "../../components/AuditHistoryErrorBoundary";
import { AuditHistoryList } from "../../components/AuditHistoryList";
import { Clock, Filter, ChevronLeft, ChevronRight } from "lucide-react";

const ENTITY_TYPES = [
  { value: "", label: "All Types" },
  { value: "client", label: "Customers" },
  { value: "supplier", label: "Suppliers" },
  { value: "project", label: "Projects" },
  { value: "milestone", label: "Milestones" },
  { value: "task", label: "Tasks" },
  { value: "todo", label: "Todos" },
  { value: "time_entry", label: "Time Entries" },
  { value: "procurement", label: "Purchasing" },
  { value: "procurement_line", label: "Purchasing Lines" },
  { value: "asset", label: "Machines" },
  { value: "asset_service_log", label: "Service History" },
  { value: "project_note", label: "A4 Notes" },
  { value: "organization", label: "Organization Settings" },
  { value: "user", label: "Users" },
];

function WorkspaceHistoryPageInner() {
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const limit = 50;

  const queryParams = new URLSearchParams();
  if (entityType) queryParams.set("entityType", entityType);
  if (action) queryParams.set("action", action);
  // Date-only filters: start at local midnight, end at end of selected local day.
  if (startDate) {
    const start = new Date(`${startDate}T00:00:00`);
    if (!Number.isNaN(start.getTime())) {
      queryParams.set("startDate", start.toISOString());
    }
  }
  if (endDate) {
    const end = new Date(`${endDate}T23:59:59.999`);
    if (!Number.isNaN(end.getTime())) {
      queryParams.set("endDate", end.toISOString());
    }
  }
  queryParams.set("limit", String(limit));
  queryParams.set("offset", String(page * limit));

  const { data, isLoading, error } = useQuery({
    queryKey: ["audit-history", entityType, action, startDate, endDate, page],
    queryFn: async () => {
      const res = await api<{
        entries: {
          id: string;
          actorName: string | null;
          action: string;
          actionKind?: "create" | "update" | "delete";
          entityType: string;
          entityId: string;
          entityLabel: string | null;
          createdAt: string;
          diff?: Record<string, unknown> | null;
          fieldChanges?: { field: string; before: unknown; after: unknown }[];
        }[];
        total: number;
        limit: number;
        offset: number;
      }>(`/api/audit/history?${queryParams.toString()}`);
      return {
        ...res,
        entries: (res.entries ?? []).map((e) => toAuditEntryViewModel(e)),
      };
    },
  });

  const totalPages = data ? Math.ceil(data.total / limit) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Change History</h1>
        <button
          type="button"
          onClick={() => setShowFilters(!showFilters)}
          className="flex items-center gap-2 rounded-sm border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Filter className="h-4 w-4" />
          {showFilters ? "Hide" : "Show"} Filters
        </button>
      </div>

      {showFilters && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Type</label>
              <select
                className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                value={entityType}
                onChange={(e) => {
                  setEntityType(e.target.value);
                  setPage(0);
                }}
              >
                {ENTITY_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Action</label>
              <select
                className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">All Actions</option>
                <option value="create">Created</option>
                <option value="update">Updated</option>
                <option value="delete">Deleted</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Start Date</label>
              <input
                type="date"
                className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(0);
                }}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">End Date</label>
              <input
                type="date"
                className="mt-1 w-full rounded border px-2 py-1.5 text-sm"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(0);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {isLoading && (
        <div className="flex items-center justify-center p-12 text-slate-500">
          <Clock className="mr-2 h-5 w-5 animate-spin" />
          Loading history...
        </div>
      )}

      {error && (
        <div className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Failed to load history: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      )}

      {!isLoading && !error && data && (
        <>
          {data.entries.length === 0 ? (
            <div className="rounded border border-slate-200 bg-slate-50 p-12 text-center text-sm text-slate-600">
              No history entries found.
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
                <AuditHistoryList entries={data.entries} variant="compact" showEntityType />
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-slate-200 bg-white px-4 py-3 sm:px-6">
                  <div className="flex flex-1 justify-between sm:hidden">
                    <button
                      type="button"
                      disabled={page === 0}
                      onClick={() => setPage(page - 1)}
                      className="relative inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages - 1}
                      onClick={() => setPage(page + 1)}
                      className="relative ml-3 inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                  <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm text-gray-700">
                        Showing <span className="font-medium">{page * limit + 1}</span> to{" "}
                        <span className="font-medium">
                          {Math.min((page + 1) * limit, data.total)}
                        </span>{" "}
                        of <span className="font-medium">{data.total}</span> results
                      </p>
                    </div>
                    <div>
                      <nav
                        className="isolate inline-flex -space-x-px rounded-md shadow-sm"
                        aria-label="Pagination"
                      >
                        <button
                          type="button"
                          disabled={page === 0}
                          onClick={() => setPage(page - 1)}
                          className="relative inline-flex items-center rounded-l-md border border-gray-300 bg-white px-2 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-40"
                        >
                          <span className="sr-only">Previous</span>
                          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                        </button>
                        <span className="relative inline-flex items-center border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700">
                          Page {page + 1} of {totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={page >= totalPages - 1}
                          onClick={() => setPage(page + 1)}
                          className="relative inline-flex items-center rounded-r-md border border-gray-300 bg-white px-2 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-40"
                        >
                          <span className="sr-only">Next</span>
                          <ChevronRight className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </nav>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function WorkspaceHistoryPage() {
  return (
    <AuditHistoryErrorBoundary title="Organization history">
      <WorkspaceHistoryPageInner />
    </AuditHistoryErrorBoundary>
  );
}
