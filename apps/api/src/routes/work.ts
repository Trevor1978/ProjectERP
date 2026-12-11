import { Hono } from "hono";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import {
  db,
  user as userTable,
  client,
  supplier,
  project,
  projectMember,
  milestone,
  task,
  taskDependency,
  todo,
  asset,
  documentLink,
} from "@project-erp/db";
import {
  executeDeleteClient,
  executeDeleteMilestone,
  executeDeleteProject,
  executeDeleteSupplier,
  executeDeleteTask,
  executeDeleteTodo,
  previewDeleteClient,
  previewDeleteMilestone,
  previewDeleteProject,
  previewDeleteSupplier,
  previewDeleteTask,
  previewDeleteTodo,
} from "../lib/deleteResource.js";
import {
  clientCreate,
  clientPatch,
  supplierCreate,
  supplierPatch,
  projectCreate,
  projectPatch,
  milestoneCreate,
  milestonePatch,
  taskCreate,
  taskPatch,
  todoCreate,
  todoPatch,
  projectMemberAdd,
  taskDependencyCreate,
  documentLinkCreate,
  documentLinkPatch,
} from "@project-erp/validators";
import { requireAuth, type AuthUser } from "../lib/session.js";
import { enforceServiceWorkScopes } from "../lib/serviceTokenMiddleware.js";
import { requireProject } from "../lib/projectAccess.js";
import { writeAudit } from "../lib/audit.js";
import { syncTaskPercentFromTodos } from "../lib/deriveTaskPercent.js";
import { resolveTaskWriteState } from "../lib/taskStatus.js";
import { resolveTaskEndAt } from "../lib/workDays.js";
import { listOutstandingWorkForAsset } from "../lib/assetOutstandingWork.js";
import { requireOrgAsset } from "../lib/workAsset.js";

const app = new Hono();

app.use("/*", requireAuth, enforceServiceWorkScopes);

async function visibleProjectIds(a: AuthUser): Promise<string[]> {
  if (a.accountKind === "service" || a.globalRole === "org_admin") {
    const prows = await db
      .select({ id: project.id })
      .from(project)
      .where(eq(project.organizationId, a.organizationId));
    return prows.map((p) => p.id);
  }
  const mem = await db
    .select({ projectId: projectMember.projectId })
    .from(projectMember)
    .where(eq(projectMember.userId, a.id));
  return mem.map((m) => m.projectId);
}

app.get("/projects", async (c) => {
  const a = c.get("auth") as AuthUser;
  if (a.accountKind === "service" || a.globalRole === "org_admin") {
    const prows = await db
      .select()
      .from(project)
      .where(eq(project.organizationId, a.organizationId));
    return c.json({ projects: prows });
  }
  const mem = await db
    .select({ projectId: projectMember.projectId })
    .from(projectMember)
    .where(eq(projectMember.userId, a.id));
  if (mem.length === 0) return c.json({ projects: [] });
  const ids = mem.map((m) => m.projectId);
  const prows = await db
    .select()
    .from(project)
    .where(
      and(
        eq(project.organizationId, a.organizationId),
        inArray(project.id, ids),
      ),
    );
  return c.json({ projects: prows });
});

/** Org user directory for automation tokens — id, name, email only (no credentials or roles). */
export const WORK_TOKEN_USER_FIELDS = ["id", "name", "email"] as const;

app.get("/work/users", async (c) => {
  const a = c.get("auth") as AuthUser;
  const rows = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
    })
    .from(userTable)
    .where(
      and(
        eq(userTable.organizationId, a.organizationId),
        ne(userTable.accountKind, "service"),
      ),
    )
    .orderBy(asc(userTable.name));
  return c.json({ users: rows });
});

app.get("/clients", async (c) => {
  const a = c.get("auth") as AuthUser;
  // All org members need the client list to create projects
  const rows = await db
    .select()
    .from(client)
    .where(eq(client.organizationId, a.organizationId))
    .orderBy(desc(client.updatedAt));
  return c.json({ clients: rows });
});

app.get("/milestones", async (c) => {
  const a = c.get("auth") as AuthUser;
  const projectId = c.req.query("projectId");
  if (projectId) {
    const pr = await requireProject(a, projectId);
    if ("error" in pr) {
      return c.json({ error: pr.error }, pr.status);
    }
    const rows = await db
      .select()
      .from(milestone)
      .where(eq(milestone.projectId, projectId))
      .orderBy(asc(milestone.orderIndex), asc(milestone.createdAt));
    return c.json({ milestones: rows });
  }
  const pids = await visibleProjectIds(a);
  if (pids.length === 0) {
    return c.json({ milestones: [] });
  }
  const rows = await db
    .select()
    .from(milestone)
    .where(inArray(milestone.projectId, pids))
    .orderBy(asc(milestone.projectId), asc(milestone.orderIndex), asc(milestone.createdAt));
  return c.json({ milestones: rows });
});

app.get("/tasks", async (c) => {
  const a = c.get("auth") as AuthUser;
  const projectId = c.req.query("projectId");
  if (projectId) {
    const pr = await requireProject(a, projectId);
    if ("error" in pr) {
      return c.json({ error: pr.error }, pr.status);
    }
    const rows = await db
      .select()
      .from(task)
      .where(eq(task.projectId, projectId))
      .orderBy(asc(task.orderIndex), asc(task.createdAt));
    return c.json({ tasks: rows });
  }
  const pids = await visibleProjectIds(a);
  if (pids.length === 0) {
    return c.json({ tasks: [] });
  }
  const rows = await db
    .select()
    .from(task)
    .where(inArray(task.projectId, pids))
    .orderBy(asc(task.projectId), asc(task.orderIndex), asc(task.createdAt));
  return c.json({ tasks: rows });
});

