import { useMemo, useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { WorkspaceDetailChrome } from "./WorkspaceDetailChrome";
import { AuditHistory } from "../../components/AuditHistory";
import { QuickCreateSelect } from "../../components/QuickCreateSelect";
import { isoToLocal, localToIso } from "../../workspace/workspaceDates";
import { formatTaskEndIso } from "../../lib/workDays";
import {
  formatWorkItemStatus,
  workItemStatusValues,
  type WorkItemStatus,
} from "../../lib/workItemStatus";

type Milestone = { id: string; projectId: string; name: string; version: number };
type Task = {
  id: string;
  projectId: string;
  milestoneId: string;
  title: string;
  description: string | null;
  startAt: string | null;
  endAt: string | null;
  estDays: number | null;
  actualHours: number | null;
  percentComplete: number;
  useDerivedPercent: boolean;
  status: WorkItemStatus;
  orderIndex: number;
  assigneeId: string | null;
  assetId: string | null;
  version: number;
};
type Asset = { id: string; name: string };
type Todo = {
  id: string;
  taskId: string;
  title: string;
  status: "backlog" | "in_progress" | "blocked" | "testing" | "done" | "cancelled";
  dueAt: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  orderIndex: number;
  assigneeId: string | null;
  version: number;
};
type TimeEntry = {
  id: string;
  userId: string;
  taskId: string;
  todoId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number | null;
  note: string | null;
  version: number;
};
type OrgUser = { id: string; name: string };

export function WorkspaceTaskDetailPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const qc = useQueryClient();
  const { data: tasksData } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => api<{ tasks: Task[] }>("/api/tasks"),
  });
  const { data: msData } = useQuery({
    queryKey: ["milestones-all"],
    queryFn: () => api<{ milestones: Milestone[] }>("/api/milestones"),
  });
  const { data: todosData } = useQuery({
    queryKey: ["todos-all"],
    queryFn: () => api<{ todos: Todo[] }>("/api/todos"),
  });
  const { data: timeData } = useQuery({
    queryKey: ["time-all"],
    queryFn: () => api<{ timeEntries: TimeEntry[] }>("/api/time-entries"),
  });
  const { data: orgUsersData } = useQuery({
    queryKey: ["org-users"],
    queryFn: () => api<{ users: OrgUser[] }>("/api/org/users"),
  });
  const { data: assetsData } = useQuery({
    queryKey: ["assets"],
    queryFn: () => api<{ assets: Asset[] }>("/api/assets"),
  });

  const task = tasksData?.tasks.find((t: Task) => t.id === taskId);
  const milestone = msData?.milestones.find((m: Milestone) => m.id === task?.milestoneId);
  const todos = useMemo(() => (todosData?.todos ?? []).filter((td: Todo) => td.taskId === taskId), [todosData?.todos, taskId]);
  const entries = useMemo(() => (timeData?.timeEntries ?? []).filter((e: TimeEntry) => e.taskId === taskId), [timeData?.timeEntries, taskId]);
  const userName = useMemo(() => new Map((orgUsersData?.users ?? []).map((u: OrgUser) => [u.id, u.name] as const)), [orgUsersData?.users]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startAt, setStartAt] = useState("");
  const [estDays, setEstDays] = useState("");
  const computedEnd = useMemo(() => {
    const iso = formatTaskEndIso(localToIso(startAt), estDays.trim() ? Number(estDays) : null);
    return iso ? isoToLocal(iso) : "";
  }, [startAt, estDays]);
  const [orderIndex, setOrderIndex] = useState("0");
  const [assetId, setAssetId] = useState("");
  const [status, setStatus] = useState<WorkItemStatus>("backlog");
  const [percentComplete, setPercentComplete] = useState("0");
  const [useDerivedPercent, setUseDerivedPercent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newTodoTitle, setNewTodoTitle] = useState("");
  const [todoBusy, setTodoBusy] = useState(false);
  const [timeTodoId, setTimeTodoId] = useState("");
  const [timeBusy, setTimeBusy] = useState(false);

  const nextTodoOrder = useMemo(
    () => (todos.length ? Math.max(...todos.map((td: Todo) => td.orderIndex)) + 1 : 0),
    [todos],
  );

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDescription(task.description ?? "");
    setStartAt(isoToLocal(task.startAt));
    setEstDays(task.estDays == null ? "" : String(task.estDays));
    setOrderIndex(String(task.orderIndex));
    setAssetId(task.assetId ?? "");
    setStatus(task.status);
    setPercentComplete(String(task.percentComplete));
    setUseDerivedPercent(task.useDerivedPercent);
  }, [task]);

  const assets = assetsData?.assets ?? [];

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["tasks-all"] });
    await qc.invalidateQueries({ queryKey: ["todos-all"] });
    await qc.invalidateQueries({ queryKey: ["time-all"] });
  }

  if (!taskId) return null;
  if (!tasksData) return <p className="text-slate-500">Loading…</p>;
  if (!task) {
    return (
      <WorkspaceDetailChrome backTo="/workspace/tasks" backLabel="← Tasks" title="Not found">
        <p className="text-slate-600">Task not found.</p>
      </WorkspaceDetailChrome>
    );
  }

  const back = milestone ? `/workspace/milestones/${milestone.id}` : "/workspace/tasks";

  return (
    <WorkspaceDetailChrome backTo={back} backLabel={milestone ? `← ${milestone.name}` : "← Tasks"} title={task.title}>
      <p className="text-sm text-slate-600">
        {milestone ? (
          <>
            Milestone:{" "}
            <Link to={`/workspace/milestones/${milestone.id}`} className="text-blue-700 underline">
              {milestone.name}
            </Link>
          </>
        ) : null}
        <span className="text-slate-400"> · </span>
        <Link to={`/workspace/todos?taskId=${encodeURIComponent(task.id)}`} className="text-blue-700 underline">
          Todos (filtered)
        </Link>
      </p>

      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="mb-6 grid max-w-2xl gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label className="block text-sm font-medium">Title</label>
          <input className="mt-1 w-full rounded border px-2 py-1.5" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium">Description</label>
          <textarea className="mt-1 w-full rounded border px-2 py-1.5" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium">Start</label>
            <input type="datetime-local" className="mt-1 w-full rounded border px-2 py-1.5" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium">End</label>
            <input
              type="datetime-local"
              readOnly
              className="mt-1 w-full rounded border bg-slate-50 px-2 py-1.5 text-slate-600"
              value={computedEnd}
              tabIndex={-1}
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium">Duration (work days)</label>
          <input
            type="number"
            min={0}
            step={1}
            className="mt-1 w-full max-w-xs rounded border px-2 py-1.5"
            value={estDays}
            onChange={(e) => setEstDays(e.target.value)}
          />
          <p className="mt-1 text-xs text-slate-500">End date is computed from start and work days (weekends excluded).</p>
        </div>
        <div>
          <label className="block text-sm font-medium">Order</label>
          <input type="number" className="mt-1 w-full max-w-xs rounded border px-2 py-1.5" value={orderIndex} onChange={(e) => setOrderIndex(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium">Status</label>
            <select
              className="mt-1 w-full rounded border px-2 py-1.5"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkItemStatus)}
            >
              {workItemStatusValues.map((s) => (
                <option key={s} value={s}>
                  {formatWorkItemStatus(s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium">% complete</label>
            <input
              type="number"
              min={0}
              max={100}
              className="mt-1 w-full rounded border px-2 py-1.5"
              value={percentComplete}
              onChange={(e) => setPercentComplete(e.target.value)}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={useDerivedPercent}
            onChange={(e) => setUseDerivedPercent(e.target.checked)}
          />
          Use derived % from todos
        </label>
        <div>
          <label className="block text-sm font-medium">Machine</label>
          <select
            className="mt-1 w-full max-w-md rounded border px-2 py-1.5"
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
          >
            <option value="">(none)</option>
            {assets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Todos on this task inherit this machine unless they specify their own.
          </p>
        </div>
        <button
          type="button"
          disabled={saving || !title.trim()}
          className="w-fit rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
          onClick={() => {
            setErr(null);
            setSaving(true);
            void api("/api/tasks/" + task.id, {
              method: "PATCH",
              body: JSON.stringify({
                title: title.trim(),
                description: description.trim() || null,
                startAt: localToIso(startAt),
                estDays: estDays.trim() ? Number(estDays) : null,
                orderIndex: Number(orderIndex) || 0,
                assetId: assetId || null,
                status,
                percentComplete: Number(percentComplete) || 0,
                useDerivedPercent,
                version: task.version,
              }),
            })
              .then(refresh)
              .catch((e: Error) => setErr(e.message))
              .finally(() => setSaving(false));
          }}
        >
          Save task
        </button>
        <button
          type="button"
          disabled={markingDone || task.status === "done"}
          className="w-fit rounded border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 disabled:opacity-50"
          onClick={() => {
            setErr(null);
            setMarkingDone(true);
            qc.setQueryData<{ tasks: Task[] }>(["tasks-all"], (old) => {
              if (!old) return old;
              return {
                tasks: old.tasks.map((t) =>
                  t.id === task.id
                    ? {
                        ...t,
                        status: "done" as const,
                        percentComplete: 100,
                        useDerivedPercent: false,
                        version: t.version + 1,
                      }
                    : t,
                ),
              };
            });
            void api("/api/tasks/" + task.id, {
              method: "PATCH",
              body: JSON.stringify({ status: "done", version: task.version }),
            })
              .then(refresh)
              .catch((e: Error) => {
                setErr(e.message);
                void qc.invalidateQueries({ queryKey: ["tasks-all"] });
              })
              .finally(() => setMarkingDone(false));
          }}
        >
          {markingDone ? "Marking…" : "Mark done"}
        </button>
      </div>

      <h2 className="mb-2 text-lg font-semibold text-slate-800">Todos</h2>
      {todos.length === 0 ? (
        <p className="mb-2 text-sm text-slate-500">No todos on this task — add one below.</p>
      ) : (
        <ul className="mb-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {todos.map((td: Todo) => (
            <li key={td.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50">
              <span className="text-slate-900">
                {td.title}{" "}
                <span className="text-xs text-slate-500">({td.status})</span>
              </span>
              <Link to={`/workspace/todos/${td.id}`} className="text-sm font-medium text-blue-700 underline">
                Open
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mb-8 max-w-xl rounded-lg border border-dashed border-slate-300 bg-slate-50/80 p-3">
        <p className="mb-2 text-sm font-medium text-slate-700">Add todo</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[12rem] flex-1">
            <label className="block text-xs font-medium text-slate-600">Title</label>
            <input
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
              value={newTodoTitle}
              onChange={(e) => setNewTodoTitle(e.target.value)}
              placeholder="Todo title"
            />
          </div>
          <button
            type="button"
            disabled={todoBusy || !newTodoTitle.trim()}
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            onClick={() => {
              setErr(null);
              setTodoBusy(true);
              void api("/api/todos", {
                method: "POST",
                body: JSON.stringify({
                  taskId: task.id,
                  title: newTodoTitle.trim(),
                  orderIndex: nextTodoOrder,
                }),
              })
                .then(async () => {
                  setNewTodoTitle("");
                  await refresh();
                })
                .catch((e: Error) => setErr(e.message))
                .finally(() => setTodoBusy(false));
            }}
          >
            {todoBusy ? "…" : "Add todo"}
          </button>
        </div>
      </div>

      <h2 className="mb-2 text-lg font-semibold text-slate-800">Time entries</h2>
      {entries.length === 0 ? (
        <p className="mb-2 text-sm text-slate-500">No time entries on this task — add one below.</p>
      ) : (
        <ul className="mb-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {entries.map((te: TimeEntry) => (
            <li key={te.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50">
              <span className="text-sm text-slate-700">
                {te.durationMinutes ?? "—"} min · {userName.get(te.userId) ?? te.userId.slice(0, 8)}
                {te.note ? ` · ${te.note.slice(0, 60)}${te.note.length > 60 ? "…" : ""}` : ""}
              </span>
              <Link to={`/workspace/time-entries/${te.id}`} className="text-sm font-medium text-blue-700 underline">
                Open
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="max-w-xl rounded-lg border border-dashed border-slate-300 bg-slate-50/80 p-3">
        <p className="mb-2 text-sm font-medium text-slate-700">Add time entry</p>
        <p className="mb-2 text-xs text-slate-600">Creates a draft entry on this task (you). Set duration and notes on the entry page.</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[10rem] flex-1">
            <label className="block text-xs font-medium text-slate-600">Link to todo (optional)</label>
            <QuickCreateSelect
              entity="todo"
              value={timeTodoId}
              onChange={setTimeTodoId}
              filter={{ taskId: task.id }}
              defaults={{ taskId: task.id }}
              allowEmpty
              emptyLabel="(none)"
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={timeBusy}
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            onClick={() => {
              setErr(null);
              setTimeBusy(true);
              void api("/api/time-entries", {
                method: "POST",
                body: JSON.stringify({
                  taskId: task.id,
                  todoId: timeTodoId || null,
                }),
              })
                .then(refresh)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setTimeBusy(false));
            }}
          >
            {timeBusy ? "…" : "Add time entry"}
          </button>
        </div>
      </div>

      <div className="mt-8 border-t border-slate-200 pt-6">
        <AuditHistory entityType="task" entityId={task.id} />
      </div>
    </WorkspaceDetailChrome>
  );
}
