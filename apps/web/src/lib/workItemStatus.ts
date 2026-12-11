export const workItemStatusValues = [
  "backlog",
  "in_progress",
  "blocked",
  "testing",
  "done",
  "cancelled",
] as const;

export type WorkItemStatus = (typeof workItemStatusValues)[number];

export function formatWorkItemStatus(status: string): string {
  return status
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}