app.get("/todos", async (c) => {
  const a = c.get("auth") as AuthUser;
  const projectId = c.req.query("projectId");
  if (projectId) {
    const pr = await requireProject(a, projectId);
    if ("error" in pr) {
      return c.json({ error: pr.error }, pr.status);
    }
    const tks = await db
      .select({ id: task.id })
      .from(task)
      .where(eq(task.projectId, projectId));
    const tids = tks.map((t) => t.id);
    if (tids.length === 0) {
      return c.json({ todos: [] });
    }
    const rows = await db
      .select()
      .from(todo)
      .where(inArray(todo.taskId, tids))
      .orderBy(asc(todo.orderIndex), asc(todo.createdAt));
    return c.json({ todos: rows });
  }
  const pids = await visibleProjectIds(a);
  if (pids.length === 0) {
    return c.json({ todos: [] });
  }
  const tks = await db
    .select({ id: task.id })
    .from(task)
    .where(inArray(task.projectId, pids));
  const tids = tks.map((t) => t.id);
  if (tids.length === 0) {
    return c.json({ todos: [] });
  }
  const rows = await db
    .select()
    .from(todo)
    .where(inArray(todo.taskId, tids))
    .orderBy(asc(todo.orderIndex), asc(todo.createdAt));
  return c.json({ todos: rows });
});

/** Minimal machine list for linking work items (service tokens: id + name only). */
app.get("/machines", async (c) => {
  const a = c.get("auth") as AuthUser;
  const rows = await db
    .select({ id: asset.id, name: asset.name })
    .from(asset)
    .where(eq(asset.organizationId, a.organizationId))
    .orderBy(asc(asset.name));
  return c.json({ machines: rows });
});

app.get("/assets/:assetId/outstanding-work", async (c) => {
  const a = c.get("auth") as AuthUser;
  const assetId = c.req.param("assetId");
  const ok = await requireOrgAsset(a, assetId);
  if (!ok.ok) {
    return c.json({ error: ok.error }, ok.status);
  }
  const pids = await visibleProjectIds(a);
  const work = await listOutstandingWorkForAsset(
    a.organizationId,
    assetId,
    pids,
  );
  return c.json(work);
});

app.get("/waiting-on", async (c) => {
  const a = c.get("auth") as AuthUser;
  const who = c.req.query("who");
  if (!who) {
    return c.json({ error: "Missing 'who' query parameter" }, 400);
  }
  
  const pids = await visibleProjectIds(a);
  if (pids.length === 0) {
    return c.json({ todos: [] });
  }
  
  // Find all open todos waiting on this person (case-insensitive)
  const rows = await db
    .select({
      todoId: todo.id,
      todoTitle: todo.title,
      todoDueAt: todo.dueAt,
      todoPriority: todo.priority,
      todoStatus: todo.status,
      todoWaitingOn: todo.waitingOn,
      taskId: task.id,
      taskTitle: task.title,
      projectId: project.id,
      projectName: project.name,
    })
    .from(todo)
    .innerJoin(task, eq(todo.taskId, task.id))
    .innerJoin(project, eq(task.projectId, project.id))
    .where(
      and(
        inArray(project.id, pids),
        sql`lower(${todo.waitingOn}) = lower(${who})`,
        sql`${todo.status} NOT IN ('done', 'cancelled')`,
      ),
    )
    .orderBy(asc(project.name), asc(task.title), asc(todo.dueAt));
  
  return c.json({ todos: rows });
});

