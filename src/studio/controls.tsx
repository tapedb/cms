/**
 * The studio's own controls, in place of the browser's: a listbox for
 * choices, a calendar for dates, a stepper for numbers. Each works with the
 * keyboard the way its native counterpart does, and looks like the rest of the
 * studio in every browser and theme.
 */
import { Check, ChevronDown, ChevronLeft, ChevronRight, Minus, Plus, Search, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

/** Closes a popover on a click outside it or Escape. */
function useDismiss(open: boolean, close: () => void, ...refs: React.RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (refs.every((r) => r.current && !r.current.contains(e.target as Node))) close();
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
}

/** Opens a popover below its trigger, or above when there is no room. */
function usePlacement(open: boolean, trigger: React.RefObject<HTMLElement | null>, height = 320) {
  const [above, setAbove] = useState(false);
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const r = trigger.current.getBoundingClientRect();
    setAbove(window.innerHeight - r.bottom < height && r.top > window.innerHeight - r.bottom);
  }, [open]);
  return above;
}

export interface Option<T> {
  value: T;
  label: string;
  hint?: string;
}

export interface ListboxProps<T> {
  value: T | null;
  options: Option<T>[];
  onChange: (value: T | null) => void;
  disabled?: boolean;
  /** Shown when nothing is chosen. With `clearable`, also the option that chooses nothing. */
  placeholder?: string;
  clearable?: boolean;
  "aria-label"?: string;
  /** Narrow, for toolbars and table rows. */
  compact?: boolean;
}

