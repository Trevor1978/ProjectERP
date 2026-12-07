import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ExternalLink, FileText, Calendar, AlertCircle } from "lucide-react";
import { api } from "../lib/api";

type WaitingTodo = {
  todoId: string;
  todoTitle: string;
  todoDueAt: string | null;
  todoPriority: string;
  todoStatus: string;
  taskTitle: string;
};

type WaitingProject = {
  projectId: string;
  projectName: string;
  todos: WaitingTodo[];
};

type ProjectInfo = {
  id: string;
  name: string;
  ownerBot: string | null;
  supportBots: string | null;
  openTodoCount: number;
  nearestDueAt: string | null;
  documentLinks: { label: string; url: string; kind: string }[];
};

type UpcomingItem = {
  type: "todo" | "task";
  id: string;
  title: string;
  dueAt: string | null;
  projectId: string;
  projectName: string;
  taskTitle: string | null;
  priority: string | null;
  version: number;
};

type DashboardData = {
  waitingOnTrevor: WaitingProject[];
  projects: {
    project?: Record<string, ProjectInfo[]>;
    proposal?: Record<string, ProjectInfo[]>;
  };
  upcoming: UpcomingItem[];
  ownerBotCounts: Record<string, number>;
};

export function DashboardPage() {
  const qc = useQueryClient();
  const [markingKey, setMarkingKey] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<DashboardData>("/api/dashboard"),
  });

  async function markItemDone(item: UpcomingItem) {
    const rowKey = `${item.type}-${item.id}`;
    setMarkingKey(rowKey);
    await qc.cancelQueries({ queryKey: ["dashboard"] });
    qc.setQueryData<DashboardData>(["dashboard"], (old) => {
      if (!old) return old;
      return {
        ...old,
        upcoming: old.upcoming.filter(
          (u) => !(u.type === item.type && u.id === item.id),
        ),
      };
    });
    try {
      const path =
        item.type === "task"
          ? `/api/tasks/${item.id}`
          : `/api/todos/${item.id}`;
      await api(path, {
        method: "PATCH",
        body: JSON.stringify({ status: "done", version: item.version }),
      });
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      await qc.invalidateQueries({ queryKey: ["tasks-all"] });
      await qc.invalidateQueries({ queryKey: ["todos-all"] });
    } catch {
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
    } finally {
      setMarkingKey(null);
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1600px] p-4">
        <p className="text-slate-500">Loading dashboard…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[1600px] p-4">
        <p className="text-red-600">Failed to load dashboard</p>
      </div>
    );
  }

  const now = new Date();

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <Link to="/launcher" className="text-sm text-slate-600 hover:text-slate-900">
          All workspaces →
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Waiting on Trevor */}
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Waiting on Trevor</h2>
              <Link
                to="/waiting?who=Trevor"
                className="text-xs text-blue-700 hover:underline"
              >
                View all
              </Link>
            </div>
          </div>
          <div className="max-h-[400px] overflow-y-auto">
            {data.waitingOnTrevor.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No items waiting on Trevor</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.waitingOnTrevor.map((proj) => (
                  <div key={proj.projectId} className="p-3">
                    <Link
                      to={`/p/${proj.projectId}`}
                      className="font-medium text-slate-900 hover:text-blue-700"
                    >
                      {proj.projectName}
                    </Link>
                    <div className="mt-2 space-y-1">
                      {proj.todos.slice(0, 3).map((todo) => (
                        <div key={todo.todoId} className="flex items-start gap-2 text-xs">
                          <span
                            className={`inline-block rounded px-1.5 py-0.5 font-medium ${
                              todo.todoPriority === "urgent"
                                ? "bg-red-100 text-red-800"
                                : todo.todoPriority === "high"
                                  ? "bg-orange-100 text-orange-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {todo.todoPriority}
                          </span>
                          <Link
                            to={`/workspace/todos/${todo.todoId}`}
                            className="flex-1 text-slate-700 hover:text-blue-700"
                          >
                            {todo.todoTitle}
                          </Link>
                        </div>
                      ))}
                      {proj.todos.length > 3 && (
                        <p className="text-xs text-slate-500">
                          +{proj.todos.length - 3} more
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Upcoming and Overdue */}
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <h2 className="font-semibold text-slate-900">Upcoming & Overdue</h2>
            <p className="text-xs text-slate-600">Next 14 days + overdue</p>
          </div>
          <div className="max-h-[400px] overflow-y-auto">
            {data.upcoming.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Nothing upcoming</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.upcoming.slice(0, 15).map((item) => {
                  const dueDate = item.dueAt ? new Date(item.dueAt) : null;
                  const isOverdue = dueDate && dueDate < now;
                  return (
                    <div
                      key={`${item.type}-${item.id}`}
                      className={`p-3 ${isOverdue ? "bg-red-50" : ""}`}
                    >
                      <div className="flex items-start gap-2">
                        {isOverdue && (
                          <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-600" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                                item.type === "task"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-green-100 text-green-800"
                              }`}
                            >
                              {item.type}
                            </span>
                            {dueDate && (
                              <span className="text-xs text-slate-500">
                                {dueDate.toLocaleDateString()}
                              </span>
                            )}
                          </div>
                          <Link
                            to={
                              item.type === "task"
                                ? `/workspace/tasks/${item.id}`
                                : `/workspace/todos/${item.id}`
                            }
                            className="mt-1 block font-medium text-slate-900 hover:text-blue-700"
                          >
                            {item.title}
                          </Link>
                          <p className="text-xs text-slate-600">{item.projectName}</p>
                        </div>
                        <button
                          type="button"
                          className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                          disabled={markingKey === `${item.type}-${item.id}`}
                          onClick={() => {
                            void markItemDone(item);
                          }}
                        >
                          {markingKey === `${item.type}-${item.id}` ? "…" : "Mark done"}
                        </button>
                      </div>
                    </div>
                  );
                })}
                {data.upcoming.length > 15 && (
                  <p className="p-3 text-xs text-slate-500">
                    +{data.upcoming.length - 15} more items
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Projects and Proposals */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h2 className="font-semibold text-slate-900">Projects & Proposals</h2>
        </div>
        <div className="p-4">
          {["project", "proposal"].map((kind) => {
            const kindData = data.projects[kind as "project" | "proposal"] || {};
            const statuses = ["active", "draft", "on_hold", "closed"];
            const hasAny = statuses.some((status) => kindData[status]?.length > 0);
            
            if (!hasAny) return null;

            return (
              <div key={kind} className="mb-6 last:mb-0">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-700">
                  {kind === "proposal" ? "Proposals" : "Projects"}
                </h3>
                <div className="space-y-4">
                  {statuses.map((status) => {
                    const projects = kindData[status] || [];
                    if (projects.length === 0) return null;

                    return (
                      <div key={status}>
                        <h4 className="mb-2 text-xs font-medium text-slate-600">
                          {status.replace("_", " ")}
                        </h4>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {projects.map((proj) => (
                            <div
                              key={proj.id}
                              className="rounded border border-slate-200 bg-slate-50 p-3"
                            >
                              <Link
                                to={`/p/${proj.id}`}
                                className="font-medium text-slate-900 hover:text-blue-700"
                              >
                                {proj.name}
                              </Link>
                              {proj.ownerBot && (
                                <p className="mt-1 text-xs text-slate-600">
                                  Bot: {proj.ownerBot}
                                </p>
                              )}
                              {proj.supportBots && (
                                <p className="text-xs text-slate-500">
                                  Support: {proj.supportBots}
                                </p>
                              )}
                              <div className="mt-2 flex items-center gap-3 text-xs text-slate-600">
                                {proj.openTodoCount > 0 && (
                                  <span>{proj.openTodoCount} open</span>
                                )}
                                {proj.nearestDueAt && (
                                  <span className="flex items-center gap-1">
                                    <Calendar className="h-3 w-3" />
                                    {new Date(proj.nearestDueAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                              {proj.documentLinks.length > 0 && (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  {proj.documentLinks.slice(0, 3).map((doc, idx) => (
                                    <a
                                      key={idx}
                                      href={doc.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-800 hover:bg-blue-200"
                                      title={doc.label}
                                    >
                                      <FileText className="h-3 w-3" />
                                      <span className="max-w-[80px] truncate">
                                        {doc.label}
                                      </span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  ))}
                                  {proj.documentLinks.length > 3 && (
                                    <span className="text-xs text-slate-500">
                                      +{proj.documentLinks.length - 3}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* By Owner Bot */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h2 className="font-semibold text-slate-900">By Owner Bot</h2>
        </div>
        <div className="p-4">
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {Object.entries(data.ownerBotCounts)
              .sort(([, a], [, b]) => b - a)
              .map(([bot, count]) => (
                <div
                  key={bot}
                  className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div className="font-medium text-slate-900">{bot}</div>
                  <div className="text-sm text-slate-600">{count} project{count !== 1 ? "s" : ""}</div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