app.get("/dashboard", async (c) => {
  const a = c.get("auth") as AuthUser;
  const pids = await visibleProjectIds(a);
  
  if (pids.length === 0) {
    return c.json({
      waitingOnTrevor: [],
      projects: { project: {}, proposal: {} },
      upcoming: [],
      ownerBotCounts: {},
    });
  }

  // (a) Waiting on Trevor - open todos where waiting_on = 'Trevor' (case-insensitive)
  const waitingOnTrevorRows = await db
    .select({
      todoId: todo.id,
      todoTitle: todo.title,
      todoDueAt: todo.dueAt,
      todoPriority: todo.priority,
      todoStatus: todo.status,
      taskTitle: task.title,
      projectId: project.id,
      projectName: project.name,
    })
    .from(todo)
    .innerJoin(task, eq(todo.taskId, task.id))
    .innerJoin(project, eq(task.projectId, project.id))
    .where(
      and(
        inArray(project.id, pids),
        sql`lower(${todo.waitingOn}) = lower('trevor')`,
        sql`${todo.status} NOT IN ('done', 'cancelled')`,
      ),
    )
    .orderBy(asc(project.name), asc(todo.dueAt));

  // Group waiting on Trevor by project
  const waitingByProject = waitingOnTrevorRows.reduce((acc, row) => {
    if (!acc[row.projectId]) {
      acc[row.projectId] = {
        projectId: row.projectId,
        projectName: row.projectName,
        todos: [],
      };
    }
    acc[row.projectId]!.todos.push({
      todoId: row.todoId,
      todoTitle: row.todoTitle,
      todoDueAt: row.todoDueAt,
      todoPriority: row.todoPriority,
      todoStatus: row.todoStatus,
      taskTitle: row.taskTitle,
    });
    return acc;
  }, {} as Record<string, { projectId: string; projectName: string; todos: any[] }>);

  // (b) Projects grouped by kind and status
  const projects = await db
    .select()
    .from(project)
    .where(inArray(project.id, pids))
    .orderBy(asc(project.name));

  // Get open todo counts per project
  const todoCountsRaw = await db
    .select({
      projectId: task.projectId,
      count: sql<number>`count(${todo.id})::int`,
    })
    .from(todo)
    .innerJoin(task, eq(todo.taskId, task.id))
    .where(
      and(
        inArray(task.projectId, pids),
        sql`${todo.status} NOT IN ('done', 'cancelled')`,
      ),
    )
    .groupBy(task.projectId);

  const todoCounts = new Map(todoCountsRaw.map((r) => [r.projectId, r.count]));

  // Get nearest due dates per project (from open todos)
  const nearestDueDatesRaw = await db
    .select({
      projectId: task.projectId,
      nearestDue: sql<string>`min(${todo.dueAt})`,
    })
    .from(todo)
    .innerJoin(task, eq(todo.taskId, task.id))
    .where(
      and(
        inArray(task.projectId, pids),
        sql`${todo.status} NOT IN ('done', 'cancelled')`,
        sql`${todo.dueAt} IS NOT NULL`,
      ),
    )
    .groupBy(task.projectId);

  const nearestDueDates = new Map(nearestDueDatesRaw.map((r) => [r.projectId, r.nearestDue]));

  // Get document links for all projects
  const docLinks = await db
    .select()
    .from(documentLink)
    .where(inArray(documentLink.projectId, pids))
    .orderBy(asc(documentLink.createdAt));

  const docsByProject = docLinks.reduce((acc, doc) => {
    if (!acc[doc.projectId]) acc[doc.projectId] = [];
    acc[doc.projectId]!.push({
      label: doc.label,
      url: doc.url,
      kind: doc.kind,
    });
    return acc;
  }, {} as Record<string, { label: string; url: string; kind: string }[]>);

  // Group projects by kind and status
  const projectsByKindAndStatus = projects.reduce((acc, p) => {
    if (!acc[p.kind]) acc[p.kind] = {};
    if (!acc[p.kind]![p.status]) acc[p.kind]![p.status] = [];
    acc[p.kind]![p.status]!.push({
      id: p.id,
      name: p.name,
      ownerBot: p.ownerBot,
      supportBots: p.supportBots,
      openTodoCount: todoCounts.get(p.id) ?? 0,
      nearestDueAt: nearestDueDates.get(p.id) ?? null,
      documentLinks: docsByProject[p.id] ?? [],
    });
    return acc;
  }, {} as Record<string, Record<string, any[]>>);

  // (c) Upcoming - todos and tasks due in next 14 days + overdue
  const now = new Date();
  const fourteenDaysFromNow = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const upcomingTodos = await db
    .select({
      type: sql<string>`'todo'`,
      id: todo.id,
      title: todo.title,
      dueAt: todo.dueAt,
      projectId: project.id,
      projectName: project.name,
      taskTitle: task.title,
      priority: todo.priority,
      version: todo.version,
    })
    .from(todo)
    .innerJoin(task, eq(todo.taskId, task.id))
    .innerJoin(project, eq(task.projectId, project.id))
    .where(
      and(
        inArray(project.id, pids),
        sql`${todo.status} NOT IN ('done', 'cancelled')`,
        sql`${todo.dueAt} IS NOT NULL`,
        sql`${todo.dueAt} <= ${fourteenDaysFromNow.toISOString()}`,
      ),
    );

  const upcomingTasks = await db
    .select({
      type: sql<string>`'task'`,
      id: task.id,
      title: task.title,
      dueAt: task.endAt,
      projectId: project.id,
      projectName: project.name,
      taskTitle: sql<string>`null`,
      priority: sql<string>`null`,
      version: task.version,
    })
    .from(task)
    .innerJoin(project, eq(task.projectId, project.id))
    .where(
      and(
        inArray(project.id, pids),
        sql`${task.percentComplete} < 100`,
        sql`${task.status} NOT IN ('done', 'cancelled')`,
        sql`${task.endAt} IS NOT NULL`,
        sql`${task.endAt} <= ${fourteenDaysFromNow.toISOString()}`,
      ),
    );

  const upcoming = [...upcomingTodos, ...upcomingTasks].sort((a, b) => {
    const aDate = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const bDate = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    return aDate - bDate;
  });

  // (d) Counts by owner bot
  const ownerBotCounts = projects.reduce((acc, p) => {
    const bot = p.ownerBot || '(none)';
    acc[bot] = (acc[bot] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return c.json({
    waitingOnTrevor: Object.values(waitingByProject),
    projects: projectsByKindAndStatus,
    upcoming,
    ownerBotCounts,
  });
});

app.post("/clients", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = clientCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  if (p.data.organizationId !== a.organizationId) {
    return c.json({ error: "Forbidden" }, 403);
  }
  if (a.globalRole !== "org_admin") {
    return c.json({ error: "Forbidden" }, 403);
  }
  const [row] = await db
    .insert(client)
    .values({ name: p.data.name, code: p.data.code, organizationId: a.organizationId })
    .returning();
  if (!row) {
    return c.json({ error: "Failed" }, 500);
  }
  await writeAudit(a, "client.create", "client", row.id, { name: row.name }, row.name);
  return c.json({ client: row });
});

app.patch("/clients/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  if (a.globalRole !== "org_admin") {
    return c.json({ error: "Forbidden" }, 403);
  }
  const id = c.req.param("id");
  const p = clientPatch.safeParse({ ...(await c.req.json()), id });
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db
    .select()
    .from(client)
    .where(and(eq(client.id, id), eq(client.organizationId, a.organizationId)));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const [u] = await db
    .update(client)
    .set({
      name: p.data.name ?? cur[0]!.name,
      code: p.data.code ?? cur[0]!.code,
      version: (cur[0]!.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(client.id, id))
    .returning();
  await writeAudit(a, "client.update", "client", id, p.data, u.name);
  return c.json({ client: u });
});

app.get("/suppliers", async (c) => {
  const a = c.get("auth") as AuthUser;
  const rows = await db
    .select()
    .from(supplier)
    .where(eq(supplier.organizationId, a.organizationId))
    .orderBy(desc(supplier.updatedAt));
  return c.json({ suppliers: rows });
});

app.post("/suppliers", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = supplierCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  if (p.data.organizationId !== a.organizationId) {
    return c.json({ error: "Forbidden" }, 403);
  }
  if (a.globalRole !== "org_admin") {
    return c.json({ error: "Forbidden" }, 403);
  }
  const [row] = await db
    .insert(supplier)
    .values({
      name: p.data.name,
      code: p.data.code,
      notes: p.data.notes ?? null,
      organizationId: a.organizationId,
    })
    .returning();
  if (!row) {
    return c.json({ error: "Failed" }, 500);
  }
  await writeAudit(a, "supplier.create", "supplier", row.id, { name: row.name }, row.name);
  return c.json({ supplier: row });
});

app.patch("/suppliers/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  if (a.globalRole !== "org_admin") {
    return c.json({ error: "Forbidden" }, 403);
  }
  const id = c.req.param("id");
  const p = supplierPatch.safeParse({ ...(await c.req.json()), id });
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db
    .select()
    .from(supplier)
    .where(and(eq(supplier.id, id), eq(supplier.organizationId, a.organizationId)));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const [u] = await db
    .update(supplier)
    .set({
      name: p.data.name ?? cur[0]!.name,
      code: p.data.code === undefined ? cur[0]!.code : p.data.code,
      notes: p.data.notes === undefined ? cur[0]!.notes : p.data.notes,
      version: (cur[0]!.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(supplier.id, id))
    .returning();
  await writeAudit(a, "supplier.update", "supplier", id, p.data, u.name);
  return c.json({ supplier: u });
});

app.post("/projects", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = projectCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  if (p.data.organizationId !== a.organizationId) {
    return c.json({ error: "Forbidden" }, 403);
  }
  
  let clientId = p.data.clientId;
  
  // For proposals without a client, use or create the internal client
  if (!clientId && p.data.kind === "proposal") {
    const internal = await db
      .select()
      .from(client)
      .where(
        and(
          eq(client.organizationId, a.organizationId),
          eq(client.name, "Internal / Proposals"),
        ),
      );
    if (internal.length === 0) {
      // Create internal client on the fly
      const [newInternal] = await db
        .insert(client)
        .values({
          organizationId: a.organizationId,
          name: "Internal / Proposals",
          code: "INTERNAL",
        })
        .returning();
      clientId = newInternal!.id;
    } else {
      clientId = internal[0]!.id;
    }
  }
  
  // For regular projects, clientId is required
  if (!clientId) {
    return c.json({ error: "clientId required for projects" }, 400);
  }
  
  const cl = await db
    .select()
    .from(client)
    .where(
      and(
        eq(client.id, clientId),
        eq(client.organizationId, a.organizationId),
      ),
    );
  if (cl.length === 0) {
    return c.json({ error: "Client not found" }, 404);
  }
  const [prow] = await db
    .insert(project)
    .values({
      organizationId: a.organizationId,
      clientId,
      name: p.data.name,
      code: p.data.code,
      status: p.data.status,
      kind: p.data.kind,
      ownerBot: p.data.ownerBot,
      supportBots: p.data.supportBots,
      startAt: p.data.startAt,
      endAt: p.data.endAt,
      createdById: a.id,
    })
    .returning();
  if (!prow) {
    return c.json({ error: "Failed" }, 500);
  }
  await db.insert(projectMember).values({
    projectId: prow.id,
    userId: a.id,
    role: "admin",
  });
  await writeAudit(a, "project.create", "project", prow.id, { name: prow.name }, prow.name);
  return c.json({ project: prow });
});

