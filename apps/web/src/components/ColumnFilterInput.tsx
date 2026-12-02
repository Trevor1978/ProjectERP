import { useEffect, useId, useMemo, useRef, useState } from "react";
import { columnFilterOptions, filterColumnSuggestions } from "../lib/columnFilterSuggestions";

type RowLike = { sort: (string | number | null)[] };

function isSelected(selectedValues: string[], option: string): boolean {
  const needle = option.trim().toLowerCase();
  return selectedValues.some((v) => v.trim().toLowerCase() === needle);
}

export function ColumnFilterInput({
  columnIndex,
  columnLabel,
  rows,
  value,
  selectedValues,
  onChangeValue,
  onAddValue,
  onRemoveValue,
}: {
  columnIndex: number;
  columnLabel: string;
  rows: RowLike[];
  value: string;
  selectedValues: string[];
  onChangeValue: (value: string) => void;
  onAddValue: (value: string) => void;
  onRemoveValue: (value: string) => void;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const options = useMemo(
    () => columnFilterOptions(rows, columnIndex),
    [rows, columnIndex],
  );

  const suggestions = useMemo(
    () => filterColumnSuggestions(options, value, 40),
    [options, value],
  );

  const showList = open && suggestions.length > 0;

  useEffect(() => {
    setHighlight(0);
  }, [value, suggestions.length]);

  useEffect(() => {
    if (!open) return;
    function onDocPointer(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocPointer);
    return () => document.removeEventListener("mousedown", onDocPointer);
  }, [open]);

  function toggle(option: string) {
    if (isSelected(selectedValues, option)) onRemoveValue(option);
    else onAddValue(option);
    onChangeValue("");
    // Keep the list open so multiple values can be chosen without re-focusing.
    setOpen(true);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (showList) {
        const opt = suggestions[highlight];
        if (opt) toggle(opt);
      } else if (value.trim()) {
        toggle(value.trim());
      }
      return;
    }

    if (e.key === "Backspace" && !value && selectedValues.length > 0) {
      e.preventDefault();
      onRemoveValue(selectedValues[selectedValues.length - 1]!);
      return;
    }

    if (!showList) {
      if (e.key === "ArrowDown" && suggestions.length > 0) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-[4rem]">
      <input
        className="w-full rounded border border-tesla-border px-1.5 py-0.5 text-xs font-normal"
        placeholder={`Add ${columnLabel}…`}
        value={value}
        role="combobox"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-autocomplete="list"
        aria-multiselectable="true"
        onChange={(e) => {
          onChangeValue(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {selectedValues.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {selectedValues.map((selected) => (
            <span
              key={selected}
              className="inline-flex max-w-full items-center gap-0.5 rounded border border-tesla-border bg-white px-1.5 py-0.5 text-[11px] text-tesla-text"
            >
              <span className="truncate">{selected}</span>
              <button
                type="button"
                className="rounded px-0.5 leading-none text-tesla-text-secondary hover:bg-tesla-muted hover:text-tesla-text"
                aria-label={`Remove ${columnLabel} filter ${selected}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onRemoveValue(selected)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          className="absolute left-0 top-full z-20 mt-0.5 max-h-48 min-w-full overflow-auto rounded-sm border border-tesla-border bg-white py-0.5 text-xs shadow-md"
        >
          {suggestions.map((opt, i) => {
            const checked = isSelected(selectedValues, opt);
            return (
              <li key={opt} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={checked}
                  className={
                    "flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-tesla-muted " +
                    (i === highlight ? "bg-tesla-muted" : "")
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => toggle(opt)}
                  onMouseEnter={() => setHighlight(i)}
                >
                  <span
                    aria-hidden
                    className={
                      "inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border text-[10px] leading-none " +
                      (checked
                        ? "border-slate-700 bg-slate-800 text-white"
                        : "border-tesla-border bg-white text-transparent")
                    }
                  >
                    ✓
                  </span>
                  <span className={checked ? "font-medium" : ""}>{opt}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
