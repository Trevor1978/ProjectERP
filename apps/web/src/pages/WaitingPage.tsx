import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

type WaitingTodo = {
  todoId: string;
  todoTitle: string;
  todoDueAt: string | null;
  todoPriority: string;
  todoStatus: string;
  todoWaitingOn: string;
  taskId: string;
  taskTitle: string;
  projectId: string;
  projectName: string;
};

export function WaitingPage() {
  const [who, setWho] = useState("Trevor");
  const [searchInput, setSearchInput] = useState("Trevor");

  const { data, isLoading, error } = useQuery({
    queryKey: ["waiting-on", who],
    queryFn: () =>
      api<{ todos: WaitingTodo[] }>(`/api/waiting-on?who=${encodeURIComponent(who)}`),
    enabled: !!who.trim(),
  });

  const handleSearch = () => {
    setWho(searchInput.trim());
  };

  const groupedTodos = (data?.todos ?? []).reduce(
    (acc, todo) => {
      if (!acc[todo.projectId]) {
        acc[todo.projectId] = {
          projectId: todo.projectId,
          projectName: todo.projectName,
          todos: [],
        };
      }
      acc[todo.projectId]!.todos.push(todo);
      return acc;
    },
    {} as Record<string, { projectId: string; projectName: string; todos: WaitingTodo[] }>,
  );

  const projectGroups = Object.values(groupedTodos);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Waiting On</h1>
        <Link to="/" className="text-sm text-slate-600">
          &larr; Home
        </Link>
      </div>

      <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <label className="block text-sm font-medium text-slate-700 mb-2">
          Who are you looking for?
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            className="flex-1 rounded border px-3 py-2"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleSearch();
              }
            }}
            placeholder="e.g. Trevor"
          />
          <button
            type="button"
            className="rounded bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800"
            onClick={handleSearch}
          >
            Search
          </button>
        </div>
      </div>

      {isLoading && <p className="text-slate-500">Loading…</p>}
      {error && <p className="text-red-600">Failed to load</p>}

      {data && projectGroups.length === 0 && (
        <p className="text-slate-600">
          No open to-dos waiting on <strong>{who}</strong>.
        </p>
      )}

      {projectGroups.map((group) => (
        <div key={group.projectId} className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <h2 className="font-semibold text-slate-900">
              <Link
                to={`/p/${group.projectId}`}
                className="hover:text-blue-700 hover:underline"
              >
                {group.projectName}
              </Link>
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {group.todos.map((todo) => (
              <div key={todo.todoId} className="px-4 py-3 hover:bg-slate-50">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <Link
                      to={`/workspace/todos/${todo.todoId}`}
                      className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                    >
                      {todo.todoTitle}
                    </Link>
                    <p className="mt-1 text-sm text-slate-600">
                      Task: <span className="font-medium">{todo.taskTitle}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-medium ${
                          todo.todoPriority === "urgent"
                            ? "bg-red-100 text-red-800"
                            : todo.todoPriority === "high"
                              ? "bg-orange-100 text-orange-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {todo.todoPriority}
                      </span>
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-medium ${
                          todo.todoStatus === "in_progress"
                            ? "bg-blue-100 text-blue-800"
                            : todo.todoStatus === "blocked"
                              ? "bg-yellow-100 text-yellow-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {todo.todoStatus.replace("_", " ")}
                      </span>
                      {todo.todoDueAt && (
                        <span>
                          Due: {new Date(todo.todoDueAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