app.get("/projects/:projectId", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  return c.json({ project: pr });
});

app.patch("/projects/:projectId", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const p = projectPatch.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  if (p.data.version !== undefined && p.data.version !== pr.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const m = await db
    .select()
    .from(projectMember)
    .where(
      and(eq(projectMember.projectId, id), eq(projectMember.userId, a.id)),
    );
  const canEdit =
    a.accountKind === "service" ||
    a.globalRole === "org_admin" ||
    m[0]?.role === "pm" ||
    m[0]?.role === "admin";
  if (!canEdit) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const [u] = await db
    .update(project)
    .set({
      name: p.data.name ?? pr.name,
      code: p.data.code === undefined ? pr.code : p.data.code,
      clientId: p.data.clientId ?? pr.clientId,
      status: p.data.status ?? pr.status,
      kind: p.data.kind ?? pr.kind,
      ownerBot: p.data.ownerBot === undefined ? pr.ownerBot : p.data.ownerBot,
      supportBots: p.data.supportBots === undefined ? pr.supportBots : p.data.supportBots,
      startAt: p.data.startAt === undefined ? pr.startAt : p.data.startAt,
      endAt: p.data.endAt === undefined ? pr.endAt : p.data.endAt,
      version: (pr.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(project.id, id))
    .returning();
  await writeAudit(a, "project.update", "project", id, p.data, u.name);
  return c.json({ project: u });
});

app.get("/projects/:projectId/schedule", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const m = await db
    .select()
    .from(milestone)
    .where(eq(milestone.projectId, id))
    .orderBy(asc(milestone.orderIndex), asc(milestone.createdAt));
  const tks = await db
    .select()
    .from(task)
    .where(eq(task.projectId, id))
    .orderBy(asc(task.orderIndex), asc(task.createdAt));
  const tids = tks.map((t) => t.id);
  const deps = tids.length
    ? await db
        .select()
        .from(taskDependency)
        .where(inArray(taskDependency.taskId, tids))
    : [];
  const tds = tids.length
    ? await db.select().from(todo).where(inArray(todo.taskId, tids))
    : [];
  const mship = await db
    .select()
    .from(projectMember)
    .where(
      and(eq(projectMember.projectId, id), eq(projectMember.userId, a.id)),
    );
  const canEditProject =
    a.accountKind === "service" ||
    a.globalRole === "org_admin" ||
    mship[0]?.role === "pm" ||
    mship[0]?.role === "admin";
  return c.json({
    project: pr,
    milestones: m,
    tasks: tks,
    taskDependencies: deps,
    todos: tds,
    canEditProject,
  });
});

app.get("/projects/:projectId/members", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const m = await db
    .select()
    .from(projectMember)
    .where(eq(projectMember.projectId, id));
  return c.json({ members: m });
});

