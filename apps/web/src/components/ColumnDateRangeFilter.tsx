import type { DateRangeFilter } from "../lib/workspaceTableUtils";

export function ColumnDateRangeFilter({
  columnLabel,
  value,
  onChange,
}: {
  columnLabel: string;
  value: DateRangeFilter;
  onChange: (next: DateRangeFilter) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center">
      <label className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="sr-only">{columnLabel} from</span>
        <input
          type="date"
          className="w-full rounded border border-tesla-border px-1.5 py-0.5 text-xs font-normal"
          value={value.from}
          onChange={(e) => onChange({ ...value, from: e.target.value })}
          aria-label={`Filter ${columnLabel} from`}
        />
      </label>
      <span className="hidden text-xs text-slate-400 sm:inline" aria-hidden>
        –
      </span>
      <label className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="sr-only">{columnLabel} to</span>
        <input
          type="date"
          className="w-full rounded border border-tesla-border px-1.5 py-0.5 text-xs font-normal"
          value={value.to}
          onChange={(e) => onChange({ ...value, to: e.target.value })}
          aria-label={`Filter ${columnLabel} to`}
        />
      </label>
    </div>
  );
}
