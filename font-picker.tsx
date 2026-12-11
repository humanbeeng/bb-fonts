import { memo, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { experimental_searchPickerOptions } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsCompactViewport } from "@/components/ui/hooks/use-compact-viewport";
import { usePointerCoarse } from "@/components/ui/hooks/use-pointer-coarse";
import { isNonImeKey } from "@/lib/ime-keyboard";
import { cn } from "@/lib/utils";
import { parseTypeface, quoteFamily, unquote, type Face, type Section } from "./fonts";
import { pickerRows, type Row } from "./picker-rows";

const COMMON_FONTS: Record<Section, string[]> = {
  interface: [
    "Inter",
    "SF Pro Text",
    "Helvetica Neue",
    "Segoe UI",
    "Roboto",
    "IBM Plex Sans",
    "Source Sans 3",
    "Geist",
  ],
  code: [
    "JetBrains Mono",
    "SF Mono",
    "Menlo",
    "Fira Code",
    "Berkeley Mono",
    "IBM Plex Mono",
    "Cascadia Code",
    "Geist Mono",
    "Consolas",
  ],
};

type LocalFontsWindow = Window & {
  queryLocalFonts?: () => Promise<{ family: string }[]>;
};

// Shared by both pickers in a window. A scan that found fonts is kept; an
// empty or failed one is dropped so the next open asks again, because it
// usually means access wasn't granted yet.
let localFonts: Promise<string[]> | undefined;

// Chrome and bb desktop only. Elsewhere, or when access is refused, the
// picker offers common names and whatever the person types.
function loadLocalFonts(): Promise<string[]> {
  const query = (window as LocalFontsWindow).queryLocalFonts;
  if (!query) return Promise.resolve([]);
  localFonts ??= query()
    .then((fonts) => [...new Set(fonts.map((font) => font.family))].sort())
    .catch(() => [])
    .then((names) => {
      if (!names.length) localFonts = undefined;
      return names;
    });
  return localFonts;
}

// A name that isn't installed falls back to bb's own font, not the browser's
// serif default, so the row stays readable.
const faceOf = (name: string) => `${quoteFamily(unquote(name))}, var(--font-sans)`;

type Typeface = Pick<Face, "family" | "fallbacks">;