app.post("/projects/:projectId/members", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (a.accountKind !== "service" && a.globalRole !== "org_admin") {
    const m = await db
      .select()
      .from(projectMember)
      .where(
        and(eq(projectMember.projectId, id), eq(projectMember.userId, a.id)),
      );
    if (m[0]?.role !== "pm" && m[0]?.role !== "admin") {
      return c.json({ error: "Forbidden" }, 403);
    }
  }
  const p = projectMemberAdd.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const u2 = await db
    .select()
    .from(userTable)
    .where(
      and(
        eq(userTable.id, p.data.userId),
        eq(userTable.organizationId, a.organizationId),
      ),
    );
  if (u2.length === 0) {
    return c.json({ error: "User not in org" }, 400);
  }
  const [row] = await db
    .insert(projectMember)
    .values({ projectId: id, userId: p.data.userId, role: p.data.role })
    .onConflictDoNothing({
      target: [projectMember.projectId, projectMember.userId],
    })
    .returning();
  if (!row) {
    return c.json({ error: "Member already on project" }, 409);
  }
  
  await writeAudit(a, "create", "project_member", row.id, {
    userId: { after: row.userId },
    role: { after: row.role },
  }, u2[0]!.name || u2[0]!.email || "Project Member");
  
  return c.json({ member: row });
});

app.delete("/projects/:projectId/members/:memberId", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const memberId = c.req.param("memberId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (a.accountKind !== "service" && a.globalRole !== "org_admin") {
    const me = await db
      .select()
      .from(projectMember)
      .where(
        and(eq(projectMember.projectId, id), eq(projectMember.userId, a.id)),
      );
    if (me.length === 0 || (me[0]!.role !== "pm" && me[0]!.role !== "admin")) {
      return c.json({ error: "Forbidden" }, 403);
    }
  }
  const cur = await db
    .select()
    .from(projectMember)
    .where(and(eq(projectMember.id, memberId), eq(projectMember.projectId, id)));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  
  await writeAudit(a, "delete", "project_member", memberId, {
    userId: { before: cur[0]!.userId },
    role: { before: cur[0]!.role },
  }, "Project Member");
  
  await db.delete(projectMember).where(eq(projectMember.id, memberId));
  return c.json({ ok: true });
});

app.post("/milestones", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = milestoneCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const pr = await requireProject(a, p.data.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const [m] = await db
    .insert(milestone)
    .values({
      projectId: p.data.projectId,
      name: p.data.name,
      startAt: p.data.startAt,
      endAt: p.data.endAt,
      orderIndex: p.data.orderIndex,
    })
    .returning();
  await writeAudit(
    a,
    "milestone.create",
    "milestone",
    m?.id ?? "",
    { name: p.data.name },
    p.data.name,
  );
  return c.json({ milestone: m });
});

