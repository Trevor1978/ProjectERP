import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Pencil, X } from "lucide-react";
import { api } from "../lib/api";
import { formatWorkItemStatus, workItemStatusValues, type WorkItemStatus } from "../lib/workItemStatus";
import { useMe } from "../hooks/useMe";
import type { Schedule, User } from "../types";
import { TodoKanban } from "./TodoKanban";
import { GanttView } from "./GanttView";
import { workspaceSlugToTab, workspaceTabToSlug } from "../lib/workspaceNav";
import { isoToLocal, localToIso } from "../workspace/workspaceDates";
import { DeleteConfirmModal } from "./DeleteConfirmModal";
import {
  isProcurementLineFulfilled,
  procurementLineRowClass,
} from "../workspace/procurementLineStatus";
import {
  columnFilterMatches,
  dateRangeMatches,
  filterCell,
  formatDateRangeFilterLabel,
  isDateColumnHeader,
  isDateRangeFilterActive,
  TABS_WITH_COMPLETED,
  type DateRangeFilter,
} from "../lib/workspaceTableUtils";
import { WorkspaceCsvToolbar } from "./WorkspaceCsvToolbar";
import { ColumnDateRangeFilter } from "./ColumnDateRangeFilter";
import { ColumnFilterInput } from "./ColumnFilterInput";
import { buildCsvImportHandler } from "../lib/workspaceCsvImport";
import { EntitySelect, EnumSelect, QuickCreateSelect } from "./QuickCreateSelect";
import { formatTaskEndIso } from "../lib/workDays";
import {
  isColumnHiddenOnTablet,
  primaryColumnIndex,
} from "../lib/responsiveTableLayout";
import {
  StackedList,
  StackedListRow,
  StackedListHeading,
  StackedMetaGrid,
  StackedMetaItem,
} from "./StackedDataList";