export function FontPicker({
  section,
  value,
  label,
  onChange,
}: {
  section: Section;
  value: string | undefined;
  label: string;
  onChange: (typeface: Typeface) => void;
}) {
  const [open, setOpen] = useState(false);
  const [opens, setOpens] = useState(0);
  const [fonts, setFonts] = useState<string[]>(COMMON_FONTS[section]);
  const compact = useIsCompactViewport();
  const current = value ? unquote(value) : undefined;

  // The trigger click is the user gesture queryLocalFonts needs.
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    setOpens((count) => count + 1);
    void loadLocalFonts().then((local) => {
      if (local.length) setFonts(local);
    });
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`${label}: ${current ?? "bb default"}`}
        className="flex h-8 w-56 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <span
          className={cn("truncate", !current && "text-muted-foreground")}
          style={current ? { fontFamily: faceOf(current) } : undefined}
        >
          {current ?? "bb default"}
        </span>
        <Icon name="ChevronDown" className="size-4 shrink-0 opacity-50" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        mobileTitle={label}
        // The drawer names itself from mobileTitle; there this is a plain div.
        aria-label={compact ? undefined : label}
        className="flex flex-col gap-2 md:w-72 md:p-2 max-h-[min(24rem,var(--radix-popover-content-available-height,24rem))]"
      >
        {/* A new key per open starts each search fresh: empty, on the saved font. */}
        <FontSearch
          key={opens}
          label={label}
          current={current}
          fonts={fonts}
          hasLocalList={fonts !== COMMON_FONTS[section]}
          onChoose={(typeface) => {
            onChange(typeface);
            onOpenChange(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

const keyOf = (row: Row) => (row.kind === "font" ? `font:${row.name}` : row.kind);

const isCurrent = (row: Row, current: string | undefined) =>
  row.kind === "default" ? !current : row.kind === "font" && row.name === current;

// Moves only the list, never the page behind the popover or drawer.
function reveal(list: HTMLElement | null, index: number, center = false) {
  const row = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!list || !row) return;
  const top = row.offsetTop;
  const bottom = top + row.offsetHeight;
  if (center) list.scrollTop = top - (list.clientHeight - row.offsetHeight) / 2;
  else if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}

function FontSearch({
  label,
  current,
  fonts,
  hasLocalList,
  onChoose,
}: {
  label: string;
  current: string | undefined;
  fonts: string[];
  hasLocalList: boolean;
  onChoose: (typeface: Typeface) => void;
}) {
  const id = useId();
  const coarse = usePointerCoarse();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");

  const options = current && !fonts.includes(current) ? [current, ...fonts] : fonts;
  const term = parseTypeface(query).family;
  const matches = term
    ? experimental_searchPickerOptions({ options, query: term, getLabel: (name) => name })
    : [];
  const rows = pickerRows({ query, options, matches, hasLocalList });
  const startIndex = term ? 0 : Math.max(0, rows.findIndex((row) => isCurrent(row, current)));

  // The highlight is held by row, not position: this computer's fonts arrive
  // after opening and reorder the list. A row that is gone falls back to the
  // saved font (or the top match while searching).
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const kept = activeKey === null ? -1 : rows.findIndex((row) => keyOf(row) === activeKey);
  const active = kept >= 0 ? kept : startIndex;
  const setActive = (index: number) => setActiveKey(rows[index] ? keyOf(rows[index]) : null);
  // Radix limits the popover's height only once it has positioned it, which
  // can take a few frames, and a scroll made before then is lost. So the list
  // re-centres on the saved font each time its height settles, until the
  // person scrolls, types or points.
  const touched = useRef(false);
  const touch = () => {
    touched.current = true;
  };
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const index = active;
    if (touched.current) reveal(element, index, kept < 0);
    const observer = new ResizeObserver(() => {
      if (!touched.current) reveal(element, index, true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [fonts]);

  // The drawer focuses its own panel when it opens, so focus waits a frame.
  // Touch screens skip it so the keyboard doesn't cover the list.
  useEffect(() => {
    if (coarse) return;
    const frame = requestAnimationFrame(() => search.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [coarse]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.kind === "default") onChoose({ family: undefined });
    else if (row.kind === "font") onChoose({ family: row.name });
    else onChoose(parseTypeface(row.text));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    touch();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = Math.min(rows.length - 1, Math.max(0, active + (event.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      reveal(list.current, next);
    } else if (isNonImeKey(event, "Enter")) {
      event.preventDefault();
      choose(rows[active]);
    }
  };
  const rowIndex = (event: MouseEvent) => {
    const row = (event.target as Element).closest<HTMLElement>("[data-index]");
    return row ? Number(row.dataset.index) : undefined;
  };
  const optionId = (index: number) => `${id}-option-${index}`;

  return (
    <>
      <Input
        ref={search}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveKey(null);
          if (list.current) list.current.scrollTop = 0;
        }}
        onKeyDown={onKeyDown}
        placeholder="Search or type a font name"
        role="combobox"
        aria-label={`Search ${label.toLowerCase()}`}
        aria-expanded
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={rows.length ? optionId(active) : undefined}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        className="h-8 shrink-0"
      />
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        // Handled here, not per row, so hovering re-renders two rows, not all.
        onWheel={touch}
        onTouchStart={touch}
        onPointerMove={(event) => {
          touch();
          const index = rowIndex(event);
          if (index !== undefined) setActive(index);
        }}
        onClick={(event) => choose(rows[rowIndex(event) ?? -1])}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {rows.map((row, index) => (
          <FontRow
            key={keyOf(row)}
            id={optionId(index)}
            index={index}
            kind={row.kind}
            text={row.kind === "font" ? row.name : row.kind === "typed" ? row.text : ""}
            active={index === active}
            selected={isCurrent(row, current)}
          />
        ))}
      </div>
    </>
  );
}

const FontRow = memo(function FontRow({
  id,
  index,
  kind,
  text,
  active,
  selected,
}: {
  id: string;
  index: number;
  kind: Row["kind"];
  text: string;
  active: boolean;
  selected: boolean;
}) {
  return (
    <div
      id={id}
      data-index={index}
      role="option"
      aria-selected={active}
      className={cn(
        // Off-screen rows skip layout, so the hundreds of fonts a Mac
        // has load as they scroll into view, not all when it opens.
        "relative cursor-default select-none truncate rounded-sm py-1.5 pl-2 pr-8 text-sm [content-visibility:auto] [contain-intrinsic-size:auto_1lh]",
        active && "bg-state-hover text-foreground",
        kind !== "font" && "text-muted-foreground",
      )}
      style={kind === "font" ? { fontFamily: faceOf(text) } : undefined}
    >
      {kind === "default" ? "bb default" : kind === "typed" ? `Use “${text}”` : text}
      {selected ? (
        <Icon name="Check" className="absolute right-2 top-1/2 size-4 -translate-y-1/2" aria-hidden />
      ) : null}
    </div>
  );
});