app.patch("/milestones/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = milestonePatch.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db.select().from(milestone).where(eq(milestone.id, id));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, cur[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const before = cur[0]!;
  const [m] = await db
    .update(milestone)
    .set({
      name: p.data.name ?? before.name,
      startAt:
        p.data.startAt === undefined ? before.startAt : p.data.startAt,
      endAt: p.data.endAt === undefined ? before.endAt : p.data.endAt,
      orderIndex: p.data.orderIndex ?? before.orderIndex,
      version: (before.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(milestone.id, id))
    .returning();
  
  const diff: Record<string, unknown> = {};
  if (p.data.name !== undefined && p.data.name !== before.name) {
    diff.name = { before: before.name, after: p.data.name };
  }
  if (p.data.startAt !== undefined && p.data.startAt !== before.startAt) {
    diff.startAt = { before: before.startAt, after: p.data.startAt };
  }
  if (p.data.endAt !== undefined && p.data.endAt !== before.endAt) {
    diff.endAt = { before: before.endAt, after: p.data.endAt };
  }
  if (p.data.orderIndex !== undefined && p.data.orderIndex !== before.orderIndex) {
    diff.orderIndex = { before: before.orderIndex, after: p.data.orderIndex };
  }
  
  if (Object.keys(diff).length > 0) {
    await writeAudit(a, "update", "milestone", id, diff, m.name);
  }
  
  return c.json({ milestone: m });
});

app.post("/tasks", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = taskCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const m = await db
    .select()
    .from(milestone)
    .where(eq(milestone.id, p.data.milestoneId));
  if (m.length === 0) {
    return c.json({ error: "Milestone not found" }, 404);
  }
  const pr = await requireProject(a, m[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (m[0]!.projectId !== p.data.projectId) {
    return c.json({ error: "Milestone not in project" }, 400);
  }
  if (p.data.assetId) {
    const assetOk = await requireOrgAsset(a, p.data.assetId);
    if (!assetOk.ok) {
      return c.json({ error: assetOk.error }, assetOk.status);
    }
  }
  const startAt = p.data.startAt ?? null;
  const estDays = p.data.estDays ?? null;
  const endAt = resolveTaskEndAt(startAt, estDays);
  const writeState = resolveTaskWriteState(
    {
      status: p.data.status,
      percentComplete: p.data.percentComplete,
      useDerivedPercent: p.data.useDerivedPercent,
    },
    {
      status: "backlog",
      percentComplete: p.data.percentComplete,
      useDerivedPercent: p.data.useDerivedPercent,
    },
  );

  const [t] = await db
    .insert(task)
    .values({
      projectId: p.data.projectId,
      milestoneId: p.data.milestoneId,
      title: p.data.title,
      description: p.data.description,
      startAt,
      endAt,
      estDays,
      percentComplete: writeState.percentComplete,
      useDerivedPercent: writeState.useDerivedPercent,
      status: writeState.status,
      orderIndex: p.data.orderIndex,
      assigneeId: p.data.assigneeId ?? null,
      assetId: p.data.assetId ?? null,
    })
    .returning();
  if (p.data.useDerivedPercent) {
    await syncTaskPercentFromTodos(t!.id);
  }
  await writeAudit(
    a,
    "task.create",
    "task",
    t?.id ?? "",
    { title: t?.title },
    t?.title,
  );
  return c.json({ task: t });
});

app.patch("/tasks/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = taskPatch.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db.select().from(task).where(eq(task.id, id));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, cur[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const mId = p.data.milestoneId ?? cur[0]!.milestoneId;
  if (p.data.milestoneId) {
    const ms = await db
      .select()
      .from(milestone)
      .where(eq(milestone.id, mId));
    if (ms.length === 0 || ms[0]!.projectId !== cur[0]!.projectId) {
      return c.json({ error: "Milestone not in project" }, 400);
    }
  }
  if (p.data.assetId) {
    const assetOk = await requireOrgAsset(a, p.data.assetId);
    if (!assetOk.ok) {
      return c.json({ error: assetOk.error }, assetOk.status);
    }
  }
  const startAt =
    p.data.startAt === undefined ? cur[0]!.startAt : p.data.startAt;
  const estDays =
    p.data.estDays === undefined ? cur[0]!.estDays : p.data.estDays;
  const endAt = resolveTaskEndAt(startAt, estDays);
  const before = cur[0]!;
  const writeState = resolveTaskWriteState(
    {
      status: p.data.status,
      percentComplete: p.data.percentComplete,
      useDerivedPercent: p.data.useDerivedPercent,
    },
    {
      status: before.status,
      percentComplete: before.percentComplete,
      useDerivedPercent: before.useDerivedPercent,
    },
  );

  const [t] = await db
    .update(task)
    .set({
      milestoneId: mId,
      title: p.data.title ?? before.title,
      description:
        p.data.description === undefined
          ? before.description
          : p.data.description,
      startAt,
      endAt,
      estDays,
      actualHours:
        p.data.actualHours === undefined
          ? before.actualHours
          : p.data.actualHours,
      percentComplete: writeState.percentComplete,
      useDerivedPercent: writeState.useDerivedPercent,
      status: writeState.status,
      orderIndex: p.data.orderIndex ?? before.orderIndex,
      assigneeId:
        p.data.assigneeId === undefined
          ? before.assigneeId
          : p.data.assigneeId,
      assetId:
        p.data.assetId === undefined ? before.assetId : p.data.assetId,
      version: (before.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(task.id, id))
    .returning();
  if (t?.useDerivedPercent) {
    await syncTaskPercentFromTodos(id);
  }

  const diff: Record<string, unknown> = {};
  if (p.data.milestoneId !== undefined && p.data.milestoneId !== before.milestoneId) {
    diff.milestoneId = { before: before.milestoneId, after: p.data.milestoneId };
  }
  if (p.data.title !== undefined && p.data.title !== before.title) {
    diff.title = { before: before.title, after: p.data.title };
  }
  if (p.data.description !== undefined && p.data.description !== before.description) {
    diff.description = { before: before.description, after: p.data.description };
  }
  if (p.data.startAt !== undefined && p.data.startAt !== before.startAt) {
    diff.startAt = { before: before.startAt, after: p.data.startAt };
  }
  if (p.data.estDays !== undefined && p.data.estDays !== before.estDays) {
    diff.estDays = { before: before.estDays, after: p.data.estDays };
  }
  if (p.data.actualHours !== undefined && p.data.actualHours !== before.actualHours) {
    diff.actualHours = { before: before.actualHours, after: p.data.actualHours };
  }
  if (writeState.percentComplete !== before.percentComplete) {
    diff.percentComplete = {
      before: before.percentComplete,
      after: writeState.percentComplete,
    };
  }
  if (writeState.useDerivedPercent !== before.useDerivedPercent) {
    diff.useDerivedPercent = {
      before: before.useDerivedPercent,
      after: writeState.useDerivedPercent,
    };
  }
  if (writeState.status !== before.status) {
    diff.status = { before: before.status, after: writeState.status };
  }
  if (p.data.orderIndex !== undefined && p.data.orderIndex !== before.orderIndex) {
    diff.orderIndex = { before: before.orderIndex, after: p.data.orderIndex };
  }
  if (p.data.assigneeId !== undefined && p.data.assigneeId !== before.assigneeId) {
    diff.assigneeId = { before: before.assigneeId, after: p.data.assigneeId };
  }
  if (p.data.assetId !== undefined && p.data.assetId !== before.assetId) {
    diff.assetId = { before: before.assetId, after: p.data.assetId };
  }
  
  if (Object.keys(diff).length > 0) {
    await writeAudit(a, "update", "task", id, diff, t.title);
  }
  
  return c.json({ task: t });
});

app.post("/task-dependencies", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = taskDependencyCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  if (p.data.predecessorTaskId === p.data.taskId) {
    return c.json({ error: "Invalid dependency" }, 400);
  }
  const t = await db
    .select()
    .from(task)
    .where(eq(task.id, p.data.taskId));
  const pred = await db
    .select()
    .from(task)
    .where(eq(task.id, p.data.predecessorTaskId));
  if (t.length === 0 || pred.length === 0) {
    return c.json({ error: "Task not found" }, 404);
  }
  if (t[0]!.projectId !== pred[0]!.projectId) {
    return c.json({ error: "Tasks in different projects" }, 400);
  }
  const pr = await requireProject(a, t[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const [d] = await db
    .insert(taskDependency)
    .values({
      taskId: p.data.taskId,
      predecessorTaskId: p.data.predecessorTaskId,
      type: p.data.type,
    })
    .onConflictDoNothing()
    .returning();
  
  if (d) {
    await writeAudit(a, "create", "task_dependency", d.id, {
      taskId: { after: d.taskId },
      predecessorTaskId: { after: d.predecessorTaskId },
      type: { after: d.type },
    }, "Task Dependency");
  }
  
  return c.json({ taskDependency: d });
});

app.delete("/task-dependencies/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const row = await db
    .select()
    .from(taskDependency)
    .where(eq(taskDependency.id, id));
  if (row.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const t = await db
    .select()
    .from(task)
    .where(eq(task.id, row[0]!.taskId));
  if (t.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, t[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  
  await writeAudit(a, "delete", "task_dependency", id, {
    taskId: { before: row[0]!.taskId },
    predecessorTaskId: { before: row[0]!.predecessorTaskId },
    type: { before: row[0]!.type },
  }, "Task Dependency");
  
  await db.delete(taskDependency).where(eq(taskDependency.id, id));
  return c.json({ ok: true });
});

app.post("/todos", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = todoCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const t = await db
    .select()
    .from(task)
    .where(eq(task.id, p.data.taskId));
  if (t.length === 0) {
    return c.json({ error: "Task not found" }, 404);
  }
  const pr = await requireProject(a, t[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (p.data.assetId) {
    const assetOk = await requireOrgAsset(a, p.data.assetId);
    if (!assetOk.ok) {
      return c.json({ error: assetOk.error }, assetOk.status);
    }
  }
  const [row] = await db
    .insert(todo)
    .values({
      taskId: p.data.taskId,
      title: p.data.title,
      description: p.data.description ?? null,
      status: p.data.status,
      dueAt: p.data.dueAt,
      priority: p.data.priority,
      waitingOn: p.data.waitingOn ?? null,
      orderIndex: p.data.orderIndex,
      assigneeId:
        p.data.assigneeId === undefined ? a.id : p.data.assigneeId,
      assetId: p.data.assetId ?? null,
    })
    .returning();
  await syncTaskPercentFromTodos(t[0]!.id);
  await writeAudit(a, "todo.create", "todo", row?.id ?? "", { title: row?.title }, row?.title);
  return c.json({ todo: row });
});

app.patch("/todos/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = todoPatch.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db.select().from(todo).where(eq(todo.id, id));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const t = await db
    .select()
    .from(task)
    .where(eq(task.id, cur[0]!.taskId));
  if (t.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, t[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  if (p.data.assetId) {
    const assetOk = await requireOrgAsset(a, p.data.assetId);
    if (!assetOk.ok) {
      return c.json({ error: assetOk.error }, assetOk.status);
    }
  }
  const [row] = await db
    .update(todo)
    .set({
      title: p.data.title ?? cur[0]!.title,
      description:
        p.data.description === undefined
          ? cur[0]!.description
          : p.data.description,
      status: p.data.status ?? cur[0]!.status,
      dueAt: p.data.dueAt === undefined ? cur[0]!.dueAt : p.data.dueAt,
      priority: p.data.priority ?? cur[0]!.priority,
      waitingOn:
        p.data.waitingOn === undefined
          ? cur[0]!.waitingOn
          : p.data.waitingOn,
      orderIndex: p.data.orderIndex ?? cur[0]!.orderIndex,
      assigneeId:
        p.data.assigneeId === undefined
          ? cur[0]!.assigneeId
          : p.data.assigneeId,
      assetId:
        p.data.assetId === undefined ? cur[0]!.assetId : p.data.assetId,
      version: (cur[0]!.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(todo.id, id))
    .returning();
  await syncTaskPercentFromTodos(t[0]!.id);
  
  const before = cur[0]!;
  const diff: Record<string, unknown> = {};
  if (p.data.title !== undefined && p.data.title !== before.title) {
    diff.title = { before: before.title, after: p.data.title };
  }
  if (p.data.description !== undefined && p.data.description !== before.description) {
    diff.description = { before: before.description, after: p.data.description };
  }
  if (p.data.status !== undefined && p.data.status !== before.status) {
    diff.status = { before: before.status, after: p.data.status };
  }
  if (p.data.dueAt !== undefined && p.data.dueAt !== before.dueAt) {
    diff.dueAt = { before: before.dueAt, after: p.data.dueAt };
  }
  if (p.data.priority !== undefined && p.data.priority !== before.priority) {
    diff.priority = { before: before.priority, after: p.data.priority };
  }
  if (p.data.orderIndex !== undefined && p.data.orderIndex !== before.orderIndex) {
    diff.orderIndex = { before: before.orderIndex, after: p.data.orderIndex };
  }
  if (p.data.assigneeId !== undefined && p.data.assigneeId !== before.assigneeId) {
    diff.assigneeId = { before: before.assigneeId, after: p.data.assigneeId };
  }
  if (p.data.assetId !== undefined && p.data.assetId !== before.assetId) {
    diff.assetId = { before: before.assetId, after: p.data.assetId };
  }
  
  if (Object.keys(diff).length > 0) {
    await writeAudit(a, "update", "todo", id, diff, row.title);
  }
  
  return c.json({ todo: row });
});

app.get("/clients/:id/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = await previewDeleteClient(a, id);
  if ("status" in p) {
    return c.json({ error: p.status === 404 ? "Not found" : "Forbidden" }, p.status);
  }
  return c.json({ preview: p });
});

app.delete("/clients/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const ok = await executeDeleteClient(a, id);
  if (!ok) {
    const p = await previewDeleteClient(a, id);
    if ("status" in p) {
      return c.json({ error: "Not found" }, 404);
    }
    if (!p.canDelete) {
      return c.json({ error: p.blockedReason ?? "Cannot delete" }, 409);
    }
    return c.json({ error: "Cannot delete" }, 409);
  }
  return c.json({ ok: true });
});

app.get("/suppliers/:id/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = await previewDeleteSupplier(a, id);
  if ("status" in p) {
    return c.json({ error: p.status === 404 ? "Not found" : "Forbidden" }, p.status);
  }
  return c.json({ preview: p });
});

app.delete("/suppliers/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const ok = await executeDeleteSupplier(a, id);
  if (!ok) {
    const p = await previewDeleteSupplier(a, id);
    if ("status" in p) {
      return c.json({ error: p.status === 404 ? "Not found" : "Forbidden" }, p.status);
    }
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ ok: true });
});

app.get("/projects/:projectId/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const p = await previewDeleteProject(a, id);
  if ("status" in p) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ preview: p });
});

app.delete("/projects/:projectId", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const ok = await executeDeleteProject(a, id);
  if (!ok) {
    const p = await previewDeleteProject(a, id);
    if ("status" in p) {
      return c.json({ error: "Not found" }, 404);
    }
    if (!p.canDelete) {
      return c.json({ error: p.blockedReason ?? "Forbidden" }, 403);
    }
    return c.json({ error: "Could not delete project" }, 409);
  }
  return c.json({ ok: true });
});

app.get("/milestones/:id/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = await previewDeleteMilestone(a, id);
  if ("status" in p) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ preview: p });
});