type Client = { id: string; name: string; code: string | null; version: number };
type Supplier = {
  id: string;
  name: string;
  code: string | null;
  notes: string | null;
  version: number;
};
type Project = {
  id: string;
  name: string;
  code: string | null;
  clientId: string;
  status: "draft" | "active" | "on_hold" | "closed";
  kind: "project" | "proposal";
  ownerBot: string | null;
  supportBots: string | null;
  startAt: string | null;
  endAt: string | null;
  version: number;
};
type Milestone = {
  id: string;
  projectId: string;
  name: string;
  startAt: string | null;
  endAt: string | null;
  orderIndex: number;
  version: number;
};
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
  version: number;
};
type Todo = {
  id: string;
  taskId: string;
  title: string;
  description: string | null;
  status: "backlog" | "in_progress" | "blocked" | "testing" | "done" | "cancelled";
  dueAt: string | null;
  priority: "low" | "normal" | "high" | "urgent";
  waitingOn: string | null;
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
type Procurement = {
  id: string;
  supplierId: string | null;
  title: string;
  status:
    | "draft"
    | "rfq_sent"
    | "quoted"
    | "ordered"
    | "partially_received"
    | "closed"
    | "cancelled";
  fullyReceivedOverride: boolean;
  needBy: string | null;
  sapPoNumber: string | null;
  version: number;
};
type ProcurementLine = {
  id: string;
  procurementId: string;
  projectId: string;
  partNumber: string | null;
  description: string;
  quantity: string;
  orderedQty: string | null;
  unit: string | null;
  estUnitPrice: number | null;
  orderIndex: number;
  receivedQty: number;
  version: number;
};
type OrgUser = { id: string; name: string };

type Tab =
  | "customers"
  | "suppliers"
  | "projects"
  | "milestones"
  | "tasks"
  | "todos"
  | "timeEntries"
  | "procurement"
  | "procurementLines";

const LABEL: Record<Tab, string> = {
  customers: "Customers",
  suppliers: "Suppliers",
  projects: "Projects",
  milestones: "Milestones",
  tasks: "Tasks",
  todos: "Todos",
  timeEntries: "Time entries",
  procurement: "Purchasing",
  procurementLines: "Purchasing lines",
};

const STATUS_OPTS = ["draft", "active", "on_hold", "closed"] as const;
const TODO_STATUS = ["backlog", "in_progress", "blocked", "testing", "done", "cancelled"] as const;
const TODO_PRIORITY = ["low", "normal", "high", "urgent"] as const;
const PROC_STATUS = [
  "draft",
  "rfq_sent",
  "quoted",
  "ordered",
  "partially_received",
  "closed",
  "cancelled",
] as const;

type TableRow = {
  key: string;
  cells: React.ReactNode[];
  action: React.ReactNode;
  search: string;
  sort: (string | number | null)[];
  /** Pipe-separated tokens per column for value-based filters (ids + labels). */
  filterValues?: string[];
  isCompleted?: boolean;
  rowClassName?: string;
  /** Stacked card title when the primary column cell is not suitable (e.g. placeholders). */
  headingTitle?: React.ReactNode;
};

type EditTarget = { tab: Tab; id: string } | null;
type DeleteTarget = { tab: Tab; id: string; label: string };

function deletePreviewPath(tab: Tab, id: string): string {
  switch (tab) {
    case "customers":
      return `/api/clients/${id}/delete-preview`;
    case "suppliers":
      return `/api/suppliers/${id}/delete-preview`;
    case "projects":
      return `/api/projects/${id}/delete-preview`;
    case "milestones":
      return `/api/milestones/${id}/delete-preview`;
    case "tasks":
      return `/api/tasks/${id}/delete-preview`;
    case "todos":
      return `/api/todos/${id}/delete-preview`;
    case "timeEntries":
      return `/api/time-entries/${id}/delete-preview`;
    case "procurement":
      return `/api/procurement/${id}/delete-preview`;
    case "procurementLines":
      return `/api/procurement-lines/${id}/delete-preview`;
    default:
      return "";
  }
}

function deleteExecutePath(tab: Tab, id: string): string {
  switch (tab) {
    case "customers":
      return `/api/clients/${id}`;
    case "suppliers":
      return `/api/suppliers/${id}`;
    case "projects":
      return `/api/projects/${id}`;
    case "milestones":
      return `/api/milestones/${id}`;
    case "tasks":
      return `/api/tasks/${id}`;
    case "todos":
      return `/api/todos/${id}`;
    case "timeEntries":
      return `/api/time-entries/${id}`;
    case "procurement":
      return `/api/procurement/${id}`;
    case "procurementLines":
      return `/api/procurement-lines/${id}`;
    default:
      return "";
  }
}

const newRowInputClass = "w-full min-w-[6rem] rounded border border-dashed border-slate-300 bg-white px-2 py-1.5 text-sm placeholder:text-slate-500";

/** Narrow workspace table rows when `?projectId=` / `?taskId=` / `?milestoneId=` / `?supplierId=` are present. */
function filterWorkspaceRowsByUrlParams(
  tab: Tab,
  rows: TableRow[],
  filters: {
    projectId: string;
    taskId: string;
    milestoneId: string;
    supplierId: string;
  },
  entities: {
    milestones: Milestone[];
    tasks: Task[];
    todos: Todo[];
    timeEntries: TimeEntry[];
    procLines: ProcurementLine[];
    procurement: Procurement[];
  },
): TableRow[] {
  const pid = filters.projectId.trim();
  const tid = filters.taskId.trim();
  const mid = filters.milestoneId.trim();
  const sid = filters.supplierId.trim();
  if (!pid && !tid && !mid && !sid) return rows;

  if (tab === "milestones" && pid) {
    const ok = new Set(entities.milestones.filter((m) => m.projectId === pid).map((m) => m.id));
    return rows.filter((r) => ok.has(r.key));
  }
  if (tab === "tasks" && (pid || mid)) {
    const ok = new Set(
      entities.tasks
        .filter((t) => (!pid || t.projectId === pid) && (!mid || t.milestoneId === mid))
        .map((t) => t.id),
    );
    return rows.filter((r) => ok.has(r.key));
  }
  if (tab === "todos") {
    if (tid) {
      const ok = new Set(entities.todos.filter((td) => td.taskId === tid).map((td) => td.id));
      return rows.filter((r) => ok.has(r.key));
    }
    if (pid) {
      const taskIds = new Set(entities.tasks.filter((t) => t.projectId === pid).map((t) => t.id));
      const ok = new Set(entities.todos.filter((td) => taskIds.has(td.taskId)).map((td) => td.id));
      return rows.filter((r) => ok.has(r.key));
    }
  }
  if (tab === "timeEntries") {
    if (tid) {
      const ok = new Set(entities.timeEntries.filter((te) => te.taskId === tid).map((te) => te.id));
      return rows.filter((r) => ok.has(r.key));
    }
    if (pid) {
      const taskIds = new Set(entities.tasks.filter((t) => t.projectId === pid).map((t) => t.id));
      const ok = new Set(entities.timeEntries.filter((te) => taskIds.has(te.taskId)).map((te) => te.id));
      return rows.filter((r) => ok.has(r.key));
    }
  }
  if (tab === "procurement" && (pid || sid)) {
    return rows.filter((r) => {
      const p = entities.procurement.find((x) => x.id === r.key);
      if (!p) return false;
      if (sid && (p.supplierId ?? "") !== sid) return false;
      if (pid) {
        const hasProjectLine = entities.procLines.some(
          (l) => l.procurementId === p.id && l.projectId === pid,
        );
        if (!hasProjectLine) return false;
      }
      return true;
    });
  }
  if (tab === "procurementLines") {
    let okLines = entities.procLines;
    if (pid) {
      okLines = okLines.filter((l) => l.projectId === pid);
    }
    if (sid) {
      const procById = new Map(entities.procurement.map((p) => [p.id, p] as const));
      okLines = okLines.filter(
        (l) => (procById.get(l.procurementId)?.supplierId ?? "") === sid,
      );
    }
    if (pid || sid) {
      const ok = new Set(okLines.map((l) => l.id));
      return rows.filter((r) => ok.has(r.key));
    }
  }
  return rows;
}

function attachTableRowMeta(
  tab: Tab,
  rows: TableRow[],
  entities: {
    projects: Project[];
    tasks: Task[];
    todos: Todo[];
    procurement: Procurement[];
  },
): TableRow[] {
  return rows.map((r) => {
    let isCompleted = false;
    switch (tab) {
      case "projects":
        isCompleted = entities.projects.find((p) => p.id === r.key)?.status === "closed";
        break;
      case "tasks": {
        const tk = entities.tasks.find((t) => t.id === r.key);
        isCompleted =
          tk?.status === "done" ||
          tk?.status === "cancelled" ||
          (tk?.percentComplete ?? 0) >= 100;
        break;
      }
      case "todos":
        isCompleted = (() => {
          const st = entities.todos.find((t) => t.id === r.key)?.status;
          return st === "done" || st === "cancelled";
        })();
        break;
      case "procurement": {
        const st = entities.procurement.find((p) => p.id === r.key)?.status;
        isCompleted = st === "closed" || st === "cancelled";
        break;
      }
      default:
        break;
    }
    return {
      ...r,
      isCompleted,
      filterValues: r.filterValues ?? r.sort.map((s) => filterCell(s)),
    };
  });
}

export function CrudWorkspace({
  fixedTab,
  fixedProjectId,
  embedded = false,
}: {
  fixedTab?: Tab;
  fixedProjectId?: string;
  embedded?: boolean;
} = {}) {
  const qc = useQueryClient();
  const { data: meRes } = useMe();
  const me = meRes?.user ?? null;
  const [tab, setTab] = useState<Tab>(fixedTab ?? "projects");
  const [editTarget, setEditTarget] = useState<EditTarget>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const procurementMergeOrderRef = useRef<string[]>([]);
  const [procurementMergeSelected, setProcurementMergeSelected] = useState<Set<string>>(
    () => new Set(),
  );
  const [procurementMergeBusy, setProcurementMergeBusy] = useState(false);

  const navigate = useNavigate();
  const { table } = useParams<{ table: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [todoView, setTodoView] = useState<"table" | "kanban">("table");
  const [taskView, setTaskView] = useState<"table" | "gantt">("table");
  const [showCompleted, setShowCompleted] = useState(false);
  const kanbanUrlSyncSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (fixedTab) {
      setTab(fixedTab);
      return;
    }
    if (!table) {
      navigate("/workspace/projects", { replace: true });
      return;
    }
    const t = workspaceSlugToTab(table);
    if (!t) {
      navigate("/workspace/projects", { replace: true });
      return;
    }
    setTab(t);
  }, [table, navigate, fixedTab]);

  useEffect(() => {
    if (tab !== "todos") {
      setTodoView("table");
    }
    if (tab !== "tasks") {
      setTaskView("table");
    }
  }, [tab]);

  useEffect(() => {
    const v = searchParams.get("view");
    if (tab === "todos" && (v === "kanban" || v === "table")) {
      setTodoView(v === "kanban" ? "kanban" : "table");
    }
    if (tab === "tasks" && (v === "gantt" || v === "table")) {
      setTaskView(v === "gantt" ? "gantt" : "table");
    }
  }, [tab, searchParams]);

  const onProcurementFilteredRowsChange = useCallback((r: TableRow[]) => {
    procurementMergeOrderRef.current = r.map((x) => x.key);
  }, []);

  useEffect(() => {
    if (tab !== "procurement") {
      setProcurementMergeSelected(new Set());
    }
  }, [tab]);

  const { data: clientsData } = useQuery({
    queryKey: ["clients"],
    queryFn: () => api<{ clients: Client[] }>("/api/clients"),
  });
  const { data: suppliersData } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api<{ suppliers: Supplier[] }>("/api/suppliers"),
  });
  const { data: projectsData } = useQuery({
    queryKey: ["projects"],
    queryFn: () => api<{ projects: Project[] }>("/api/projects"),
  });
  const { data: milestonesData } = useQuery({
    queryKey: ["milestones-all"],
    queryFn: () => api<{ milestones: Milestone[] }>("/api/milestones"),
  });
  const { data: tasksData } = useQuery({
    queryKey: ["tasks-all"],
    queryFn: () => api<{ tasks: Task[] }>("/api/tasks"),
  });
  const { data: todosData } = useQuery({
    queryKey: ["todos-all"],
    queryFn: () => api<{ todos: Todo[] }>("/api/todos"),
  });
  const { data: timeData } = useQuery({
    queryKey: ["time-all"],
    queryFn: () => api<{ timeEntries: TimeEntry[] }>("/api/time-entries"),
  });
  const { data: procData } = useQuery({
    queryKey: ["proc-all"],
    queryFn: () =>
      api<{ procurement: Procurement[]; lines: ProcurementLine[] }>("/api/procurement"),
  });
  const { data: orgUsersData } = useQuery({
    queryKey: ["org-users"],
    queryFn: () => api<{ users: OrgUser[] }>("/api/org/users"),
    retry: false,
  });

  const clients = clientsData?.clients ?? [];
  const suppliers = suppliersData?.suppliers ?? [];
  const projects = projectsData?.projects ?? [];
  const milestones = milestonesData?.milestones ?? [];
  const tasks = tasksData?.tasks ?? [];
  const todos = todosData?.todos ?? [];
  const timeEntries = timeData?.timeEntries ?? [];
  const procurement = procData?.procurement ?? [];
  const procLines = procData?.lines ?? [];
  const orgUsers = orgUsersData?.users ?? [];

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name] as const)), [projects]);
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p] as const)), [projects]);
  const clientName = useMemo(() => new Map(clients.map((c) => [c.id, c.name] as const)), [clients]);
  const clientForProject = useCallback(
    (projectId: string | null | undefined) => {
      if (!projectId) return { id: "", name: "" };
      const project = projectById.get(projectId);
      if (!project) return { id: "", name: "" };
      return {
        id: project.clientId,
        name: clientName.get(project.clientId) ?? "",
      };
    },
    [projectById, clientName],
  );
  const supplierName = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name] as const)), [suppliers]);
  const milestoneName = useMemo(() => new Map(milestones.map((m) => [m.id, m.name] as const)), [milestones]);
  const taskName = useMemo(() => new Map(tasks.map((t) => [t.id, t.title] as const)), [tasks]);
  const procName = useMemo(() => new Map(procurement.map((p) => [p.id, p.title] as const)), [procurement]);
  const procById = useMemo(() => new Map(procurement.map((p) => [p.id, p] as const)), [procurement]);
  const userName = useMemo(() => new Map(orgUsers.map((u) => [u.id, u.name] as const)), [orgUsers]);

  async function refreshClients() {
    await qc.invalidateQueries({ queryKey: ["clients"] });
  }
  async function refreshSuppliers() {
    await qc.invalidateQueries({ queryKey: ["suppliers"] });
  }
  async function refreshProjects() {
    await qc.invalidateQueries({ queryKey: ["projects"] });
  }
  async function refreshSchedule() {
    await qc.invalidateQueries({ queryKey: ["milestones-all"] });
    await qc.invalidateQueries({ queryKey: ["tasks-all"] });
    await qc.invalidateQueries({ queryKey: ["todos-all"] });
  }
  async function refreshTime() {
    await qc.invalidateQueries({ queryKey: ["time-all"] });
  }
  async function refreshProcurement() {
    await qc.invalidateQueries({ queryKey: ["proc-all"] });
  }

  function canShowDeleteForRow(t: Tab, timeEntryUserId?: string): boolean {
    if (!me) {
      return false;
    }
    if (t === "customers" || t === "suppliers") {
      return me.globalRole === "org_admin";
    }
    if (t === "timeEntries") {
      return me.globalRole === "org_admin" || timeEntryUserId === me.id;
    }
    return true;
  }

  const rowActions = (
    t: Tab,
    id: string,
    label: string,
    timeEntryUserId?: string,
    opts?: { openHref?: string },
  ) => (
    <div className="flex max-w-[10rem] flex-wrap items-center justify-end gap-1 sm:max-w-none">
      {opts?.openHref ? (
        <Link
          to={opts.openHref}
          onClick={(e) => {
            e.stopPropagation();
          }}
          title="Open"
          aria-label="Open"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-800 bg-slate-900 text-white hover:bg-slate-800 touch-manipulation md:h-8 md:w-8 lg:h-10 lg:w-10"
        >
          <ExternalLink size={16} />
        </Link>
      ) : (
        <button
          type="button"
          title="Open"
          aria-label="Open"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-slate-800 bg-slate-900 text-white hover:bg-slate-800 touch-manipulation md:h-8 md:w-8 lg:h-10 lg:w-10"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setEditTarget({ tab: t, id });
          }}
        >
          <ExternalLink size={16} />
        </button>
      )}
      <button
        type="button"
        title="Edit"
        aria-label="Edit"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 touch-manipulation md:h-8 md:w-8 lg:h-10 lg:w-10"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setEditTarget({ tab: t, id });
        }}
      >
        <Pencil size={16} />
      </button>
      {canShowDeleteForRow(t, timeEntryUserId) && (
        <button
          type="button"
          title="Delete"
          aria-label="Delete"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 touch-manipulation md:h-8 md:w-8 lg:h-10 lg:w-10"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDeleteTarget({ tab: t, id, label });
          }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );

  const assigneeOptions = useMemo(
    () => [{ value: "", label: "(unassigned)" }, ...orgUsers.map((u) => ({ value: u.id, label: u.name }))],
    [orgUsers],
  );
  const [kanbanProjectId, setKanbanProjectId] = useState(
    fixedProjectId ?? "all",
  );
  const [kanbanTaskId, setKanbanTaskId] = useState("all");
  const [kanbanAssigneeId, setKanbanAssigneeId] = useState("all");
  const [kanbanStatus, setKanbanStatus] = useState("all");
  const [kanbanSearch, setKanbanSearch] = useState("");

  const kanbanTasks = useMemo(
    () =>
      tasks.filter((t) =>
        kanbanProjectId === "all" ? true : t.projectId === kanbanProjectId,
      ),
    [tasks, kanbanProjectId],
  );

  useEffect(() => {
    if (kanbanTaskId !== "all" && !kanbanTasks.some((t) => t.id === kanbanTaskId)) {
      setKanbanTaskId("all");
    }
  }, [kanbanTaskId, kanbanTasks]);

  const kanbanTodos = useMemo(() => {
    const needle = kanbanSearch.trim().toLowerCase();
    const taskLookup = new Map(tasks.map((t) => [t.id, t] as const));
    return todos.filter((td) => {
      const task = taskLookup.get(td.taskId);
      if (!task) return false;
      if (kanbanProjectId !== "all" && task.projectId !== kanbanProjectId) return false;
      if (kanbanTaskId !== "all" && td.taskId !== kanbanTaskId) return false;
      if (kanbanAssigneeId !== "all" && (td.assigneeId ?? "") !== kanbanAssigneeId) return false;
      if (kanbanStatus !== "all" && td.status !== kanbanStatus) return false;
      if (!showCompleted && (td.status === "done" || td.status === "cancelled")) return false;
      if (!needle) return true;
      const projectLabel = projectName.get(task.projectId) ?? "";
      const assigneeLabel = userName.get(td.assigneeId ?? "") ?? "";
      return `${td.title} ${task.title} ${projectLabel} ${assigneeLabel} ${td.status}`
        .toLowerCase()
        .includes(needle);
    });
  }, [
    todos,
    tasks,
    kanbanProjectId,
    kanbanTaskId,
    kanbanAssigneeId,
    kanbanStatus,
    kanbanSearch,
    showCompleted,
    projectName,
    userName,
  ]);

  const wsProjectId =
    fixedProjectId ?? searchParams.get("projectId")?.trim() ?? "";
  const wsTaskId = searchParams.get("taskId")?.trim() ?? "";
  const wsMilestoneId = searchParams.get("milestoneId")?.trim() ?? "";
  const wsSupplierId = searchParams.get("supplierId")?.trim() ?? "";
  const showFulfilledProcLines = searchParams.get("fulfilled") === "1";

  const [ganttProjectId, setGanttProjectId] = useState(
    () => fixedProjectId ?? "",
  );

  useEffect(() => {
    if (tab !== "todos" || todoView !== "kanban") return;
    if (fixedProjectId) {
      setKanbanProjectId(fixedProjectId);
      return;
    }
    const sig = `${wsProjectId}\0${wsTaskId}`;
    if (kanbanUrlSyncSigRef.current === sig) return;
    kanbanUrlSyncSigRef.current = sig;
    setKanbanProjectId(wsProjectId || "all");
    setKanbanTaskId(wsTaskId || "all");
  }, [tab, todoView, wsProjectId, wsTaskId, fixedProjectId]);

  useEffect(() => {
    if (tab !== "tasks" || taskView !== "gantt") return;
    if (fixedProjectId) {
      setGanttProjectId(fixedProjectId);
      return;
    }
    if (wsProjectId) {
      setGanttProjectId(wsProjectId);
      return;
    }
    if (!ganttProjectId && projects[0]) {
      setGanttProjectId(projects[0].id);
    }
  }, [tab, taskView, fixedProjectId, wsProjectId, projects, ganttProjectId]);

  const { data: ganttSchedule, isLoading: ganttLoading } = useQuery({
    queryKey: ["schedule", ganttProjectId],
    queryFn: () => api<Schedule>(`/api/projects/${ganttProjectId}/schedule`),
    enabled: Boolean(tab === "tasks" && taskView === "gantt" && ganttProjectId),
  });

  async function refreshGanttSchedule() {
    await refreshSchedule();
    if (ganttProjectId) {
      await qc.invalidateQueries({ queryKey: ["schedule", ganttProjectId] });
    }
  }

  const rowsByTab: Record<Tab, { dataHeaders: string[]; rows: TableRow[] }> = {
    customers: {
      dataHeaders: ["Name", "Code"],
      rows: clients.map((c) => ({
        key: c.id,
        action: rowActions("customers", c.id, c.name, undefined, { openHref: `/workspace/customers/${c.id}` }),
        cells: [
          <InlineText
            key="n"
            value={c.name}
            onSave={(v) =>
              api("/api/clients/" + c.id, {
                method: "PATCH",
                body: JSON.stringify({ name: v, version: c.version }),
              }).then(refreshClients)
            }
          />,
          <InlineText
            key="code"
            value={c.code ?? ""}
            onSave={(v) =>
              api("/api/clients/" + c.id, {
                method: "PATCH",
                body: JSON.stringify({ code: v || null, version: c.version }),
              }).then(refreshClients)
            }
          />,
        ],
        search: `${c.name} ${c.code ?? ""}`,
        sort: [c.name, c.code ?? ""],
      })),
    },
    suppliers: {
      dataHeaders: ["Name", "Code", "Notes"],
      rows: suppliers.map((s) => ({
        key: s.id,
        action: rowActions("suppliers", s.id, s.name, undefined, { openHref: `/workspace/suppliers/${s.id}` }),
        cells: [
          <InlineText
            key="n"
            value={s.name}
            onSave={(v) =>
              api("/api/suppliers/" + s.id, {
                method: "PATCH",
                body: JSON.stringify({ name: v, version: s.version }),
              }).then(refreshSuppliers)
            }
          />,
          <InlineText
            key="code"
            value={s.code ?? ""}
            onSave={(v) =>
              api("/api/suppliers/" + s.id, {
                method: "PATCH",
                body: JSON.stringify({
                  name: s.name,
                  code: v || null,
                  version: s.version,
                }),
              }).then(refreshSuppliers)
            }
          />,
          <InlineText
            key="notes"
            value={s.notes ?? ""}
            onSave={(v) =>
              api("/api/suppliers/" + s.id, {
                method: "PATCH",
                body: JSON.stringify({
                  name: s.name,
                  notes: v.trim() || null,
                  version: s.version,
                }),
              }).then(refreshSuppliers)
            }
          />,
        ],
        search: `${s.name} ${s.code ?? ""} ${s.notes ?? ""}`,
        sort: [s.name, s.code ?? "", s.notes ?? ""],
      })),
    },
    projects: {
      dataHeaders: ["Name", "Customer", "Type", "Owner Bot", "Status", "Start", "End"],
      rows: projects.map((p) => ({
        key: p.id,
        action: rowActions("projects", p.id, p.name, undefined, { openHref: `/workspace/projects/${p.id}` }),
        cells: [
          <InlineText
            key="n"
            value={p.name}
            onSave={(v) =>
              api("/api/projects/" + p.id, {
                method: "PATCH",
                body: JSON.stringify({ name: v, version: p.version }),
              }).then(refreshProjects)
            }
          />,
          <EntitySelect
            key="cl"
            entity="client"
            value={p.clientId}
            onSave={(v) =>
              api("/api/projects/" + p.id, {
                method: "PATCH",
                body: JSON.stringify({ clientId: v, version: p.version }),
              }).then(refreshProjects)
            }
          />,
          <span key="kind" className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${
            p.kind === "proposal" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"
          }`}>
            {p.kind === "proposal" ? "Proposal" : "Project"}
          </span>,
          <span key="bot" className="text-sm text-slate-600">{p.ownerBot || "—"}</span>,
          <EnumSelect
            key="st"
            value={p.status}
            options={STATUS_OPTS.map((s) => ({ value: s, label: s }))}
            onSave={(v) =>
              api("/api/projects/" + p.id, {
                method: "PATCH",
                body: JSON.stringify({ status: v, version: p.version }),
              }).then(refreshProjects)
            }
          />,
          <InlineDateTime
            key="s"
            value={p.startAt}
            onSave={(v) =>
              api("/api/projects/" + p.id, {
                method: "PATCH",
                body: JSON.stringify({ startAt: v, version: p.version }),
              }).then(refreshProjects)
            }
          />,
          <InlineDateTime
            key="e"
            value={p.endAt}
            onSave={(v) =>
              api("/api/projects/" + p.id, {
                method: "PATCH",
                body: JSON.stringify({ endAt: v, version: p.version }),
              }).then(refreshProjects)
            }
          />,
        ],
        search: `${p.name} ${p.code ?? ""} ${clientName.get(p.clientId) ?? ""} ${p.kind} ${p.ownerBot ?? ""} ${p.status}`,
        sort: [p.name, clientName.get(p.clientId) ?? "", p.kind, p.ownerBot ?? "", p.status, p.startAt ?? "", p.endAt ?? ""],
        filterValues: [
          filterCell(p.name, p.id),
          filterCell(clientName.get(p.clientId), p.clientId),
          filterCell(p.kind),
          filterCell(p.ownerBot),
          filterCell(p.status),
          filterCell(p.startAt),
          filterCell(p.endAt),
        ],
      })),
    },
    milestones: {
      dataHeaders: ["Customer", "Project", "Name", "Start", "End", "Order"],
      rows: milestones.map((m) => {
        const client = clientForProject(m.projectId);
        return {
        key: m.id,
        action: rowActions("milestones", m.id, m.name, undefined, { openHref: `/workspace/milestones/${m.id}` }),
        cells: [
          <span key="cl">{client.name || "—"}</span>,
          <span key="p">{projectName.get(m.projectId) ?? m.projectId}</span>,
          <InlineText
            key="n"
            value={m.name}
            onSave={(v) =>
              api("/api/milestones/" + m.id, {
                method: "PATCH",
                body: JSON.stringify({ name: v, version: m.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineDateTime
            key="s"
            value={m.startAt}
            onSave={(v) =>
              api("/api/milestones/" + m.id, {
                method: "PATCH",
                body: JSON.stringify({ startAt: v, version: m.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineDateTime
            key="e"
            value={m.endAt}
            onSave={(v) =>
              api("/api/milestones/" + m.id, {
                method: "PATCH",
                body: JSON.stringify({ endAt: v, version: m.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineNumber
            key="o"
            value={m.orderIndex}
            onSave={(v) =>
              api("/api/milestones/" + m.id, {
                method: "PATCH",
                body: JSON.stringify({ orderIndex: v, version: m.version }),
              }).then(refreshSchedule)
            }
          />,
        ],
        search: `${client.name} ${projectName.get(m.projectId) ?? ""} ${m.name}`,
        sort: [
          client.name,
          projectName.get(m.projectId) ?? "",
          m.name,
          m.startAt ?? "",
          m.endAt ?? "",
          m.orderIndex,
        ],
        filterValues: [
          filterCell(client.name, client.id),
          filterCell(projectName.get(m.projectId), m.projectId),
          filterCell(m.name),
          filterCell(m.startAt),
          filterCell(m.endAt),
          filterCell(m.orderIndex),
        ],
      };
      }),
    },
    tasks: {
      dataHeaders: ["Customer", "Project", "Milestone", "Title", "Start", "Est days", "End", "Status", "%"],
      rows: tasks.map((t) => {
        const client = clientForProject(t.projectId);
        return {
        key: t.id,
        action: rowActions("tasks", t.id, t.title, undefined, { openHref: `/workspace/tasks/${t.id}` }),
        cells: [
          <span key="cl">{client.name || "—"}</span>,
          <span key="p">{projectName.get(t.projectId) ?? t.projectId}</span>,
          <EntitySelect
            key="m"
            entity="milestone"
            value={t.milestoneId}
            filter={{ projectId: t.projectId }}
            onSave={(v) =>
              api("/api/tasks/" + t.id, {
                method: "PATCH",
                body: JSON.stringify({ milestoneId: v, version: t.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineText
            key="ti"
            value={t.title}
            onSave={(v) =>
              api("/api/tasks/" + t.id, {
                method: "PATCH",
                body: JSON.stringify({ title: v, version: t.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineDateTime
            key="s"
            value={t.startAt}
            onSave={(v) =>
              api("/api/tasks/" + t.id, {
                method: "PATCH",
                body: JSON.stringify({ startAt: v, version: t.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineNumberNullable
            key="ed"
            value={t.estDays}
            int
            onSave={(v) =>
              api("/api/tasks/" + t.id, {
                method: "PATCH",
                body: JSON.stringify({ estDays: v, version: t.version }),
              }).then(refreshSchedule)
            }
          />,
          <span key="en" className="text-slate-600">
            {(() => {
              const endIso = formatTaskEndIso(t.startAt, t.estDays);
              return endIso ? isoToLocal(endIso) : "—";
            })()}
          </span>,
          <span
            key="st"
            className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700"
            title={formatWorkItemStatus(t.status)}
          >
            {formatWorkItemStatus(t.status)}
          </span>,
          <InlineNumber
            key="pc"
            value={t.percentComplete}
            min={0}
            max={100}
            onSave={(v) =>
              api("/api/tasks/" + t.id, {
                method: "PATCH",
                body: JSON.stringify({ percentComplete: v, version: t.version }),
              }).then(refreshSchedule)
            }
          />,
        ],
        search: `${client.name} ${projectName.get(t.projectId) ?? ""} ${milestoneName.get(t.milestoneId) ?? ""} ${t.title} ${t.startAt ?? ""} ${t.estDays ?? ""}`,
        sort: [
          client.name,
          projectName.get(t.projectId) ?? "",
          milestoneName.get(t.milestoneId) ?? "",
          t.title,
          t.startAt ?? "",
          t.estDays ?? 0,
          formatTaskEndIso(t.startAt, t.estDays) ?? "",
          formatWorkItemStatus(t.status),
          t.percentComplete,
        ],
        filterValues: [
          filterCell(client.name, client.id),
          filterCell(projectName.get(t.projectId), t.projectId),
          filterCell(milestoneName.get(t.milestoneId), t.milestoneId),
          filterCell(t.title),
          filterCell(t.startAt),
          filterCell(t.estDays),
          filterCell(formatTaskEndIso(t.startAt, t.estDays)),
          filterCell(formatWorkItemStatus(t.status), t.status),
          filterCell(t.percentComplete),
        ],
      };
      }),
    },
    todos: {
      dataHeaders: ["Customer", "Project", "Task", "Title", "Description", "Status", "Due", "Priority", "Order", "Assignee"],
      rows: todos.map((td) => {
        const task = tasks.find((t) => t.id === td.taskId);
        const projectId = task?.projectId ?? "";
        const projectLabel = projectName.get(projectId) ?? "";
        const client = clientForProject(projectId);
        return {
        key: td.id,
        action: rowActions("todos", td.id, td.title, undefined, { openHref: `/workspace/todos/${td.id}` }),
        cells: [
          <span key="cl">{client.name || "—"}</span>,
          <span key="pj">{projectLabel || "—"}</span>,
          <span key="tk">{taskName.get(td.taskId) ?? td.taskId}</span>,
          <InlineText
            key="ti"
            value={td.title}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ title: v, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineText
            key="desc"
            value={td.description ?? ""}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ description: v.trim() || null, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <EnumSelect
            key="st"
            value={td.status}
            options={TODO_STATUS.map((s) => ({ value: s, label: s }))}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ status: v, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineDateTime
            key="due"
            value={td.dueAt}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ dueAt: v, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <EnumSelect
            key="pr"
            value={td.priority}
            options={TODO_PRIORITY.map((s) => ({ value: s, label: s }))}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ priority: v, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineNumber
            key="ord"
            value={td.orderIndex}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ orderIndex: v, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
          <InlineSelect
            key="as"
            value={td.assigneeId ?? ""}
            options={assigneeOptions}
            onSave={(v) =>
              api("/api/todos/" + td.id, {
                method: "PATCH",
                body: JSON.stringify({ assigneeId: v || null, version: td.version }),
              }).then(refreshSchedule)
            }
          />,
        ],
        search: `${client.name} ${projectLabel} ${taskName.get(td.taskId) ?? ""} ${td.title} ${td.description ?? ""} ${td.status} ${td.priority}`,
        sort: [
          client.name,
          projectLabel,
          taskName.get(td.taskId) ?? "",
          td.title,
          td.description ?? "",
          td.status,
          td.dueAt ?? "",
          td.priority,
          td.orderIndex,
          userName.get(td.assigneeId ?? "") ?? "",
        ],
        filterValues: [
          filterCell(client.name, client.id),
          filterCell(projectLabel, projectId),
          filterCell(taskName.get(td.taskId), td.taskId),
          filterCell(td.title),
          filterCell(td.description),
          filterCell(td.status),
          filterCell(td.dueAt),
          filterCell(td.priority),
          filterCell(td.orderIndex),
          filterCell(userName.get(td.assigneeId ?? ""), td.assigneeId),
        ],
      };
      }),
    },
    timeEntries: {
      dataHeaders: ["Customer", "Task", "Todo", "Minutes", "Start", "End", "User", "Note"],
      rows: timeEntries.map((te) => {
        const task = tasks.find((t) => t.id === te.taskId);
        const client = clientForProject(task?.projectId);
        const todoTitle = te.todoId
          ? todos.find((x) => x.id === te.todoId)?.title ?? te.todoId
          : "";
        const minutesValue = (() => {
          if (te.durationMinutes !== null) return te.durationMinutes;
          if (te.startedAt && te.endedAt) {
            const start = new Date(te.startedAt).getTime();
            const end = new Date(te.endedAt).getTime();
            if (!isNaN(start) && !isNaN(end) && end > start) {
              return Math.round((end - start) / 60000);
            }
          }
          return null;
        })();
        return {
        key: te.id,
        action: rowActions("timeEntries", te.id, te.note?.trim() || "Time entry", te.userId, {
          openHref: `/workspace/time-entries/${te.id}`,
        }),
        cells: [
          <span key="cl">{client.name || "—"}</span>,
          <span key="tk">{taskName.get(te.taskId) ?? te.taskId}</span>,
          <span key="td">{todoTitle || "—"}</span>,
          <InlineNumberNullable
            key="min"
            value={minutesValue}
            int
            onSave={(v) =>
              api("/api/time-entries/" + te.id, {
                method: "PATCH",
                body: JSON.stringify({ durationMinutes: v, version: te.version }),
              }).then(refreshTime)
            }
          />,
          <InlineDateTime
            key="s"
            value={te.startedAt}
            onSave={(v) =>
              api("/api/time-entries/" + te.id, {
                method: "PATCH",
                body: JSON.stringify({ startedAt: v, version: te.version }),
              }).then(refreshTime)
            }
          />,
          <InlineDateTime
            key="e"
            value={te.endedAt}
            onSave={(v) =>
              api("/api/time-entries/" + te.id, {
                method: "PATCH",
                body: JSON.stringify({ endedAt: v, version: te.version }),
              }).then(refreshTime)
            }
          />,
          <span key="u">{userName.get(te.userId) ?? te.userId.slice(0, 8)}</span>,
          <InlineText
            key="note"
            value={te.note ?? ""}
            onSave={(v) =>
              api("/api/time-entries/" + te.id, {
                method: "PATCH",
                body: JSON.stringify({ note: v || null, version: te.version }),
              }).then(refreshTime)
            }
          />,
        ],
        search: `${client.name} ${taskName.get(te.taskId) ?? ""} ${todoTitle} ${te.note ?? ""} ${userName.get(te.userId) ?? ""}`,
        sort: [
          client.name,
          taskName.get(te.taskId) ?? "",
          todoTitle,
          minutesValue ?? 0,
          te.startedAt ?? "",
          te.endedAt ?? "",
          userName.get(te.userId) ?? "",
          te.note ?? "",
        ],
        filterValues: [
          filterCell(client.name, client.id),
          filterCell(taskName.get(te.taskId), te.taskId),
          filterCell(todoTitle, te.todoId),
          filterCell(minutesValue),
          filterCell(te.startedAt),
          filterCell(te.endedAt),
          filterCell(userName.get(te.userId), te.userId),
          filterCell(te.note),
        ],
      };
      }),
    },
    procurement: {
      dataHeaders: ["Customer", "Supplier", "Title", "Status", "Need by", "SAP PO"],
      rows: procurement.map((p) => {
        const linkedLines = procLines.filter((l) => l.procurementId === p.id);
        const linkedProjects = Array.from(
          new Set(
            linkedLines.map((l) => projectName.get(l.projectId) ?? l.projectId),
          ),
        );
        const linkedClients = Array.from(
          new Map(
            linkedLines.map((l) => {
              const client = clientForProject(l.projectId);
              return [client.id || client.name, client] as const;
            }),
          ).values(),
        ).filter((c) => c.name || c.id);
        const customerLabel = linkedClients.map((c) => c.name).filter(Boolean).join(", ");
        return {
          key: p.id,
          action: rowActions("procurement", p.id, p.title, undefined, { openHref: `/workspace/purchasing/${p.id}` }),
          cells: [
            <span key="cl">{customerLabel || "—"}</span>,
            <EntitySelect
              key="sup"
              entity="supplier"
              value={p.supplierId ?? ""}
              allowEmpty
              emptyLabel="(none)"
              onSave={(v) =>
                api("/api/procurement/" + p.id, {
                  method: "PATCH",
                  body: JSON.stringify({ supplierId: v || null, version: p.version }),
                }).then(refreshProcurement)
              }
            />,
            <InlineText
              key="ti"
              value={p.title}
              onSave={(v) =>
                api("/api/procurement/" + p.id, {
                  method: "PATCH",
                  body: JSON.stringify({ title: v, version: p.version }),
                }).then(refreshProcurement)
              }
            />,
            <EnumSelect
              key="st"
              value={p.status}
              options={PROC_STATUS.map((s) => ({ value: s, label: s }))}
              onSave={(v) =>
                api("/api/procurement/" + p.id, {
                  method: "PATCH",
                  body: JSON.stringify({ status: v, version: p.version }),
                }).then(refreshProcurement)
              }
            />,
            <InlineDateTime
              key="nb"
              value={p.needBy}
              onSave={(v) =>
                api("/api/procurement/" + p.id, {
                  method: "PATCH",
                  body: JSON.stringify({ needBy: v, version: p.version }),
                }).then(refreshProcurement)
              }
            />,
            <InlineText
              key="sap"
              value={p.sapPoNumber ?? ""}
              onSave={(v) =>
                api("/api/procurement/" + p.id, {
                  method: "PATCH",
                  body: JSON.stringify({ sapPoNumber: v || null, version: p.version }),
                }).then(refreshProcurement)
              }
            />,
          ],
          search: `${customerLabel} ${linkedProjects.join(" ")} ${supplierName.get(p.supplierId ?? "") ?? ""} ${p.title} ${p.status}`,
          sort: [
            customerLabel,
            supplierName.get(p.supplierId ?? "") ?? "",
            p.title,
            p.status,
            p.needBy ?? "",
            p.sapPoNumber ?? "",
          ],
          filterValues: [
            filterCell(
              ...linkedClients.flatMap((c) => [c.name, c.id]),
              customerLabel || undefined,
            ),
            filterCell(supplierName.get(p.supplierId ?? ""), p.supplierId),
            filterCell(p.title),
            filterCell(p.status),
            filterCell(p.needBy),
            filterCell(p.sapPoNumber),
          ],
        };
      }),
    },
    procurementLines: {
      dataHeaders: [
        "Customer",
        "Project",
        "Purchasing",
        "Supplier",
        "Part #",
        "Description",
        "Unit",
        "Est price",
        "Qty",
        "Ordered",
        "Received",
      ],
      rows: procLines.map((l) => {
        const proc = procById.get(l.procurementId);
        const supplierId = proc?.supplierId ?? "";
        const supplierLabel = supplierName.get(supplierId) ?? "";
        const client = clientForProject(l.projectId);
        const titleText =
          l.description.trim() ||
          l.partNumber?.trim() ||
          procName.get(l.procurementId) ||
          "Line item";
        return {
        key: l.id,
        headingTitle: (
          <span className="truncate" title={titleText}>
            {titleText}
          </span>
        ),
        rowClassName: procurementLineRowClass(
          {
            quantity: l.quantity,
            orderedQty: l.orderedQty,
            receivedQty: l.receivedQty,
          },
          {
            needBy: proc?.needBy ?? null,
            fullyReceivedOverride: proc?.fullyReceivedOverride ?? false,
            procStatus: proc?.status ?? "draft",
          },
        ),
        action: rowActions("procurementLines", l.id, l.description.length > 48 ? l.description.slice(0, 48) + "…" : l.description, undefined, {
          openHref: `/workspace/purchasing-lines/${l.id}`,
        }),
        cells: [
          <span key="cl">{client.name || "—"}</span>,
          <EntitySelect
            key="proj"
            entity="project"
            value={l.projectId}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ projectId: v, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <span key="pr">{procName.get(l.procurementId) ?? l.procurementId}</span>,
          <span key="sup">{supplierLabel || "—"}</span>,
          <InlineText
            key="pn"
            value={l.partNumber ?? ""}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ partNumber: v.trim() || null, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineText
            key="d"
            value={l.description}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ description: v, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineText
            key="u"
            value={l.unit ?? ""}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ unit: v || null, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineNumberNullable
            key="price"
            value={l.estUnitPrice}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ estUnitPrice: v, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineText
            key="q"
            compact
            value={l.quantity}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ quantity: v, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineText
            key="ord-qty"
            compact
            emptyDisplay=""
            value={l.orderedQty ?? ""}
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ orderedQty: v.trim() || null, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
          <InlineNumber
            key="rcv"
            compact
            value={l.receivedQty}
            min={0}
            integer
            onSave={(v) =>
              api("/api/procurement-lines/" + l.id, {
                method: "PATCH",
                body: JSON.stringify({ receivedQty: v, version: l.version }),
              }).then(refreshProcurement)
            }
          />,
        ],
        search: `${client.name} ${projectName.get(l.projectId) ?? ""} ${procName.get(l.procurementId) ?? ""} ${supplierLabel} ${l.partNumber ?? ""} ${l.description} ${l.quantity} ${l.orderedQty ?? ""} ${l.receivedQty}`,
        sort: [
          client.name,
          projectName.get(l.projectId) ?? "",
          procName.get(l.procurementId) ?? "",
          supplierLabel,
          l.partNumber ?? "",
          l.description,
          l.unit ?? "",
          l.estUnitPrice ?? 0,
          l.quantity,
          l.orderedQty ?? "",
          l.receivedQty,
        ],
        filterValues: [
          filterCell(client.name, client.id),
          filterCell(projectName.get(l.projectId), l.projectId),
          filterCell(procName.get(l.procurementId), l.procurementId),
          filterCell(supplierLabel, supplierId || undefined),
          filterCell(l.partNumber),
          filterCell(l.description),
          filterCell(l.unit),
          filterCell(l.estUnitPrice),
          filterCell(l.quantity),
          filterCell(l.orderedQty),
          filterCell(l.receivedQty),
        ],
      };
      }),
    },
  };

  const current = rowsByTab[tab];
  const currentForTable = useMemo(() => {
    let rows = filterWorkspaceRowsByUrlParams(
      tab,
      current.rows,
      {
        projectId: wsProjectId,
        taskId: wsTaskId,
        milestoneId: wsMilestoneId,
        supplierId: wsSupplierId,
      },
      { milestones, tasks, todos, timeEntries, procLines, procurement },
    );
    rows = attachTableRowMeta(tab, rows, { projects, tasks, todos, procurement });
    if (!showCompleted && (TABS_WITH_COMPLETED as readonly string[]).includes(tab)) {
      rows = rows.filter((r) => !r.isCompleted);
    }
    if (tab === "procurementLines" && !showFulfilledProcLines) {
      const procById = new Map(procurement.map((p) => [p.id, p] as const));
      rows = rows.filter((r) => {
        const line = procLines.find((l) => l.id === r.key);
        if (!line) return false;
        const proc = procById.get(line.procurementId);
        return !isProcurementLineFulfilled(
          {
            quantity: line.quantity,
            orderedQty: line.orderedQty,
            receivedQty: line.receivedQty,
          },
          { fullyReceivedOverride: proc?.fullyReceivedOverride ?? false },
        );
      });
    }
    return { ...current, rows };
  }, [
    tab,
    current,
    wsProjectId,
    wsTaskId,
    wsMilestoneId,
    wsSupplierId,
    milestones,
    tasks,
    todos,
    timeEntries,
    procLines,
    projects,
    procurement,
    showCompleted,
    showFulfilledProcLines,
  ]);

  const csvImportHandler = useMemo(() => {
    if (!me?.organizationId || me.globalRole !== "org_admin") return undefined;
    return buildCsvImportHandler(tab, {
      organizationId: me.organizationId,
      clients,
      suppliers,
      projects,
      milestones,
      tasks,
      procurement,
      onDone: async () => {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["clients"] }),
          qc.invalidateQueries({ queryKey: ["suppliers"] }),
          qc.invalidateQueries({ queryKey: ["projects"] }),
          qc.invalidateQueries({ queryKey: ["milestones-all"] }),
          qc.invalidateQueries({ queryKey: ["tasks-all"] }),
          qc.invalidateQueries({ queryKey: ["todos-all"] }),
          qc.invalidateQueries({ queryKey: ["proc-all"] }),
        ]);
      },
    });
  }, [tab, me, clients, suppliers, projects, milestones, tasks, procurement, qc]);

  const csvExportRows = useMemo(
    () => currentForTable.rows.map((r) => r.sort.map((s) => String(s ?? ""))),
    [currentForTable.rows],
  );
  const showTodosKanban = tab === "todos" && todoView === "kanban";
  const showTasksGantt = tab === "tasks" && taskView === "gantt";

  const viewToggleClasses = (active: boolean) =>
    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
    (active ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50");

  return (
    <div className={embedded ? "min-w-0 space-y-4" : "space-y-6"}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className={embedded ? "text-lg font-semibold text-slate-800" : "text-2xl font-semibold"}>
          {LABEL[tab]}
        </h1>
        <span className="text-xs text-slate-500">
          {fixedProjectId ? "This project" : "Org-wide"}
        </span>
      </div>

      {!embedded && (wsProjectId || wsTaskId || wsMilestoneId || wsSupplierId) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <span>
            URL filters active
            {wsProjectId ? ` · project` : ""}
            {wsTaskId ? ` · task` : ""}
            {wsMilestoneId ? ` · milestone` : ""}
            {wsSupplierId
              ? ` · supplier${supplierName.get(wsSupplierId) ? ` (${supplierName.get(wsSupplierId)})` : ""}`
              : ""}
          </span>
          <Link
            to={"/workspace/" + workspaceTabToSlug(tab)}
            className="font-medium text-amber-900 underline decoration-amber-700 hover:text-amber-950"
          >
            Clear filters
          </Link>
        </div>
      )}

      {tab === "todos" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <span className="text-sm font-medium text-slate-700">View</span>
          <button
            type="button"
            className={viewToggleClasses(todoView === "table")}
            onClick={() => setTodoView("table")}
          >
            Table
          </button>
          <button
            type="button"
            className={viewToggleClasses(todoView === "kanban")}
            onClick={() => setTodoView("kanban")}
          >
            Kanban
          </button>
        </div>
      )}

      {tab === "tasks" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <span className="text-sm font-medium text-slate-700">View</span>
          <button
            type="button"
            className={viewToggleClasses(taskView === "table")}
            onClick={() => setTaskView("table")}
          >
            Table
          </button>
          <button
            type="button"
            className={viewToggleClasses(taskView === "gantt")}
            onClick={() => setTaskView("gantt")}
          >
            Gantt
          </button>
        </div>
      )}

      {showTodosKanban ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <QuickCreateSelect
              entity="project"
              value={kanbanProjectId}
              onChange={setKanbanProjectId}
              disabled={Boolean(fixedProjectId)}
              prependOptions={
                fixedProjectId
                  ? undefined
                  : [{ value: "all", label: "All projects" }]
              }
              className="rounded border px-2 py-1 text-sm"
            />
            <QuickCreateSelect
              entity="task"
              value={kanbanTaskId}
              onChange={setKanbanTaskId}
              filter={kanbanProjectId === "all" ? undefined : { projectId: kanbanProjectId }}
              prependOptions={[{ value: "all", label: "All tasks" }]}
              className="rounded border px-2 py-1 text-sm"
            />
            <select
              className="rounded border px-2 py-1 text-sm"
              value={kanbanAssigneeId}
              onChange={(e) => setKanbanAssigneeId(e.target.value)}
            >
              <option value="all">All assignees</option>
              <option value="">Unassigned</option>
              {orgUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              className="rounded border px-2 py-1 text-sm"
              value={kanbanStatus}
              onChange={(e) => setKanbanStatus(e.target.value)}
            >
              <option value="all">All status</option>
              {TODO_STATUS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              className="min-w-64 rounded border px-2 py-1 text-sm"
              placeholder="Search todos/task/project/assignee..."
              value={kanbanSearch}
              onChange={(e) => setKanbanSearch(e.target.value)}
            />
            <label className="flex cursor-pointer items-center gap-1.5 text-sm text-tesla-text-secondary">
              <input
                type="checkbox"
                checked={showCompleted}
                onChange={(e) => setShowCompleted(e.target.checked)}
                className="rounded border-tesla-border"
              />
              Show completed
            </label>
            <span className="text-xs text-slate-500">{kanbanTodos.length} matching todos</span>
          </div>
          <TodoKanban
            projectId={kanbanProjectId === "all" ? "" : kanbanProjectId}
            tasks={tasks}
            todos={kanbanTodos}
            onUpdate={refreshSchedule}
          />
        </div>
      ) : showTasksGantt ? (
        <div className="space-y-3">
          {!fixedProjectId && (
            <div className="flex flex-wrap items-center gap-2">
              <QuickCreateSelect
                entity="project"
                value={ganttProjectId}
                onChange={setGanttProjectId}
                className="rounded border px-2 py-1 text-sm"
              />
              <span className="text-xs text-slate-500">
                Gantt is shown for one project at a time
              </span>
            </div>
          )}
          {!ganttProjectId ? (
            <p className="rounded border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Select a project to view its Gantt schedule.
            </p>
          ) : ganttLoading || !ganttSchedule ? (
            <p className="text-sm text-slate-500">Loading Gantt…</p>
          ) : (
            <GanttView
              projectId={ganttProjectId}
              data={ganttSchedule}
              onAfterTaskChange={() => {
                void refreshGanttSchedule();
              }}
            />
          )}
        </div>
      ) : (
        <FilterSortTable
          key={tab}
          layoutKey={tab}
          dataHeaders={currentForTable.dataHeaders}
          rows={currentForTable.rows}
          leadingColumn={
            tab === "procurement"
              ? {
                  label: "Merge",
                  renderCell: (r) => (
                    <input
                      type="checkbox"
                      title="Select for merge"
                      checked={procurementMergeSelected.has(r.key)}
                      onChange={(e) => {
                        setProcurementMergeSelected((prev) => {
                          const n = new Set(prev);
                          if (e.target.checked) {
                            n.add(r.key);
                          } else {
                            n.delete(r.key);
                          }
                          return n;
                        });
                      }}
                    />
                  ),
                }
              : undefined
          }
          extraToolbar={
            <>
              {tab === "procurementLines" && (
                <label className="flex cursor-pointer items-center gap-1.5 text-sm text-tesla-text-secondary">
                  <input
                    type="checkbox"
                    checked={showFulfilledProcLines}
                    onChange={(e) => {
                      const next = new URLSearchParams(searchParams);
                      if (e.target.checked) next.set("fulfilled", "1");
                      else next.delete("fulfilled");
                      setSearchParams(next, { replace: true });
                    }}
                    className="rounded border-tesla-border"
                  />
                  Show fulfilled lines
                </label>
              )}
              {(tab === "procurement" || tab === "procurementLines") && (
                <label className="flex items-center gap-1.5 text-sm text-slate-600">
                  <span>Supplier</span>
                  <select
                    className="rounded border px-2 py-1 text-sm"
                    value={wsSupplierId}
                    onChange={(e) => {
                      const next = new URLSearchParams(searchParams);
                      const v = e.target.value;
                      if (v) next.set("supplierId", v);
                      else next.delete("supplierId");
                      setSearchParams(next, { replace: true });
                    }}
                  >
                    <option value="">All suppliers</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {(TABS_WITH_COMPLETED as readonly string[]).includes(tab) && (
                <label className="flex cursor-pointer items-center gap-1.5 text-sm text-tesla-text-secondary">
                  <input
                    type="checkbox"
                    checked={showCompleted}
                    onChange={(e) => setShowCompleted(e.target.checked)}
                    className="rounded border-tesla-border"
                  />
                  Show completed
                </label>
              )}
              <WorkspaceCsvToolbar
                tableLabel={LABEL[tab]}
                headers={currentForTable.dataHeaders}
                exportDataRows={csvExportRows}
                onImport={csvImportHandler}
              />
              {tab === "procurement" && !embedded ? (
                <Link
                  to="/workspace/purchasing/ai-import"
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                >
                  Import document
                </Link>
              ) : null}
              {tab === "procurement" ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button
                  type="button"
                  disabled={procurementMergeSelected.size < 2 || procurementMergeBusy}
                  className="rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  onClick={() => {
                    const order = procurementMergeOrderRef.current.filter((id) =>
                      procurementMergeSelected.has(id),
                    );
                    if (order.length < 2) {
                      return;
                    }
                    const keepTitle = procurement.find((x) => x.id === order[0])?.title ?? order[0]!;
                    const msg = `Merge ${order.length} purchasing records?\n\nThe first in the current table sort (“${keepTitle}”) keeps its title and settings. Other requests will be deleted and their line items appended.`;
                    if (!window.confirm(msg)) {
                      return;
                    }
                    setProcurementMergeBusy(true);
                    void api("/api/procurement/merge", {
                      method: "POST",
                      body: JSON.stringify({ ids: order }),
                    })
                      .then(async () => {
                        setProcurementMergeSelected(new Set());
                        await refreshProcurement();
                        await qc.invalidateQueries({ queryKey: ["rfq"] });
                      })
                      .catch((e: Error) => {
                        window.alert(e.message);
                      })
                      .finally(() => setProcurementMergeBusy(false));
                  }}
                >
                  {procurementMergeBusy ? "Merging…" : "Merge selected"}
                </button>
                {procurementMergeSelected.size > 0 ? (
                  <button
                    type="button"
                    className="text-xs text-slate-600 underline decoration-slate-300 hover:text-slate-900"
                    onClick={() => setProcurementMergeSelected(new Set())}
                  >
                    Clear selection
                  </button>
                ) : null}
                <span className="text-xs text-slate-500">
                  Sort the table to choose which purchasing record is kept (first among selected).
                </span>
              </div>
            ) : null}
            </>
          }
          onFilteredRowsChange={
            tab === "procurement" ? onProcurementFilteredRowsChange : undefined
          }
          appendRow={
            <CrudAppendRow
              tab={tab}
              totalColumns={
                tab === "procurement"
                  ? current.dataHeaders.length + 2
                  : current.dataHeaders.length + 1
              }
              me={me}
              clients={clients}
              suppliers={suppliers}
              projects={projects}
              milestones={milestones}
              tasks={tasks}
              todos={todos}
              procurement={procurement}
              defaultProjectId={fixedProjectId}
              refreshClients={refreshClients}
              refreshSuppliers={refreshSuppliers}
              refreshProjects={refreshProjects}
              refreshSchedule={refreshSchedule}
              refreshTime={refreshTime}
              refreshProcurement={refreshProcurement}
            />
          }
        />
      )}
      <p className="text-xs text-slate-500">
        Each row shows fields in a stacked layout. Use the dashed <strong>new row</strong> at the bottom to create records, edit values in the row, or use <strong>Edit</strong> for the full form. Time entries: you can only change your own unless you are an org admin.
      </p>

      {editTarget && (
        <EditDetailModal
          target={editTarget}
          onClose={() => setEditTarget(null)}
          clients={clients}
          suppliers={suppliers}
          projects={projects}
          milestones={milestones}
          tasks={tasks}
          todos={todos}
          timeEntries={timeEntries}
          procurement={procurement}
          lines={procLines}
          orgUsers={orgUsers}
          onSaved={async () => {
            await qc.invalidateQueries();
            setEditTarget(null);
          }}
        />
      )}

      {deleteTarget && deletePreviewPath(deleteTarget.tab, deleteTarget.id) ? (
        <DeleteConfirmModal
          open
          recordTitle={deleteTarget.label}
          previewPath={deletePreviewPath(deleteTarget.tab, deleteTarget.id)}
          deletePath={deleteExecutePath(deleteTarget.tab, deleteTarget.id)}
          onClose={() => setDeleteTarget(null)}
          onDeleted={async () => {
            await qc.invalidateQueries();
          }}
        />
      ) : null}

    </div>
  );
}

const PAGE_SIZE_OPTIONS = [
  { value: "20", label: "20" },
  { value: "50", label: "50" },
  { value: "100", label: "100" },
  { value: "all", label: "All" },
] as const;

function CrudAppendRow({
  tab,
  totalColumns,
  me,
  clients,
  suppliers,
  projects,
  milestones,
  tasks,
  todos,
  procurement,
  defaultProjectId,
  refreshClients,
  refreshSuppliers,
  refreshProjects,
  refreshSchedule,
  refreshTime,
  refreshProcurement,
}: {
  tab: Tab;
  totalColumns: number;
  me: User | null;
  clients: Client[];
  suppliers: Supplier[];
  projects: Project[];
  milestones: Milestone[];
  tasks: Task[];
  todos: Todo[];
  procurement: Procurement[];
  defaultProjectId?: string;
  refreshClients: () => Promise<void>;
  refreshSuppliers: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshSchedule: () => Promise<void>;
  refreshTime: () => Promise<void>;
  refreshProcurement: () => Promise<void>;
}) {
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [custName, setCustName] = useState("");
  const [custCode, setCustCode] = useState("");

  const [supName, setSupName] = useState("");
  const [supCode, setSupCode] = useState("");
  const [supNotes, setSupNotes] = useState("");

  const [projClientId, setProjClientId] = useState(clients[0]?.id ?? "");
  const [projName, setProjName] = useState("");
  useEffect(() => {
    if (clients.length && !clients.some((c) => c.id === projClientId)) {
      setProjClientId(clients[0]!.id);
    }
  }, [clients, projClientId]);

  const [msProjectId, setMsProjectId] = useState(projects[0]?.id ?? "");
  const [msName, setMsName] = useState("");

  const [tkProjectId, setTkProjectId] = useState(
    defaultProjectId ?? projects[0]?.id ?? "",
  );
  const msForTkProject = useMemo(
    () => milestones.filter((m) => m.projectId === tkProjectId),
    [milestones, tkProjectId],
  );
  const [tkMilestoneId, setTkMilestoneId] = useState(msForTkProject[0]?.id ?? "");
  const [tkTitle, setTkTitle] = useState("");
  const [tkStartAt, setTkStartAt] = useState("");
  const [tkEstDays, setTkEstDays] = useState("");
  useEffect(() => {
    if (defaultProjectId && tkProjectId !== defaultProjectId) {
      setTkProjectId(defaultProjectId);
      return;
    }
    if (projects.length && !projects.some((p) => p.id === tkProjectId)) {
      setTkProjectId(projects[0]!.id);
    }
  }, [projects, tkProjectId, defaultProjectId]);
  useEffect(() => {
    if (!msForTkProject.some((m) => m.id === tkMilestoneId)) {
      setTkMilestoneId(msForTkProject[0]?.id ?? "");
    }
  }, [msForTkProject, tkMilestoneId]);

  const [tdProjectId, setTdProjectId] = useState(
    defaultProjectId ?? projects[0]?.id ?? tasks[0]?.projectId ?? "",
  );
  const milestonesForTdProject = useMemo(
    () => milestones.filter((m) => m.projectId === tdProjectId),
    [milestones, tdProjectId],
  );
  const [tdMilestoneId, setTdMilestoneId] = useState(
    milestonesForTdProject[0]?.id ?? "",
  );
  const tasksForTdMilestone = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.projectId === tdProjectId && t.milestoneId === tdMilestoneId,
      ),
    [tasks, tdProjectId, tdMilestoneId],
  );
  const [tdTaskId, setTdTaskId] = useState(
    tasksForTdMilestone[0]?.id ?? "",
  );
  const [tdTitle, setTdTitle] = useState("");
  useEffect(() => {
    if (defaultProjectId && tdProjectId !== defaultProjectId) {
      setTdProjectId(defaultProjectId);
      return;
    }
    if (projects.length && !projects.some((p) => p.id === tdProjectId)) {
      setTdProjectId(projects[0]!.id);
    }
  }, [projects, tdProjectId, defaultProjectId]);
  useEffect(() => {
    if (!milestonesForTdProject.some((m) => m.id === tdMilestoneId)) {
      setTdMilestoneId(milestonesForTdProject[0]?.id ?? "");
    }
  }, [milestonesForTdProject, tdMilestoneId]);
  useEffect(() => {
    if (!tasksForTdMilestone.some((t) => t.id === tdTaskId)) {
      setTdTaskId(tasksForTdMilestone[0]?.id ?? "");
    }
  }, [tasksForTdMilestone, tdTaskId]);

  const [teTaskId, setTeTaskId] = useState(tasks[0]?.id ?? "");

  const [prSupplierId, setPrSupplierId] = useState("");
  const [prTitle, setPrTitle] = useState("");

  const [lnProcId, setLnProcId] = useState(procurement[0]?.id ?? "");
  const [lnProjectId, setLnProjectId] = useState(
    defaultProjectId ?? projects[0]?.id ?? "",
  );
  const [lnPart, setLnPart] = useState("");
  const [lnDesc, setLnDesc] = useState("");
  const [lnQty, setLnQty] = useState("1");
  const [lnOrderedQty, setLnOrderedQty] = useState("");
  useEffect(() => {
    if (procurement.length && !procurement.some((p) => p.id === lnProcId)) {
      setLnProcId(procurement[0]!.id);
    }
  }, [procurement, lnProcId]);

  useEffect(() => {
    if (defaultProjectId && lnProjectId !== defaultProjectId) {
      setLnProjectId(defaultProjectId);
      return;
    }
    if (projects.length && !projects.some((p) => p.id === lnProjectId)) {
      setLnProjectId(projects[0]!.id);
    }
  }, [projects, lnProjectId, defaultProjectId]);

  useEffect(() => {
    setErr(null);
  }, [tab]);

  if (!me) return null;

  const stickyActionsTd =
    "md:sticky right-0 z-[4] min-w-[7.5rem] border-l border-slate-100 bg-slate-50 p-2 align-top md:shadow-[inset_1px_0_0_0_rgb(241_245_249)]";

  const createBtn = (onClick: () => void, disabled: boolean) => (
    <button
      type="button"
      disabled={disabled || saving}
      className="rounded border border-blue-700 bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      onClick={() => {
        setErr(null);
        setSaving(true);
        void Promise.resolve(onClick())
          .catch((e: Error) => setErr(e.message))
          .finally(() => setSaving(false));
      }}
    >
      {saving ? "…" : "Create"}
    </button>
  );

  if (tab === "customers") {
    if (me.globalRole !== "org_admin") {
      return (
        <tr className="border-t bg-slate-50/90">
          <td colSpan={totalColumns} className="p-2 text-xs text-slate-500">
            Only <strong>org admins</strong> can add customers. Ask an admin or use an existing customer for new projects.
          </td>
        </tr>
      );
    }
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="New customer name"
            value={custName}
            onChange={(e) => setCustName(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Code (optional)"
            value={custCode}
            onChange={(e) => setCustCode(e.target.value)}
          />
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const name = custName.trim();
            if (!name) throw new Error("Name is required");
            await api("/api/clients", {
              method: "POST",
              body: JSON.stringify({
                organizationId: me.organizationId,
                name,
                code: custCode.trim() || undefined,
              }),
            });
            setCustName("");
            setCustCode("");
            await refreshClients();
          }, !custName.trim())}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "suppliers") {
    if (me.globalRole !== "org_admin") {
      return (
        <tr className="border-t bg-slate-50/90">
          <td colSpan={totalColumns} className="p-2 text-xs text-slate-500">
            Only <strong>org admins</strong> can add suppliers.
          </td>
        </tr>
      );
    }
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Supplier name"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Code (optional)"
            value={supCode}
            onChange={(e) => setSupCode(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Notes (optional)"
            value={supNotes}
            onChange={(e) => setSupNotes(e.target.value)}
          />
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const name = supName.trim();
            if (!name) throw new Error("Name is required");
            await api("/api/suppliers", {
              method: "POST",
              body: JSON.stringify({
                organizationId: me.organizationId,
                name,
                code: supCode.trim() || undefined,
                notes: supNotes.trim() || undefined,
              }),
            });
            setSupName("");
            setSupCode("");
            setSupNotes("");
            await refreshSuppliers();
          }, !supName.trim())}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "projects") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Project name"
            value={projName}
            onChange={(e) => setProjName(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="client"
            value={projClientId}
            onChange={setProjClientId}
            className={newRowInputClass}
          />
        </td>
        <td colSpan={4} className="p-2 align-middle text-xs text-slate-500">
          Status defaults to <strong>active</strong>; set optional code on the project detail page.
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const name = projName.trim();
            if (!name) throw new Error("Name is required");
            if (!projClientId) throw new Error("Select a customer");
            await api("/api/projects", {
              method: "POST",
              body: JSON.stringify({
                organizationId: me.organizationId,
                clientId: projClientId,
                name,
                status: "active",
              }),
            });
            setProjName("");
            await refreshProjects();
          }, !projName.trim() || !projClientId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "milestones") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="project"
            value={msProjectId}
            onChange={setMsProjectId}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Milestone name"
            value={msName}
            onChange={(e) => setMsName(e.target.value)}
          />
        </td>
        <td colSpan={3} className="p-2 align-middle text-xs text-slate-500">
          Dates/order: edit inline after create.
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const name = msName.trim();
            if (!name) throw new Error("Name is required");
            if (!msProjectId) throw new Error("Select a project");
            await api("/api/milestones", {
              method: "POST",
              body: JSON.stringify({ projectId: msProjectId, name, orderIndex: 0 }),
            });
            setMsName("");
            await refreshSchedule();
          }, !msName.trim() || !msProjectId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "tasks") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="project"
            value={tkProjectId}
            onChange={(v) => {
              setTkProjectId(v);
              setTkMilestoneId("");
            }}
            disabled={Boolean(defaultProjectId)}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="milestone"
            value={tkMilestoneId}
            onChange={setTkMilestoneId}
            filter={{ projectId: tkProjectId }}
            defaults={{ projectId: tkProjectId }}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Task title"
            value={tkTitle}
            onChange={(e) => setTkTitle(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            type="datetime-local"
            className={newRowInputClass}
            value={tkStartAt}
            onChange={(e) => setTkStartAt(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            type="number"
            min={0}
            step={1}
            className={newRowInputClass}
            placeholder="Days"
            value={tkEstDays}
            onChange={(e) => setTkEstDays(e.target.value)}
          />
        </td>
        <td className="p-2 align-top text-sm text-slate-500">
          {(() => {
            const endIso = formatTaskEndIso(
              localToIso(tkStartAt),
              tkEstDays.trim() ? Number(tkEstDays) : null,
            );
            return endIso ? isoToLocal(endIso) : "—";
          })()}
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const title = tkTitle.trim();
            if (!title) throw new Error("Title is required");
            if (!tkMilestoneId) throw new Error("Pick a milestone");
            await api("/api/tasks", {
              method: "POST",
              body: JSON.stringify({
                projectId: tkProjectId,
                milestoneId: tkMilestoneId,
                title,
                startAt: localToIso(tkStartAt),
                estDays: tkEstDays.trim() ? Number(tkEstDays) : undefined,
                percentComplete: 0,
                useDerivedPercent: true,
                orderIndex: 0,
              }),
            });
            setTkTitle("");
            setTkStartAt("");
            setTkEstDays("");
            await refreshSchedule();
          }, !tkTitle.trim() || !tkMilestoneId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "todos") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="project"
            value={tdProjectId}
            onChange={(value) => {
              setTdProjectId(value);
              setTdMilestoneId("");
              setTdTaskId("");
            }}
            disabled={Boolean(defaultProjectId)}
            className={newRowInputClass}
          />
          <QuickCreateSelect
            entity="milestone"
            value={tdMilestoneId}
            onChange={(value) => {
              setTdMilestoneId(value);
              setTdTaskId("");
            }}
            filter={{ projectId: tdProjectId }}
            defaults={{ projectId: tdProjectId }}
            disabled={!tdProjectId}
            className={`${newRowInputClass} mt-1`}
          />
        </td>
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="task"
            value={tdTaskId}
            onChange={setTdTaskId}
            filter={{
              projectId: tdProjectId,
              milestoneId: tdMilestoneId,
            }}
            defaults={{
              projectId: tdProjectId,
              milestoneId: tdMilestoneId,
            }}
            disabled={!tdProjectId || !tdMilestoneId}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Todo title"
            value={tdTitle}
            onChange={(e) => setTdTitle(e.target.value)}
          />
        </td>
        <td colSpan={6} className="p-2 align-middle text-xs text-slate-500">
          Status defaults to <strong>backlog</strong>.
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const title = tdTitle.trim();
            if (!title) throw new Error("Title is required");
            if (!tdTaskId) throw new Error("Select a task");
            await api("/api/todos", {
              method: "POST",
              body: JSON.stringify({ taskId: tdTaskId, title }),
            });
            setTdTitle("");
            await refreshSchedule();
          }, !tdTitle.trim() || !tdTaskId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "timeEntries") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="task"
            value={teTaskId}
            onChange={setTeTaskId}
            className={newRowInputClass}
          />
        </td>
        <td colSpan={6} className="p-2 align-middle text-xs text-slate-500">
          Log time on a task; add minutes and notes inline after create.
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            if (!teTaskId) throw new Error("Select a task");
            await api("/api/time-entries", {
              method: "POST",
              body: JSON.stringify({ taskId: teTaskId }),
            });
            await refreshTime();
          }, !teTaskId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "procurement") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="w-10 p-2 align-top text-xs text-slate-400">—</td>
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="supplier"
            value={prSupplierId}
            onChange={setPrSupplierId}
            allowEmpty
            emptyLabel="(no supplier)"
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="RFQ / PO title"
            value={prTitle}
            onChange={(e) => setPrTitle(e.target.value)}
          />
        </td>
        <td colSpan={3} className="p-2 align-middle text-xs text-slate-500">
          Status <strong>draft</strong>.
        </td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const title = prTitle.trim();
            if (!title) throw new Error("Title is required");
            await api("/api/procurement", {
              method: "POST",
              body: JSON.stringify({
                title,
                status: "draft",
                supplierId: prSupplierId || null,
              }),
            });
            setPrTitle("");
            setPrSupplierId("");
            await refreshProcurement();
          }, !prTitle.trim())}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  if (tab === "procurementLines") {
    return (
      <tr className="border-t bg-slate-50/90">
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="project"
            value={lnProjectId}
            onChange={setLnProjectId}
            disabled={Boolean(defaultProjectId)}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-top">
          <QuickCreateSelect
            entity="procurement"
            value={lnProcId}
            onChange={setLnProcId}
            className={newRowInputClass}
          />
        </td>
        <td className="p-2 align-middle text-xs text-slate-500">
          From purchasing record
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Part #"
            value={lnPart}
            onChange={(e) => setLnPart(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Description"
            value={lnDesc}
            onChange={(e) => setLnDesc(e.target.value)}
          />
        </td>
        <td colSpan={2} className="p-2 align-middle text-xs text-slate-500">
          Unit / est price: edit inline after create.
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Qty"
            value={lnQty}
            onChange={(e) => setLnQty(e.target.value)}
          />
        </td>
        <td className="p-2 align-top">
          <input
            className={newRowInputClass}
            placeholder="Ordered"
            value={lnOrderedQty}
            onChange={(e) => setLnOrderedQty(e.target.value)}
          />
        </td>
        <td className="p-2 align-middle text-xs text-slate-500">0</td>
        <td className={stickyActionsTd}>
          {createBtn(async () => {
            const description = lnDesc.trim();
            if (!description) throw new Error("Description is required");
            const qty = lnQty.trim() || "1";
            if (!lnProcId) throw new Error("Select a purchasing record");
            await api("/api/procurement-lines", {
              method: "POST",
              body: JSON.stringify({
                procurementId: lnProcId,
                projectId: lnProjectId,
                partNumber: lnPart.trim() || null,
                description,
                quantity: qty,
                orderedQty: lnOrderedQty.trim() || null,
                orderIndex: 0,
              }),
            });
            setLnPart("");
            setLnDesc("");
            setLnQty("1");
            setLnOrderedQty("");
            await refreshProcurement();
          }, !lnDesc.trim() || !lnProcId || !lnProjectId)}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </td>
      </tr>
    );
  }

  return null;
}

function FilterSortTable({
  layoutKey,
  dataHeaders,
  rows,
  appendRow,
  leadingColumn,
  extraToolbar,
  onFilteredRowsChange,
}: {
  layoutKey?: string;
  dataHeaders: string[];
  rows: TableRow[];
  appendRow?: ReactNode;
  leadingColumn?: { label: string; renderCell: (row: TableRow) => ReactNode };
  extraToolbar?: ReactNode;
  onFilteredRowsChange?: (rows: TableRow[]) => void;
}) {
  const primaryCol = primaryColumnIndex(layoutKey);

  const columnClass = (idx: number, stickyFirst: boolean) => {
    const hiddenTablet = isColumnHiddenOnTablet(layoutKey, idx)
      ? "hidden lg:table-cell"
      : "";
    const sticky = stickyFirst
      ? "sticky left-0 z-[2] border-r border-slate-100 bg-inherit lg:z-[3]"
      : "";
    const minW = stickyFirst ? "min-w-[8.5rem]" : "min-w-[5.5rem] lg:min-w-[6.5rem]";
    return `${hiddenTablet} ${sticky} ${minW} max-w-[26rem] whitespace-normal break-words p-2 align-top`;
  };

  const headerColumnClass = (idx: number, stickyFirst: boolean) => {
    const hiddenTablet = isColumnHiddenOnTablet(layoutKey, idx)
      ? "hidden lg:table-cell"
      : "";
    const sticky = stickyFirst
      ? "sticky left-0 z-[4] border-r border-slate-200 bg-slate-100"
      : "";
    return `p-0 font-medium ${hiddenTablet} ${sticky}`;
  };

  const [q, setQ] = useState("");
  const [colFilters, setColFilters] = useState<Record<number, string[]>>({});
  const [colFilterInput, setColFilterInput] = useState<Record<number, string>>({});
  const [dateRangeFilters, setDateRangeFilters] = useState<
    Record<number, DateRangeFilter>
  >({});
  const [sortCol, setSortCol] = useState(0);
  const [desc, setDesc] = useState(false);
  const [pageSize, setPageSize] = useState<string>("100");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = rows.filter((r) => {
      if (needle && !r.search.toLowerCase().includes(needle)) return false;
      for (const [colKey, values] of Object.entries(colFilters)) {
        const activeValues = values.map((v) => v.trim()).filter(Boolean);
        if (activeValues.length === 0) continue;
        const col = Number(colKey);
        const cell =
          r.filterValues?.[col] ?? String(r.sort[col] ?? "").toLowerCase();
        const anyMatch = activeValues.some((fv) => columnFilterMatches(cell, fv));
        if (!anyMatch) return false;
      }
      for (const [colKey, range] of Object.entries(dateRangeFilters)) {
        if (!isDateRangeFilterActive(range)) continue;
        const col = Number(colKey);
        if (!dateRangeMatches(r.sort[col], range)) return false;
      }
      return true;
    });
    return [...hit].sort((a, b) => {
      const av = a.sort[sortCol];
      const bv = b.sort[sortCol];
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av ?? "").localeCompare(String(bv ?? ""));
      return desc ? -cmp : cmp;
    });
  }, [rows, q, colFilters, dateRangeFilters, sortCol, desc]);

  useEffect(() => {
    onFilteredRowsChange?.(filtered);
  }, [filtered, onFilteredRowsChange]);

  const total = filtered.length;
  const pageSizeNum = pageSize === "all" ? null : Number(pageSize);
  const totalPages =
    pageSizeNum == null || total === 0 ? 1 : Math.max(1, Math.ceil(total / pageSizeNum));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    setPage(1);
  }, [q, colFilters, dateRangeFilters, pageSize]);

  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), totalPages));
  }, [total, totalPages]);

  const paginatedRows = useMemo(() => {
    if (pageSize === "all" || total === 0) return filtered;
    const ps = Number(pageSize);
    const start = (safePage - 1) * ps;
    return filtered.slice(start, start + ps);
  }, [filtered, pageSize, safePage, total]);

  const showingFrom = total === 0 ? 0 : pageSize === "all" ? 1 : (safePage - 1) * Number(pageSize) + 1;
  const showingTo =
    total === 0 ? 0 : pageSize === "all" ? total : Math.min(safePage * Number(pageSize), total);

  function onHeaderClick(colIdx: number) {
    if (colIdx === sortCol) {
      setDesc((d) => !d);
    } else {
      setSortCol(colIdx);
      setDesc(false);
    }
  }

  const stickyActionsTh =
    "md:sticky right-0 z-[5] min-w-[7.5rem] border-l border-slate-200 bg-slate-100 md:shadow-[inset_1px_0_0_0_rgb(226_232_240)]";
  const stickyActionsTd =
    "md:sticky right-0 z-[4] min-w-[7.5rem] border-l border-slate-100 bg-inherit p-2 align-top md:shadow-[inset_1px_0_0_0_rgb(241_245_249)]";

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input
          className="min-w-0 flex-1 rounded border px-2 py-1 text-sm sm:min-w-64 sm:flex-none"
          placeholder="Filter rows..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="text-xs text-slate-500">{total} matching</span>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <span>Rows per page</span>
          <select
            className="rounded border px-2 py-1 text-sm"
            value={pageSize}
            onChange={(e) => setPageSize(e.target.value)}
          >
            {PAGE_SIZE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <span className="text-xs">Sort by</span>
          <select
            className="max-w-[12rem] rounded border px-2 py-1 text-sm"
            value={sortCol ?? -1}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (v < 0) return;
              setSortCol(v);
            }}
          >
            <option value={-1} disabled>
              Column…
            </option>
            {dataHeaders.map((h, idx) => (
              <option key={`sort-${h}-${idx}`} value={idx}>
                {h}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded border bg-white px-2 py-1 text-xs"
            onClick={() => setDesc((d) => !d)}
            title="Toggle sort direction"
          >
            {desc ? "↓ Desc" : "↑ Asc"}
          </button>
        </label>
        {extraToolbar}
      </div>
      {(Object.keys(colFilters).length > 0 ||
        Object.values(dateRangeFilters).some(isDateRangeFilterActive)) && (
        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(colFilters).flatMap(([colKey, values]) => {
            const idx = Number(colKey);
            const label = dataHeaders[idx] ?? `Column ${idx + 1}`;
            return values
              .map((val) => val.trim())
              .filter(Boolean)
              .map((trimmed) => (
              <span
                key={`${colKey}:${trimmed}`}
                className="inline-flex items-center gap-1 rounded-full border border-tesla-border bg-tesla-muted px-2.5 py-0.5 text-xs text-tesla-text"
              >
                <span>
                  {label}: <span className="font-medium">{trimmed}</span>
                </span>
                <button
                  type="button"
                  className="ml-0.5 rounded px-1 leading-none text-tesla-text-secondary hover:bg-white hover:text-tesla-text"
                  aria-label={`Clear ${label} filter ${trimmed}`}
                  onClick={() =>
                    setColFilters((prev) => {
                      const next = { ...prev };
                      const remaining = (next[idx] ?? []).filter(
                        (x) => x.trim().toLowerCase() !== trimmed.toLowerCase(),
                      );
                      if (remaining.length === 0) delete next[idx];
                      else next[idx] = remaining;
                      return next;
                    })
                  }
                >
                  ×
                </button>
              </span>
              ));
          })}
          {Object.entries(dateRangeFilters).flatMap(([colKey, range]) => {
            if (!isDateRangeFilterActive(range)) return [];
            const idx = Number(colKey);
            const label = dataHeaders[idx] ?? `Column ${idx + 1}`;
            const rangeLabel = formatDateRangeFilterLabel(range);
            return [
              <span
                key={`date-${colKey}:${rangeLabel}`}
                className="inline-flex items-center gap-1 rounded-full border border-tesla-border bg-tesla-muted px-2.5 py-0.5 text-xs text-tesla-text"
              >
                <span>
                  {label}: <span className="font-medium">{rangeLabel}</span>
                </span>
                <button
                  type="button"
                  className="ml-0.5 rounded px-1 leading-none text-tesla-text-secondary hover:bg-white hover:text-tesla-text"
                  aria-label={`Clear ${label} date range filter`}
                  onClick={() =>
                    setDateRangeFilters((prev) => {
                      const next = { ...prev };
                      delete next[idx];
                      return next;
                    })
                  }
                >
                  ×
                </button>
              </span>,
            ];
          })}
          <button
            type="button"
            className="text-xs text-tesla-text-secondary underline hover:text-tesla-text"
            onClick={() => {
              setColFilters({});
              setColFilterInput({});
              setDateRangeFilters({});
            }}
          >
            Clear all filters
          </button>
        </div>
      )}
      <div className="rounded border border-slate-200 bg-white">
        <div className="grid gap-1.5 border-b border-slate-200 bg-slate-50 p-1.5 sm:grid-cols-2 lg:grid-cols-4">
          {leadingColumn ? (
            <p className="col-span-full text-xs font-medium text-slate-500">
              {leadingColumn.label} filters apply in row view below.
            </p>
          ) : null}
          {dataHeaders.map((h, idx) => (
            <div key={`f-${h}-${idx}`} className="min-w-0">
              <p className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {h}
              </p>
              {isDateColumnHeader(h) ? (
                <ColumnDateRangeFilter
                  columnLabel={h}
                  value={dateRangeFilters[idx] ?? { from: "", to: "" }}
                  onChange={(next) =>
                    setDateRangeFilters((prev) => {
                      if (!isDateRangeFilterActive(next)) {
                        const cleared = { ...prev };
                        delete cleared[idx];
                        return cleared;
                      }
                      return { ...prev, [idx]: next };
                    })
                  }
                />
              ) : (
                <ColumnFilterInput
                  columnIndex={idx}
                  columnLabel={h}
                  rows={rows}
                  value={colFilterInput[idx] ?? ""}
                  selectedValues={colFilters[idx] ?? []}
                  onChangeValue={(v) =>
                    setColFilterInput((prev) => ({ ...prev, [idx]: v }))
                  }
                  onAddValue={(v) => {
                    const trimmed = v.trim();
                    if (!trimmed) return;
                    setColFilters((prev) => {
                      const current = prev[idx] ?? [];
                      if (
                        current.some(
                          (x) => x.trim().toLowerCase() === trimmed.toLowerCase(),
                        )
                      ) {
                        return prev;
                      }
                      return { ...prev, [idx]: [...current, trimmed] };
                    });
                    setColFilterInput((prev) => ({ ...prev, [idx]: "" }));
                  }}
                  onRemoveValue={(v) => {
                    const trimmed = v.trim().toLowerCase();
                    setColFilters((prev) => {
                      const next = { ...prev };
                      const remaining = (next[idx] ?? []).filter(
                        (x) => x.trim().toLowerCase() !== trimmed,
                      );
                      if (remaining.length === 0) delete next[idx];
                      else next[idx] = remaining;
                      return next;
                    });
                  }}
                />
              )}
            </div>
          ))}
        </div>
        <StackedList>
          {paginatedRows.map((r) => (
            <StackedListRow key={r.key} className={r.rowClassName ?? ""}>
              <StackedListHeading
                title={
                  <div className="min-w-0 text-slate-900">
                    {leadingColumn ? (
                      <span className="mr-2 inline-block align-middle">
                        {leadingColumn.renderCell(r)}
                      </span>
                    ) : null}
                    {r.headingTitle ?? r.cells[primaryCol] ?? r.cells[0]}
                  </div>
                }
                actions={r.action}
              />
              <StackedMetaGrid>
                {dataHeaders.map((h, idx) => {
                  if (idx === primaryCol) return null;
                  return (
                    <StackedMetaItem key={`${r.key}-meta-${idx}`} label={h}>
                      {r.cells[idx]}
                    </StackedMetaItem>
                  );
                })}
              </StackedMetaGrid>
            </StackedListRow>
          ))}
        </StackedList>
        {appendRow ? (
          <div className="border-t border-dashed border-slate-300 bg-slate-50/80">
            <p className="px-3 pt-2 text-xs font-medium text-slate-600">New row</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[20rem] text-sm">
                <tbody>{appendRow}</tbody>
              </table>
            </div>
          </div>
        ) : null}
      {pageSize !== "all" && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <span className="text-xs text-slate-600">
            Showing <span className="font-medium tabular-nums">{showingFrom}</span>
            {"–"}
            <span className="font-medium tabular-nums">{showingTo}</span> of{" "}
            <span className="font-medium tabular-nums">{total}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="rounded border bg-white px-2 py-1 text-xs disabled:opacity-40"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <span className="text-xs tabular-nums text-slate-600">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              className="rounded border bg-white px-2 py-1 text-xs disabled:opacity-40"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      )}
      {pageSize === "all" && total > 0 && (
        <div className="flex flex-wrap items-center border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Showing all <span className="mx-1 font-medium tabular-nums">{total}</span> rows
        </div>
      )}
      </div>
    </div>
  );
}

function getModalPortalTarget(): HTMLElement {
  return document.getElementById("modal-root") ?? document.body;
}

function ModalShell({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Wider panel for dense tables (e.g. purchasing detail). */
  wide?: boolean;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const node = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="crud-modal-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483647,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
        backgroundColor: "rgba(15, 23, 42, 0.55)",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: wide ? "56rem" : "32rem",
          maxHeight: "90vh",
          overflow: "auto",
          borderRadius: "0.5rem",
          border: "1px solid rgb(226 232 240)",
          backgroundColor: "#ffffff",
          padding: "1rem",
          boxShadow: "0 25px 50px -12px rgb(0 0 0 / 0.25)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="crud-modal-title" className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" className="rounded border px-2 py-1 text-sm" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
        {footer}
      </div>
    </div>
  );

  return createPortal(node, getModalPortalTarget());
}

function EditDetailModal({
  target,
  onClose,
  clients,
  suppliers,
  projects,
  milestones,
  tasks,
  todos,
  timeEntries,
  procurement,
  lines,
  orgUsers,
  onSaved,
}: {
  target: NonNullable<EditTarget>;
  onClose: () => void;
  clients: Client[];
  suppliers: Supplier[];
  projects: Project[];
  milestones: Milestone[];
  tasks: Task[];
  todos: Todo[];
  timeEntries: TimeEntry[];
  procurement: Procurement[];
  lines: ProcurementLine[];
  orgUsers: OrgUser[];
  onSaved: () => Promise<void>;
}) {
  const c = clients.find((x) => x.id === target.id);
  const su = suppliers.find((x) => x.id === target.id);
  const p = projects.find((x) => x.id === target.id);
  const m = milestones.find((x) => x.id === target.id);
  const t = tasks.find((x) => x.id === target.id);
  const td = todos.find((x) => x.id === target.id);
  const te = timeEntries.find((x) => x.id === target.id);
  const pr = procurement.find((x) => x.id === target.id);
  const ln = lines.find((x) => x.id === target.id);

  if (target.tab === "customers" && c) {
    return <CustomerEditModal client={c} onClose={onClose} onSaved={onSaved} />;
  }
  if (target.tab === "suppliers" && su) {
    return <SupplierEditModal supplier={su} onClose={onClose} onSaved={onSaved} />;
  }
  if (target.tab === "projects" && p) {
    return <ProjectEditModal project={p} onClose={onClose} onSaved={onSaved} />;
  }
  if (target.tab === "milestones" && m) {
    const pn = projects.find((x) => x.id === m.projectId)?.name ?? m.projectId;
    return <MilestoneEditModal milestone={m} projectLabel={pn} onClose={onClose} onSaved={onSaved} />;
  }
  if (target.tab === "tasks" && t) {
    const pl = projects.find((x) => x.id === t.projectId)?.name ?? t.projectId;
    return (
      <TaskEditModal
        task={t}
        projectLabel={pl}
        orgUsers={orgUsers}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }
  if (target.tab === "todos" && td) {
    const tl = tasks.find((x) => x.id === td.taskId)?.title ?? td.taskId;
    return <TodoEditModal todo={td} taskLabel={tl} orgUsers={orgUsers} onClose={onClose} onSaved={onSaved} />;
  }
  if (target.tab === "timeEntries" && te) {
    const tk = tasks.find((x) => x.id === te.taskId)?.title ?? te.taskId;
    const todoLabel = te.todoId ? todos.find((x) => x.id === te.todoId)?.title ?? te.todoId : null;
    return (
      <TimeEntryEditModal entry={te} taskLabel={tk} todoLabel={todoLabel} onClose={onClose} onSaved={onSaved} />
    );
  }
  if (target.tab === "procurement" && pr) {
    return (
      <ProcurementEditModal row={pr} onClose={onClose} onSaved={onSaved} />
    );
  }
  if (target.tab === "procurementLines" && ln) {
    const parent = procurement.find((x) => x.id === ln.procurementId);
    return (
      <ProcurementLineEditModal
        line={ln}
        procurementTitle={parent?.title ?? ln.procurementId}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  return (
    <ModalShell title="Edit" onClose={onClose}>
      <p className="text-slate-600">Record not found or tab mismatch.</p>
    </ModalShell>
  );
}

function CustomerEditModal({ client, onClose, onSaved }: { client: Client; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(client.name);
  const [code, setCode] = useState(client.code ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setName(client.name);
    setCode(client.code ?? "");
  }, [client]);
  return (
    <ModalShell
      title="Edit customer"
      onClose={onClose}
      footer={
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !name.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/clients/" + client.id, {
                method: "PATCH",
                body: JSON.stringify({ name: name.trim(), code: code.trim() || null, version: client.version }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <label className="block text-sm font-medium">Name</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="block text-sm font-medium">Code</label>
      <input className="w-full rounded border px-2 py-1" value={code} onChange={(e) => setCode(e.target.value)} />
    </ModalShell>
  );
}

function SupplierEditModal({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: Supplier;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(supplier.name);
  const [code, setCode] = useState(supplier.code ?? "");
  const [notes, setNotes] = useState(supplier.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setName(supplier.name);
    setCode(supplier.code ?? "");
    setNotes(supplier.notes ?? "");
  }, [supplier]);
  return (
    <ModalShell
      title="Edit supplier"
      onClose={onClose}
      footer={
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !name.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/suppliers/" + supplier.id, {
                method: "PATCH",
                body: JSON.stringify({
                  name: name.trim(),
                  code: code.trim() || null,
                  notes: notes.trim() || null,
                  version: supplier.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <label className="block text-sm font-medium">Name</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="block text-sm font-medium">Code</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={code} onChange={(e) => setCode(e.target.value)} />
      <label className="block text-sm font-medium">Notes</label>
      <textarea className="w-full rounded border px-2 py-1" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </ModalShell>
  );
}

function ProjectEditModal({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(project.name);
  const [code, setCode] = useState(project.code ?? "");
  const [clientId, setClientId] = useState(project.clientId);
  const [status, setStatus] = useState(project.status);
  const [startAt, setStartAt] = useState(isoToLocal(project.startAt));
  const [endAt, setEndAt] = useState(isoToLocal(project.endAt));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setName(project.name);
    setCode(project.code ?? "");
    setClientId(project.clientId);
    setStatus(project.status);
    setStartAt(isoToLocal(project.startAt));
    setEndAt(isoToLocal(project.endAt));
  }, [project]);
  return (
    <ModalShell
      title="Edit project"
      onClose={onClose}
      footer={
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !name.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/projects/" + project.id, {
                method: "PATCH",
                body: JSON.stringify({
                  name: name.trim(),
                  code: code.trim() || null,
                  clientId,
                  status,
                  startAt: localToIso(startAt),
                  endAt: localToIso(endAt),
                  version: project.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <label className="block text-sm font-medium">Name</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="block text-sm font-medium">Code</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={code} onChange={(e) => setCode(e.target.value)} />
      <label className="block text-sm font-medium">Customer</label>
      <QuickCreateSelect
        entity="client"
        value={clientId}
        onChange={setClientId}
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Status</label>
      <EnumSelect
        value={status}
        options={STATUS_OPTS.map((s) => ({ value: s, label: s }))}
        onSave={(v) => setStatus(v as Project["status"])}
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Start</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
      <label className="block text-sm font-medium">End</label>
      <input type="datetime-local" className="w-full rounded border px-2 py-1" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
    </ModalShell>
  );
}

function MilestoneEditModal({
  milestone,
  projectLabel,
  onClose,
  onSaved,
}: {
  milestone: Milestone;
  projectLabel: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(milestone.name);
  const [startAt, setStartAt] = useState(isoToLocal(milestone.startAt));
  const [endAt, setEndAt] = useState(isoToLocal(milestone.endAt));
  const [orderIndex, setOrderIndex] = useState(String(milestone.orderIndex));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setName(milestone.name);
    setStartAt(isoToLocal(milestone.startAt));
    setEndAt(isoToLocal(milestone.endAt));
    setOrderIndex(String(milestone.orderIndex));
  }, [milestone]);
  return (
    <ModalShell
      title="Edit milestone"
      onClose={onClose}
      footer={
        <div className="mt-4">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !name.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/milestones/" + milestone.id, {
                method: "PATCH",
                body: JSON.stringify({
                  name: name.trim(),
                  startAt: localToIso(startAt),
                  endAt: localToIso(endAt),
                  orderIndex: Number(orderIndex) || 0,
                  version: milestone.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <p className="mb-2 text-sm text-slate-600">Project: {projectLabel}</p>
      <label className="block text-sm font-medium">Name</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="block text-sm font-medium">Start</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
      <label className="block text-sm font-medium">End</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
      <label className="block text-sm font-medium">Order</label>
      <input type="number" className="w-full rounded border px-2 py-1" value={orderIndex} onChange={(e) => setOrderIndex(e.target.value)} />
    </ModalShell>
  );
}

function TaskEditModal({
  task,
  projectLabel,
  orgUsers,
  onClose,
  onSaved,
}: {
  task: Task;
  projectLabel: string;
  orgUsers: OrgUser[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [milestoneId, setMilestoneId] = useState(task.milestoneId);
  const [startAt, setStartAt] = useState(isoToLocal(task.startAt));
  const [estDays, setEstDays] = useState(task.estDays == null ? "" : String(task.estDays));
  const computedEnd = useMemo(() => {
    const iso = formatTaskEndIso(localToIso(startAt), estDays.trim() ? Number(estDays) : null);
    return iso ? isoToLocal(iso) : "";
  }, [startAt, estDays]);
  const [actualHours, setActualHours] = useState(task.actualHours == null ? "" : String(task.actualHours));
  const [percentComplete, setPercentComplete] = useState(String(task.percentComplete));
  const [useDerived, setUseDerived] = useState(task.useDerivedPercent);
  const [status, setStatus] = useState<WorkItemStatus>(task.status);
  const [orderIndex, setOrderIndex] = useState(String(task.orderIndex));
  const [assigneeId, setAssigneeId] = useState(task.assigneeId ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description ?? "");
    setMilestoneId(task.milestoneId);
    setStartAt(isoToLocal(task.startAt));
    setEstDays(task.estDays == null ? "" : String(task.estDays));
    setActualHours(task.actualHours == null ? "" : String(task.actualHours));
    setPercentComplete(String(task.percentComplete));
    setUseDerived(task.useDerivedPercent);
    setStatus(task.status);
    setOrderIndex(String(task.orderIndex));
    setAssigneeId(task.assigneeId ?? "");
  }, [task]);
  return (
    <ModalShell
      title="Edit task"
      onClose={onClose}
      footer={
        <div className="mt-4">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !title.trim() || !milestoneId}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/tasks/" + task.id, {
                method: "PATCH",
                body: JSON.stringify({
                  title: title.trim(),
                  description: description.trim() || null,
                  milestoneId,
                  startAt: localToIso(startAt),
                  estDays: estDays.trim() ? Number(estDays) : null,
                  actualHours: actualHours.trim() ? Number(actualHours) : null,
                  percentComplete: Number(percentComplete) || 0,
                  useDerivedPercent: useDerived,
                  status,
                  orderIndex: Number(orderIndex) || 0,
                  assigneeId: assigneeId || null,
                  version: task.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <p className="mb-2 text-sm text-slate-600">Project: {projectLabel}</p>
      <label className="block text-sm font-medium">Title</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="block text-sm font-medium">Milestone</label>
      <QuickCreateSelect
        entity="milestone"
        value={milestoneId}
        onChange={setMilestoneId}
        filter={{ projectId: task.projectId }}
        defaults={{ projectId: task.projectId }}
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Description</label>
      <textarea className="mb-2 w-full rounded border px-2 py-1" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="block text-sm font-medium">Start</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
      <label className="block text-sm font-medium">End</label>
      <input
        type="datetime-local"
        readOnly
        className="mb-2 w-full rounded border bg-slate-50 px-2 py-1 text-slate-600"
        value={computedEnd}
        tabIndex={-1}
      />
      <p className="mb-2 text-xs text-slate-500">Computed from start date and work days (weekends excluded).</p>
      <label className="block text-sm font-medium">Duration (work days)</label>
      <input type="number" min={0} step={1} className="mb-2 w-full rounded border px-2 py-1" value={estDays} onChange={(e) => setEstDays(e.target.value)} />
      <label className="block text-sm font-medium">Actual hours</label>
      <input type="number" className="mb-2 w-full rounded border px-2 py-1" value={actualHours} onChange={(e) => setActualHours(e.target.value)} />
      <div className="mb-2 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium">Status</label>
          <select
            className="mt-1 w-full rounded border px-2 py-1"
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
            className="mt-1 w-full rounded border px-2 py-1"
            value={percentComplete}
            onChange={(e) => setPercentComplete(e.target.value)}
          />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={useDerived} onChange={(e) => setUseDerived(e.target.checked)} />
        Use derived %
      </label>
      <label className="mt-2 block text-sm font-medium">Order</label>
      <input type="number" className="mb-2 w-full rounded border px-2 py-1" value={orderIndex} onChange={(e) => setOrderIndex(e.target.value)} />
      <label className="block text-sm font-medium">Assignee</label>
      <select className="w-full rounded border px-2 py-1" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
        <option value="">(unassigned)</option>
        {orgUsers.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
    </ModalShell>
  );
}

function formatTodoStatus(status: string): string {
  return formatWorkItemStatus(status);
}

function formatTodoPriority(priority: string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

function TodoEditModal({
  todo,
  taskLabel,
  orgUsers,
  onClose,
  onSaved,
}: {
  todo: Todo;
  taskLabel: string;
  orgUsers: OrgUser[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(todo.title);
  const [description, setDescription] = useState(todo.description ?? "");
  const [status, setStatus] = useState(todo.status);
  const [dueAt, setDueAt] = useState(isoToLocal(todo.dueAt));
  const [priority, setPriority] = useState(todo.priority);
  const [orderIndex, setOrderIndex] = useState(String(todo.orderIndex));
  const [assigneeId, setAssigneeId] = useState(todo.assigneeId ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setTitle(todo.title);
    setDescription(todo.description ?? "");
    setStatus(todo.status);
    setDueAt(isoToLocal(todo.dueAt));
    setPriority(todo.priority);
    setOrderIndex(String(todo.orderIndex));
    setAssigneeId(todo.assigneeId ?? "");
  }, [todo]);
  return (
    <ModalShell
      title="Edit todo"
      onClose={onClose}
      footer={
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !title.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/todos/" + todo.id, {
                method: "PATCH",
                body: JSON.stringify({
                  title: title.trim(),
                  description: description.trim() || null,
                  status,
                  dueAt: localToIso(dueAt),
                  priority,
                  orderIndex: Number(orderIndex) || 0,
                  assigneeId: assigneeId || null,
                  version: todo.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <p className="mb-3 text-sm text-slate-600">Task: {taskLabel}</p>
      <label className="block text-sm font-medium">
        Title <span className="text-red-600">*</span>
      </label>
      <input className="mb-3 w-full rounded border px-2 py-1.5" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="block text-sm font-medium">Description</label>
      <textarea
        className="mb-3 w-full rounded border px-2 py-1.5"
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Additional details..."
      />
      <label className="block text-sm font-medium">Status</label>
      <select
        className="mb-3 w-full rounded border px-2 py-1.5"
        value={status}
        onChange={(e) => setStatus(e.target.value as Todo["status"])}
      >
        {TODO_STATUS.map((s) => (
          <option key={s} value={s}>
            {formatTodoStatus(s)}
          </option>
        ))}
      </select>
      <label className="block text-sm font-medium">Priority</label>
      <select
        className="mb-3 w-full rounded border px-2 py-1.5"
        value={priority}
        onChange={(e) => setPriority(e.target.value as Todo["priority"])}
      >
        {TODO_PRIORITY.map((p) => (
          <option key={p} value={p}>
            {formatTodoPriority(p)}
          </option>
        ))}
      </select>
      <label className="block text-sm font-medium">Due</label>
      <input type="datetime-local" className="mb-3 w-full rounded border px-2 py-1.5" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
      <label className="block text-sm font-medium">Assignee</label>
      <select className="mb-3 w-full rounded border px-2 py-1.5" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
        <option value="">(unassigned)</option>
        {orgUsers.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <label className="block text-sm font-medium">Order</label>
      <input type="number" className="w-full rounded border px-2 py-1.5" value={orderIndex} onChange={(e) => setOrderIndex(e.target.value)} />
    </ModalShell>
  );
}

function TimeEntryEditModal({
  entry,
  taskLabel,
  todoLabel,
  onClose,
  onSaved,
}: {
  entry: TimeEntry;
  taskLabel: string;
  todoLabel: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [startedAt, setStartedAt] = useState(isoToLocal(entry.startedAt));
  const [endedAt, setEndedAt] = useState(isoToLocal(entry.endedAt));
  const [durationMinutes, setDurationMinutes] = useState(entry.durationMinutes == null ? "" : String(entry.durationMinutes));
  const [note, setNote] = useState(entry.note ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setStartedAt(isoToLocal(entry.startedAt));
    setEndedAt(isoToLocal(entry.endedAt));
    setDurationMinutes(entry.durationMinutes == null ? "" : String(entry.durationMinutes));
    setNote(entry.note ?? "");
  }, [entry]);
  return (
    <ModalShell
      title="Edit time entry"
      onClose={onClose}
      footer={
        <div className="mt-4">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving}
            onClick={() => {
              setErr(null);
              setSaving(true);
              const dm = durationMinutes.trim() ? Number(durationMinutes) : null;
              void api("/api/time-entries/" + entry.id, {
                method: "PATCH",
                body: JSON.stringify({
                  startedAt: localToIso(startedAt),
                  endedAt: localToIso(endedAt),
                  durationMinutes: dm,
                  note: note.trim() || null,
                  version: entry.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <p className="mb-2 text-sm text-slate-600">Task: {taskLabel}</p>
      {todoLabel && <p className="mb-2 text-sm text-slate-600">Todo: {todoLabel}</p>}
      <label className="block text-sm font-medium">Started</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
      <label className="block text-sm font-medium">Ended</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={endedAt} onChange={(e) => setEndedAt(e.target.value)} />
      <label className="block text-sm font-medium">Duration (minutes)</label>
      <input type="number" className="mb-2 w-full rounded border px-2 py-1" value={durationMinutes} onChange={(e) => setDurationMinutes(e.target.value)} />
      <label className="block text-sm font-medium">Note</label>
      <textarea className="w-full rounded border px-2 py-1" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
    </ModalShell>
  );
}

function ProcurementEditModal({
  row,
  onClose,
  onSaved,
}: {
  row: Procurement;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [title, setTitle] = useState(row.title);
  const [status, setStatus] = useState(row.status);
  const [supplierId, setSupplierId] = useState(row.supplierId ?? "");
  const [needBy, setNeedBy] = useState(isoToLocal(row.needBy));
  const [sapPo, setSapPo] = useState(row.sapPoNumber ?? "");
  const [fullyReceivedOverride, setFullyReceivedOverride] = useState(
    row.fullyReceivedOverride ?? false,
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setTitle(row.title);
    setStatus(row.status);
    setSupplierId(row.supplierId ?? "");
    setNeedBy(isoToLocal(row.needBy));
    setSapPo(row.sapPoNumber ?? "");
    setFullyReceivedOverride(row.fullyReceivedOverride ?? false);
  }, [row]);
  return (
    <ModalShell
      title="Edit purchasing"
      onClose={onClose}
      footer={
        <div className="mt-4">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !title.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/procurement/" + row.id, {
                method: "PATCH",
                body: JSON.stringify({
                  title: title.trim(),
                  status,
                  supplierId: supplierId || null,
                  needBy: localToIso(needBy),
                  sapPoNumber: sapPo.trim() || null,
                  fullyReceivedOverride,
                  version: row.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <label className="block text-sm font-medium">Title</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="block text-sm font-medium">Supplier</label>
      <QuickCreateSelect
        entity="supplier"
        value={supplierId}
        onChange={setSupplierId}
        allowEmpty
        emptyLabel="(none)"
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Status</label>
      <EnumSelect
        value={status}
        options={PROC_STATUS.map((s) => ({ value: s, label: s }))}
        onSave={(v) => setStatus(v as Procurement["status"])}
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Need by</label>
      <input type="datetime-local" className="mb-2 w-full rounded border px-2 py-1" value={needBy} onChange={(e) => setNeedBy(e.target.value)} />
      <label className="block text-sm font-medium">SAP PO</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={sapPo} onChange={(e) => setSapPo(e.target.value)} />
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={fullyReceivedOverride}
          onChange={(e) => setFullyReceivedOverride(e.target.checked)}
        />
        <span>
          Fully received (order) — closes the PO even if line quantities are incomplete.
        </span>
      </label>
    </ModalShell>
  );
}

function ProcurementLineEditModal({
  line,
  procurementTitle,
  onClose,
  onSaved,
}: {
  line: ProcurementLine;
  procurementTitle: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [projectId, setProjectId] = useState(line.projectId);
  const [partNumber, setPartNumber] = useState(line.partNumber ?? "");
  const [description, setDescription] = useState(line.description);
  const [quantity, setQuantity] = useState(line.quantity);
  const [orderedQty, setOrderedQty] = useState(line.orderedQty ?? "");
  const [unit, setUnit] = useState(line.unit ?? "");
  const [estUnitPrice, setEstUnitPrice] = useState(line.estUnitPrice == null ? "" : String(line.estUnitPrice));
  const [orderIndex, setOrderIndex] = useState(String(line.orderIndex));
  const [receivedQty, setReceivedQty] = useState(String(line.receivedQty));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setProjectId(line.projectId);
    setPartNumber(line.partNumber ?? "");
    setDescription(line.description);
    setQuantity(line.quantity);
    setOrderedQty(line.orderedQty ?? "");
    setUnit(line.unit ?? "");
    setEstUnitPrice(line.estUnitPrice == null ? "" : String(line.estUnitPrice));
    setOrderIndex(String(line.orderIndex));
    setReceivedQty(String(line.receivedQty));
  }, [line]);
  return (
    <ModalShell
      title="Edit purchasing line"
      onClose={onClose}
      footer={
        <div className="mt-4">
          <button
            type="button"
            className="rounded border bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50"
            disabled={saving || !description.trim()}
            onClick={() => {
              setErr(null);
              setSaving(true);
              void api("/api/procurement-lines/" + line.id, {
                method: "PATCH",
                body: JSON.stringify({
                  projectId,
                  partNumber: partNumber.trim() || null,
                  description: description.trim(),
                  quantity: quantity || "1",
                  orderedQty: orderedQty.trim() || null,
                  unit: unit.trim() || null,
                  estUnitPrice: estUnitPrice.trim() ? Number(estUnitPrice) : null,
                  orderIndex: Number(orderIndex) || 0,
                  receivedQty: Math.max(0, Math.trunc(Number(receivedQty) || 0)),
                  version: line.version,
                }),
              })
                .then(onSaved)
                .catch((e: Error) => setErr(e.message))
                .finally(() => setSaving(false));
            }}
          >
            Save
          </button>
        </div>
      }
    >
      {err && <p className="mb-2 text-sm text-red-600">{err}</p>}
      <p className="mb-2 text-sm text-slate-600">Purchasing: {procurementTitle}</p>
      <label className="block text-sm font-medium">Project</label>
      <QuickCreateSelect
        entity="project"
        value={projectId}
        onChange={setProjectId}
        className="mb-2 w-full rounded border px-2 py-1"
      />
      <label className="block text-sm font-medium">Part #</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={partNumber} onChange={(e) => setPartNumber(e.target.value)} />
      <label className="block text-sm font-medium">Description</label>
      <textarea className="mb-2 w-full rounded border px-2 py-1" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      <label className="block text-sm font-medium">Qty (requested)</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      <label className="block text-sm font-medium">Ordered</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={orderedQty} onChange={(e) => setOrderedQty(e.target.value)} placeholder="Optional" />
      <label className="block text-sm font-medium">Unit</label>
      <input className="mb-2 w-full rounded border px-2 py-1" value={unit} onChange={(e) => setUnit(e.target.value)} />
      <label className="block text-sm font-medium">Est unit price</label>
      <input type="number" className="mb-2 w-full rounded border px-2 py-1" value={estUnitPrice} onChange={(e) => setEstUnitPrice(e.target.value)} />
      <label className="block text-sm font-medium">Order</label>
      <input type="number" className="mb-2 w-full rounded border px-2 py-1" value={orderIndex} onChange={(e) => setOrderIndex(e.target.value)} />
      <label className="block text-sm font-medium">Received qty</label>
      <input
        type="number"
        min={0}
        step={1}
        className="w-full rounded border px-2 py-1"
        value={receivedQty}
        onChange={(e) => setReceivedQty(e.target.value)}
      />
    </ModalShell>
  );
}

function InlineText({
  value,
  onSave,
  compact,
  emptyDisplay,
}: {
  value: string;
  onSave: (v: string) => Promise<unknown>;
  compact?: boolean;
  /** Display when empty (default em dash). */
  emptyDisplay?: string;
}) {
  const [v, setV] = useState(value);
  const [edit, setEdit] = useState(false);
  useEffect(() => setV(value), [value]);
  const empty = emptyDisplay ?? "—";
  const btnClass = compact
    ? "w-14 max-w-[4.5rem] tabular-nums text-left hover:bg-slate-50 rounded px-0.5"
    : "w-full text-left hover:bg-slate-50 rounded px-0.5";
  const inputClass = compact
    ? "w-14 max-w-[4.5rem] tabular-nums rounded border px-1.5 py-0.5 text-sm"
    : "w-full rounded border px-2 py-1";
  if (!edit) {
    return (
      <button
        type="button"
        className={btnClass}
        onClick={() => {
          setV(value);
          setEdit(true);
        }}
      >
        {value.trim() ? value : empty || "\u00a0"}
      </button>
    );
  }
  return (
    <input
      className={inputClass}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        setEdit(false);
        if (v !== value) void onSave(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      autoFocus
    />
  );
}

function InlineSelect({
  value,
  options,
  onSave,
}: {
  value: string;
  options: { value: string; label: string }[];
  onSave: (v: string) => Promise<unknown>;
}) {
  return (
    <select className="w-full rounded border px-2 py-1" value={value} onChange={(e) => void onSave(e.target.value)}>
      {options.map((o) => (
        <option key={`${o.value}-${o.label}`} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function InlineCheckbox({ value, onSave }: { value: boolean; onSave: (v: boolean) => Promise<unknown> }) {
  return <input type="checkbox" checked={value} onChange={(e) => void onSave(e.target.checked)} />;
}

function InlineDateTime({ value, onSave }: { value: string | null; onSave: (v: string | null) => Promise<unknown> }) {
  const [v, setV] = useState(isoToLocal(value));
  useEffect(() => setV(isoToLocal(value)), [value]);
  return (
    <input
      type="datetime-local"
      className="w-full rounded border px-2 py-1"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const next = localToIso(v);
        const cur = localToIso(isoToLocal(value));
        if (next !== cur) void onSave(next);
      }}
    />
  );
}

function InlineNumber({
  value,
  onSave,
  min,
  max,
  integer,
  compact,
}: {
  value: number;
  onSave: (v: number) => Promise<unknown>;
  min?: number;
  max?: number;
  integer?: boolean;
  compact?: boolean;
}) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  return (
    <input
      type="number"
      className={
        compact
          ? "w-14 max-w-[4.5rem] tabular-nums rounded border px-1.5 py-0.5 text-sm"
          : "w-24 rounded border px-2 py-1"
      }
      value={v}
      min={min}
      max={max}
      step={integer ? 1 : undefined}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        let n = Number(v);
        if (!Number.isFinite(n)) {
          setV(String(value));
          return;
        }
        if (integer) n = Math.trunc(n);
        if (min !== undefined && n < min) n = min;
        if (max !== undefined && n > max) n = max;
        if (n !== value) void onSave(n);
        else setV(String(value));
      }}
    />
  );
}

function InlineNumberNullable({
  value,
  onSave,
  int,
}: {
  value: number | null;
  onSave: (v: number | null) => Promise<unknown>;
  int?: boolean;
}) {
  const [v, setV] = useState(value == null ? "" : String(value));
  useEffect(() => setV(value == null ? "" : String(value)), [value]);
  return (
    <input
      type="number"
      step={int ? 1 : undefined}
      className="w-24 rounded border px-2 py-1"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const n = v.trim() ? Number(v) : null;
        if (n === null && value !== null) void onSave(null);
        else if (n !== null && Number.isFinite(n) && n !== value) void onSave(n);
        else setV(value == null ? "" : String(value));
      }}
    />
  );
}
