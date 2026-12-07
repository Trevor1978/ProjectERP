import type { WorkItemStatus } from "@project-erp/validators";

/** Mirrors migration 0022_task_status backfill rules. */
export function backfillTaskStatusFromPercent(percentComplete: number): WorkItemStatus {
  if (percentComplete >= 100) return "done";
  if (percentComplete > 0) return "in_progress";
  return "backlog";
}

export type TaskWriteState = {
  status: WorkItemStatus;
  percentComplete: number;
  useDerivedPercent: boolean;
};

export function resolveTaskWriteState(
  patch: Partial<TaskWriteState>,
  current: TaskWriteState,
): TaskWriteState {
  let status = patch.status ?? current.status;
  let percentComplete = patch.percentComplete ?? current.percentComplete;
  let useDerivedPercent = patch.useDerivedPercent ?? current.useDerivedPercent;
  if (patch.status === "done") {
    percentComplete = 100;
    useDerivedPercent = false;
  }
  return { status, percentComplete, useDerivedPercent };
}

export function taskCountsAsComplete(status: WorkItemStatus, percentComplete: number): boolean {
  return status === "done" || status === "cancelled" || percentComplete >= 100;
}