app.delete("/milestones/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const ok = await executeDeleteMilestone(a, id);
  if (!ok) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ ok: true });
});

app.get("/tasks/:id/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = await previewDeleteTask(a, id);
  if ("status" in p) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ preview: p });
});

app.delete("/tasks/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const ok = await executeDeleteTask(a, id);
  if (!ok) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ ok: true });
});

app.get("/todos/:id/delete-preview", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = await previewDeleteTodo(a, id);
  if ("status" in p) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ preview: p });
});

app.delete("/todos/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const ok = await executeDeleteTodo(a, id);
  if (!ok) {
    return c.json({ error: "Not found" }, 404);
  }
  return c.json({ ok: true });
});

/* --- Document links (moved from extra.ts for service token access) --- */
app.get("/projects/:projectId/documents", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("projectId");
  const pr = await requireProject(a, id);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const rows = await db
    .select()
    .from(documentLink)
    .where(eq(documentLink.projectId, id));
  return c.json({ documents: rows });
});

app.post("/documents", async (c) => {
  const a = c.get("auth") as AuthUser;
  const p = documentLinkCreate.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const pr = await requireProject(a, p.data.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  const [row] = await db
    .insert(documentLink)
    .values({
      projectId: p.data.projectId,
      kind: p.data.kind,
      label: p.data.label,
      url: p.data.url,
      createdById: a.id,
    })
    .returning();
  await writeAudit(a, "document.create", "document_link", row.id, {
    projectId: { after: row.projectId },
    label: { after: row.label },
  }, row.label);
  return c.json({ document: row });
});

app.patch("/documents/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const p = documentLinkPatch.safeParse(await c.req.json());
  if (!p.success) {
    return c.json({ error: p.error.flatten() }, 400);
  }
  const cur = await db
    .select()
    .from(documentLink)
    .where(eq(documentLink.id, id));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, cur[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  if (p.data.version !== undefined && p.data.version !== cur[0]!.version) {
    return c.json({ error: "Version conflict" }, 409);
  }
  const [row] = await db
    .update(documentLink)
    .set({
      kind: p.data.kind ?? cur[0]!.kind,
      label: p.data.label ?? cur[0]!.label,
      url: p.data.url ?? cur[0]!.url,
      version: (cur[0]!.version ?? 0) + 1,
      updatedAt: new Date(),
    })
    .where(eq(documentLink.id, id))
    .returning();
  await writeAudit(a, "document.update", "document_link", id, p.data, row.label);
  return c.json({ document: row });
});

app.delete("/documents/:id", async (c) => {
  const a = c.get("auth") as AuthUser;
  const id = c.req.param("id");
  const cur = await db
    .select()
    .from(documentLink)
    .where(eq(documentLink.id, id));
  if (cur.length === 0) {
    return c.json({ error: "Not found" }, 404);
  }
  const pr = await requireProject(a, cur[0]!.projectId);
  if ("error" in pr) {
    return c.json({ error: pr.error }, pr.status);
  }
  await db.delete(documentLink).where(eq(documentLink.id, id));
  await writeAudit(a, "document.delete", "document_link", id, {
    projectId: cur[0]!.projectId,
  }, cur[0]!.label || "Document");
  return c.json({ ok: true });
});

export const workApp = app;
export { app as workRoutes };
