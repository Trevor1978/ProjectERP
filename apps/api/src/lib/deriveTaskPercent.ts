import { eq } from "drizzle-orm";
import { db, todo, task } from "@project-erp/db";

export function percentCompleteFromTodos(
  list: { status: string }[],
): number | null {
  if (list.length === 0) return null;
  const done = list.filter(
    (r) => r.status === "done" || r.status === "cancelled",
  ).length;
  return Math.round((done / list.length) * 100);
}

export async function syncTaskPercentFromTodos(taskId: string) {
  const t = await db.select().from(task).where(eq(task.id, taskId));
  if (t.length === 0) return;
  if (!t[0]!.useDerivedPercent) return;

  const list = await db.select().from(todo).where(eq(todo.taskId, taskId));
  const pct = percentCompleteFromTodos(list);
  if (pct === null) return;

  await db
    .update(task)
    .set({ percentComplete: pct, updatedAt: new Date() })
    .where(eq(task.id, taskId));
}