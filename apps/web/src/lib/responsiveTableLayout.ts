/** Column indices hidden below lg (768–1023px tablet); shown on lg+ unless mobile card mode. */
export const TABLET_HIDDEN_COLUMN_INDICES: Record<string, number[]> = {
  customers: [],
  suppliers: [2],
  projects: [3, 4],
  milestones: [3, 4, 5],
  tasks: [4, 5, 6, 7],
  todos: [4, 8, 9],
  timeEntries: [4, 5, 7],
  procurement: [5],
  procurementLines: [3, 6, 7, 8, 9],
};

export function isColumnHiddenOnTablet(layoutKey: string | undefined, columnIndex: number): boolean {
  if (!layoutKey) return false;
  return (TABLET_HIDDEN_COLUMN_INDICES[layoutKey] ?? []).includes(columnIndex);
}

/** Primary label column for mobile cards (defaults to first column). */
export const MOBILE_PRIMARY_COLUMN: Record<string, number> = {
  customers: 0,
  suppliers: 0,
  projects: 0,
  milestones: 2,
  tasks: 3,
  todos: 3,
  timeEntries: 1,
  procurement: 2,
  procurementLines: 5,
};

export function primaryColumnIndex(layoutKey: string | undefined): number {
  if (!layoutKey) return 0;
  return MOBILE_PRIMARY_COLUMN[layoutKey] ?? 0;
}
