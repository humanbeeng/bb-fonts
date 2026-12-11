import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { experimental_searchPickerOptions } from "@get-bb/plugin-sdk/app";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { quoteFamily, type Section } from "./fonts";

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

// One list per window: the permission prompt and the scan happen once, and
// both pickers share them.
let localFonts: Promise<string[]> | undefined;

// Chrome and bb desktop only. Elsewhere, or when access is refused, the
// picker offers common names and whatever the person types.
function loadLocalFonts(): Promise<string[]> {
  const query = (window as LocalFontsWindow).queryLocalFonts;
  if (!query) return Promise.resolve([]);
  // An empty or failed answer usually means access wasn't granted yet, so
  // the next open asks again instead of keeping the empty list.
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
const faceOf = (name: string) => `${quoteFamily(name)}, var(--font-sans)`;

type Row = { kind: "default" } | { kind: "font"; name: string } | { kind: "typed"; name: string };

export function FontPicker({
  section,
  value,
  label,
  onChange,
}: {
  section: Section;
  value: string | undefined;
  label: string;
  onChange: (family: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fonts, setFonts] = useState<string[]>(COMMON_FONTS[section]);
  const [active, setActive] = useState(0);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // The trigger click is the user gesture queryLocalFonts needs.
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    setQuery("");
    if (next)
      void loadLocalFonts().then((local) => {
        if (local.length) setFonts(local);
      });
  };

  const typed = query.trim();
  const matches = typed
    ? experimental_searchPickerOptions({ options: fonts, query: typed, getLabel: (name) => name })
    : fonts;
  // The typed row comes last so Enter after "helv" picks Helvetica, not "helv".
  const rows: Row[] = [
    ...(typed ? [] : [{ kind: "default" } as const]),
    ...matches.map((name) => ({ kind: "font", name }) as const),
    ...(typed && !matches.some((name) => name.toLowerCase() === typed.toLowerCase())
      ? [{ kind: "typed", name: typed } as const]
      : []),
  ];

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    onChange(row.kind === "default" ? undefined : row.name);
    onOpenChange(false);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => Math.min(rows.length - 1, Math.max(0, index + step)));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(rows[active]);
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={label}
        className="flex h-8 w-56 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
      >
        <span
          className={cn("truncate", !value && "text-muted-foreground")}
          style={value ? { fontFamily: faceOf(value) } : undefined}
        >
          {value ?? "bb default"}
        </span>
        <Icon name="ChevronDown" className="size-4 shrink-0 opacity-50" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        autoFocusRef={search}
        mobileTitle={label}
        className="flex w-72 flex-col gap-2 p-2 max-h-[min(24rem,var(--radix-popover-content-available-height))]"
      >
        <Input
          ref={search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search or type a font name"
          aria-label={`Search ${label.toLowerCase()}`}
          aria-controls={`${section}-fonts`}
          aria-activedescendant={`${section}-font-${active}`}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          className="h-8"
        />
        <div
          ref={list}
          id={`${section}-fonts`}
          role="listbox"
          aria-label={label}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {rows.map((row, index) => (
            <div
              key={row.kind === "default" ? "" : `${row.kind}:${row.name}`}
              id={`${section}-font-${index}`}
              data-index={index}
              role="option"
              aria-selected={index === active}
              onPointerMove={() => setActive(index)}
              onClick={() => choose(row)}
              className={cn(
                // Off-screen rows skip layout, so the hundreds of fonts a Mac
                // has load as they scroll into view, not all when it opens.
                "relative cursor-default select-none truncate rounded-sm py-1.5 pl-2 pr-8 text-sm [content-visibility:auto] [contain-intrinsic-size:auto_2rem]",
                index === active && "bg-state-hover text-foreground",
                row.kind !== "font" && "text-muted-foreground",
              )}
              style={row.kind === "font" ? { fontFamily: faceOf(row.name) } : undefined}
            >
              {row.kind === "default"
                ? "bb default"
                : row.kind === "typed"
                  ? `Use “${row.name}”`
                  : row.name}
              {(row.kind === "default" ? !value : row.kind === "font" && row.name === value) ? (
                <Icon name="Check" className="absolute right-2 top-1/2 size-4 -translate-y-1/2" aria-hidden />
              ) : null}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