/** A choice from a list: a button that opens the list, with type-ahead, arrows, search for long lists. */
export function Listbox<T extends string | number>({ value, options, onChange, disabled, placeholder = "None", clearable, compact, ...rest }: ListboxProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const typed = useRef({ text: "", at: 0 });
  const all: Option<T | null>[] = useMemo(() => (clearable ? [{ value: null, label: placeholder }, ...options] : options), [options, clearable, placeholder]);
  const shown = query ? all.filter((o) => o.value !== null && `${o.label} ${o.hint ?? ""}`.toLowerCase().includes(query.toLowerCase())) : all;
  const searchable = options.length > 8;
  const above = usePlacement(open, trigger);
  const close = (focus = true) => {
    setOpen(false);
    setQuery("");
    if (focus) trigger.current?.focus();
  };
  useDismiss(open, () => close(false), trigger, pop);
  useEffect(() => {
    if (open) setActive(Math.max(0, shown.findIndex((o) => o.value === value)));
  }, [open]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);
  const pick = (o: Option<T | null> | undefined) => {
    if (!o) return;
    onChange(o.value as T | null);
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => Math.min(i + 1, shown.length - 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)));
    else if (e.key === "Home") (e.preventDefault(), setActive(0));
    else if (e.key === "End") (e.preventDefault(), setActive(shown.length - 1));
    else if (e.key === "Enter" || (e.key === " " && !searchable)) (e.preventDefault(), pick(shown[active]));
    else if (e.key === "Tab") close(false);
    else if (!searchable && e.key.length === 1) {
      // Type-ahead: jump to the first option starting with what was typed.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
      const i = shown.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) setActive(i);
    }
  };
  const current = all.find((o) => o.value === value);
  return (
    <div className={compact ? "listbox compact" : "listbox"}>
      <button
        ref={trigger}
        type="button"
        className="listbox-trigger"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={rest["aria-label"]}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={onKey}
      >
        <span className={current && current.value !== null ? "listbox-value" : "listbox-value empty"}>{current?.label ?? placeholder}</span>
        <ChevronDown size={16} strokeWidth={1.5} />
      </button>
      {open && (
        <div ref={pop} className={above ? "popover above" : "popover"}>
          {searchable && (
            <label className="popover-search">
              <Search size={14} strokeWidth={1.5} />
              <input autoFocus value={query} placeholder="Find" onChange={(e) => (setQuery(e.target.value), setActive(0))} onKeyDown={onKey} aria-label="Find an option" />
            </label>
          )}
          <ul ref={list} id={`${id}-list`} role="listbox" tabIndex={-1}>
            {shown.length === 0 && <li className="listbox-none">Nothing matches</li>}
            {shown.map((o, i) => (
              <li
                key={String(o.value)}
                data-index={i}
                role="option"
                aria-selected={o.value === value}
                className={`${i === active ? "active" : ""} ${o.value === null ? "none" : ""}`}
                onPointerMove={() => setActive(i)}
                onClick={() => pick(o)}
              >
                <span className="listbox-label">{o.label}</span>
                {o.hint && <span className="listbox-hint">{o.hint}</span>}
                {o.value === value && <Check size={14} strokeWidth={2} className="listbox-check" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s: string | null | undefined) => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
const sameDay = (a: Date | null, b: Date | null) => !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** A month of days to pick from, Monday first; arrow keys move by day and week, PageUp/PageDown by month. */
function Calendar({ value, min, onPick }: { value: Date | null; min?: Date; onPick: (d: Date) => void }) {
  const [focus, setFocus] = useState(() => value ?? new Date());
  const month = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const start = new Date(month);
  start.setDate(1 - ((month.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const grid = useRef<HTMLDivElement>(null);
  const today = new Date();
  const minDay = min ? new Date(min.getFullYear(), min.getMonth(), min.getDate()) : null;
  useEffect(() => {
    (grid.current?.querySelector(".day.focus") as HTMLElement | null)?.focus();
  }, [focus]);
  const move = (days: number, months = 0) => setFocus((f) => new Date(f.getFullYear(), f.getMonth() + months, f.getDate() + days));
  const fmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
  return (
    <div className="calendar">
      <div className="calendar-head">
        <button type="button" className="quiet icon" aria-label="Previous month" onClick={() => move(0, -1)}>
          <ChevronLeft size={16} strokeWidth={1.5} />
        </button>
        <span className="calendar-month">{fmt.format(month)}</span>
        <button type="button" className="quiet icon" aria-label="Next month" onClick={() => move(0, 1)}>
          <ChevronRight size={16} strokeWidth={1.5} />
        </button>
      </div>
      <div
        className="calendar-grid"
        role="grid"
        ref={grid}
        onKeyDown={(e) => {
          const k: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [-7, 0], ArrowDown: [7, 0], PageUp: [0, -1], PageDown: [0, 1] };
          if (k[e.key]) (e.preventDefault(), move(...k[e.key]!));
          else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (!minDay || focus >= minDay) onPick(focus);
          }
        }}
      >
        {days.slice(0, 7).map((d) => (
          <span key={`h${d.getDay()}`} className="weekday" aria-hidden="true">
            {weekday.format(d)}
          </span>
        ))}
        {days.map((d) => {
          const out = d.getMonth() !== month.getMonth();
          const before = minDay ? d < minDay : false;
          return (
            <button
              key={d.toISOString()}
              type="button"
              tabIndex={sameDay(d, focus) ? 0 : -1}
              disabled={before}
              aria-pressed={sameDay(d, value)}
              aria-label={d.toDateString()}
              className={`day ${out ? "out" : ""} ${sameDay(d, value) ? "on" : ""} ${sameDay(d, today) ? "today" : ""} ${sameDay(d, focus) ? "focus" : ""}`}
              onClick={() => onPick(d)}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Popover({ label, display, disabled, children, onClear }: { label: string; display: string | null; disabled?: boolean; children: (close: () => void) => ReactNode; onClear?: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const above = usePlacement(open, trigger, 380);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useDismiss(open, () => setOpen(false), trigger, pop);
  return (
    <div className="listbox picker-field">
      <button ref={trigger} type="button" className="listbox-trigger" aria-label={label} aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <span className={display ? "listbox-value" : "listbox-value empty"}>{display ?? "Not set"}</span>
        {display && onClear && !disabled ? (
          <span
            role="button"
            tabIndex={0}
            className="clear"
            aria-label="Clear"
            onClick={(e) => (e.stopPropagation(), onClear())}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), onClear())}
          >
            <X size={14} strokeWidth={1.5} />
          </span>
        ) : (
          <ChevronDown size={16} strokeWidth={1.5} />
        )}
      </button>
      {open && (
        <div ref={pop} className={above ? "popover above dialogish" : "popover dialogish"} role="dialog" aria-label={label}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

/** A day, stored as "2026-11-28". */
export function DatePicker({ value, onChange, disabled, "aria-label": label = "Date" }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean; "aria-label"?: string }) {
  const date = parseDate(value);
  const display = date ? new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(date) : null;
  return (
    <Popover label={label} display={display} disabled={disabled} onClear={() => onChange(null)}>
      {(close) => (
        <Calendar
          value={date}
          onPick={(d) => {
            onChange(isoDate(d));
            close();
          }}
        />
      )}
    </Popover>
  );
}

const SLOTS = Array.from({ length: 96 }, (_, i) => `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}`);

/** A moment, as ms since the epoch, picked in the browser's time zone: a day and a time. */
export function DateTimePicker({ value, onChange, min, disabled, "aria-label": label = "Date and time" }: { value: number | null; onChange: (v: number | null) => void; min?: number; disabled?: boolean; "aria-label"?: string }) {
  const at = value == null ? null : new Date(value);
  const display = at ? new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at) : null;
  const time = at ? `${pad(at.getHours())}:${pad(at.getMinutes())}` : "09:00";
  const [typed, setTyped] = useState(time);
  useEffect(() => setTyped(time), [time]);
  const combine = (day: Date, hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h!, m!).getTime();
  };
  const day = at ?? new Date();
  const setTime = (hhmm: string) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return;
    onChange(combine(day, hhmm));
  };
  return (
    <Popover label={label} display={display} disabled={disabled} onClear={() => onChange(null)}>
      {(close) => (
        <div className="datetime">
          <Calendar value={at} min={min ? new Date(min) : undefined} onPick={(d) => onChange(combine(d, time))} />
          <div className="time-row">
            <span>Time</span>
            <input
              className="time-input"
              aria-label="Time, 24-hour"
              value={typed}
              inputMode="numeric"
              onChange={(e) => setTyped(e.target.value)}
              onBlur={() => setTime(typed)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (setTime(typed), close());
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const i = SLOTS.findIndex((s) => s >= typed);
                  const next = SLOTS[(Math.max(i, 0) + (e.key === "ArrowUp" ? 1 : -1) + SLOTS.length) % SLOTS.length]!;
                  setTyped(next);
                  setTime(next);
                }
              }}
            />
            <Listbox compact aria-label="Pick a time" value={SLOTS.includes(time) ? time : null} placeholder={time} options={SLOTS.map((s) => ({ value: s, label: s }))} onChange={(s) => s && setTime(s)} />
            <span className="spacer" />
            <button type="button" className="primary" onClick={close}>
              Done
            </button>
          </div>
          <div className="time-zone">{Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ")}</div>
        </div>
      )}
    </Popover>
  );
}

/** A number in a text field, with − and + and arrow keys; empty is null. */
export function NumberField({ value, onChange, min, max, step = 1, disabled, "aria-label": label }: { value: number | null; onChange: (v: number | null) => void; min?: number; max?: number; step?: number; disabled?: boolean; "aria-label"?: string }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value == null ? "" : String(value));
  }, [value]);
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
  const bump = (d: number) => {
    const next = clamp((value ?? 0) + d);
    setText(String(next));
    onChange(next);
  };
  return (
    <div className="number-field">
      <button type="button" className="quiet icon" aria-label="Decrease" disabled={disabled || (min !== undefined && (value ?? 0) <= min)} onClick={() => bump(-step)}>
        <Minus size={14} strokeWidth={1.5} />
      </button>
      <input
        aria-label={label}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        onFocus={() => (focused.current = true)}
        onBlur={() => {
          focused.current = false;
          setText(value == null ? "" : String(value));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") (e.preventDefault(), bump(step));
          if (e.key === "ArrowDown") (e.preventDefault(), bump(-step));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const t = e.target.value.trim().replace(",", ".");
          if (t === "") onChange(null);
          else if (/^-?\d*\.?\d+$/.test(t)) onChange(Number(t));
        }}
      />
      <button type="button" className="quiet icon" aria-label="Increase" disabled={disabled || (max !== undefined && (value ?? 0) >= max)} onClick={() => bump(step)}>
        <Plus size={14} strokeWidth={1.5} />
      </button>
    </div>
  );
}
