import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
} from "react";
import {
  definePluginApp,
  experimental_showErrorToast,
  experimental_usePluginId,
  experimental_useRpcMutation,
  experimental_useRpcQuery,
} from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SETTINGS_INLINE_SELECT_CLASS,
  SettingsList,
  SettingsListItem,
  SettingsListMessage,
} from "@/components/ui/settings-section";
import { rpcContract } from "./contract";
import {
  BB_DEFAULTS,
  inRange,
  snapToStep,
  fontSettingsSchema,
  fontsCss,
  LIMITS,
  type Face,
  type FontSettings,
  type NumericField,
  type Section,
} from "./fonts";

// Each save sends the whole settings object. Two saves before React
// re-renders (both Reset buttons clicked in a row) would each build on the
// same render, and the second would undo the first, so saves build on the
// newest settings this window has seen or sent instead.
let latest: FontSettings | undefined;

function useFontSettings() {
  const data = experimental_useRpcQuery({
    contract: rpcContract,
    method: "get",
    input: null,
  }).data;
  if (data) latest = data;
  return data;
}

function useSaveFontSettings() {
  const { mutate } = experimental_useRpcMutation({
    contract: rpcContract,
    method: "set",
    // The prediction is what makes the change show at once in every control
    // and in the overlay's <style>, before the server round trip.
    optimistic: (next, cache) =>
      cache.update("get", null, () => fontSettingsSchema.parse(next)),
  });
  return (change: (current: FontSettings) => FontSettings) => {
    if (!latest) return;
    const parsed = fontSettingsSchema.safeParse(change(latest));
    if (!parsed.success)
      return experimental_showErrorToast({
        error: parsed.error,
        fallbackMessage: "That font setting isn't valid",
      });
    // RPC input must be JSON, which has no undefined; bb rejects the whole
    // call otherwise. A missing key already means "bb default".
    const next: FontSettings = JSON.parse(JSON.stringify(parsed.data));
    latest = next;
    mutate(next).catch((error: unknown) =>
      experimental_showErrorToast({ error, fallbackMessage: "Couldn't save fonts" }),
    );
  };
}

// One <style> per bb window. Content scripts get no React context, so they
// cannot read the saved settings or hear the server's invalidation; the app
// overlay is the app-wide React owner that can.
function FontStyle() {
  const settings = useFontSettings();
  // Settings arrive a few hundred ms after bb first paints; until then the
  // last CSS this browser applied stands in, so the page doesn't jump.
  const cacheKey = `${experimental_usePluginId()}:css`;
  const css = settings ? fontsCss(settings) : (localStorage.getItem(cacheKey) ?? "");
  useEffect(() => {
    if (!settings) return;
    if (css) localStorage.setItem(cacheKey, css);
    else localStorage.removeItem(cacheKey);
  }, [settings, css, cacheKey]);
  useEffect(() => {
    if (!css) return;
    const style = document.createElement("style");
    style.dataset.bbPlugin = "fonts";
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, [css]);
  return null;
}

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

// Chrome and bb desktop only; Safari and Firefox fall back to typing a name.
const localFontsApi = () => (window as LocalFontsWindow).queryLocalFonts;

// Typing a partial name would flash bb's fallback font on every keystroke, so
// text applies on Enter or blur. Picking a datalist suggestion applies at once:
// it arrives as a replacement, not as typing.
const CommitInput = forwardRef<
  HTMLInputElement,
  { value: string; onCommit: (value: string) => void } & Omit<
    ComponentProps<"input">,
    "value" | "onChange"
  >
>(function CommitInput({ value, onCommit, ...props }, ref) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (next: string) => {
    if (next.trim() !== value) onCommit(next.trim());
  };
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDraft(event.target.value);
    const native = event.nativeEvent as InputEvent;
    if (!native.inputType || native.inputType === "insertReplacementText")
      commit(event.target.value);
  };
  return (
    <Input
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      {...props}
      ref={ref}
      value={draft}
      onChange={onChange}
      onBlur={() => commit(draft)}
      onKeyDown={(event) => event.key === "Enter" && commit(draft)}
    />
  );
});

function FamilyInput({
  section,
  value,
  onCommit,
}: {
  section: Section;
  value: string;
  onCommit: (value: string) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [local, setLocal] = useState<string[]>([]);
  const choose = async () => {
    try {
      const fonts = await localFontsApi()!();
      setLocal([...new Set(fonts.map((font) => font.family))].sort());
    } catch (error) {
      return experimental_showErrorToast({
        error,
        fallbackMessage: "bb wasn't allowed to list your fonts. Type a name instead.",
      });
    }
    input.current?.focus();
    try {
      input.current?.showPicker();
    } catch {
      // A permission prompt can use up the click's user activation; the list
      // still opens on the next keystroke.
    }
  };
  return (
    <div className="flex items-center gap-2">
      <CommitInput
        ref={input}
        list={listId}
        value={value}
        onCommit={onCommit}
        placeholder="bb default"
        aria-label={`${section === "code" ? "Code" : "Interface"} typeface`}
        className="h-8 w-52"
      />
      <datalist id={listId}>
        {(local.length ? local : COMMON_FONTS[section]).map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {localFontsApi() ? (
        <Button variant="outline" size="sm" onClick={choose}>
          Choose…
        </Button>
      ) : null}
    </div>
  );
}

function NumberField({
  field,
  value,
  placeholder,
  unit,
  label,
  onCommit,
}: {
  field: NumericField;
  value: number | undefined;
  placeholder: string;
  unit: string;
  label: string;
  onCommit: (value: number | undefined) => void;
}) {
  const { min, max, step } = LIMITS[field];
  const [draft, setDraft] = useState(value?.toString() ?? "");
  useEffect(() => setDraft(value?.toString() ?? ""), [value]);
  const parse = (text: string) =>
    text.trim() === "" ? undefined : Number(text);
  // In-range values apply as you type or step. A half-typed value (the "1" of
  // "14") is never saved, so blur puts the saved value back.
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    // Chrome reports "" for a lone "-" or "e"; that must not clear the value.
    if (event.target.validity.badInput) return;
    setDraft(event.target.value);
    const next = parse(event.target.value);
    if (next !== undefined && !inRange(field, next)) return;
    const snapped = next === undefined ? undefined : snapToStep(field, next);
    if (snapped !== value) onCommit(snapped);
  };
  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        onChange={onChange}
        onBlur={() => setDraft(value?.toString() ?? "")}
        className="h-8 w-20 text-right tabular-nums"
      />
      <span className="w-4 text-xs text-subtle-foreground">{unit}</span>
    </div>
  );
}

const TRISTATE = { default: undefined, on: true, off: false } as const;
type TristateKey = keyof typeof TRISTATE;

function TristateSelect({
  value,
  labels,
  label,
  onChange,
}: {
  value: boolean | undefined;
  labels: { on: string; off: string };
  label: string;
  onChange: (value: boolean | undefined) => void;
}) {
  const key: TristateKey = value === undefined ? "default" : value ? "on" : "off";
  return (
    <Select
      value={key}
      onValueChange={(next) => onChange(TRISTATE[next as TristateKey])}
    >
      <SelectTrigger className={SETTINGS_INLINE_SELECT_CLASS} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value="default">bb default</SelectItem>
        <SelectItem value="on">{labels.on}</SelectItem>
        <SelectItem value="off">{labels.off}</SelectItem>
      </SelectContent>
    </Select>
  );
}

const ON_OFF = { on: "On", off: "Off" };

const PREVIEW: Record<Section, string> = {
  interface: "Sphinx of black quartz, judge my vow. 0123456789",
  code: "const ready = (a, b) => a !== b && b >= 0; // -> 0x1F <= 1/2",
};

function splitFallbacks(text: string): string[] | undefined {
  const names = text
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  return names.length ? names : undefined;
}

function FaceSettings({ section }: { section: Section }) {
  const settings = useFontSettings();
  const save = useSaveFontSettings();
  if (!settings)
    return (
      <SettingsList>
        <SettingsListMessage>Loading font settings…</SettingsListMessage>
      </SettingsList>
    );
  const face = settings[section];
  const name = section === "code" ? "Code" : "Interface";
  const update = (patch: Partial<Face>) =>
    save((current) => ({ ...current, [section]: { ...current[section], ...patch } }));
  const number = (
    field: NumericField,
    label: string,
    unit: string,
    placeholder: string,
  ) => (
    <SettingsListItem
      title={label}
      control={
        <NumberField
          field={field}
          value={face[field]}
          unit={unit}
          placeholder={placeholder}
          label={`${name} ${label.toLowerCase()}`}
          onCommit={(value) => update({ [field]: value })}
        />
      }
    />
  );
  const tristate = (
    field: "italic" | "ligatures" | "synthesis",
    label: string,
    labels: { on: string; off: string },
    description?: string,
  ) => (
    <SettingsListItem
      title={label}
      description={description}
      control={
        <TristateSelect
          value={face[field]}
          labels={labels}
          label={`${name} ${label.toLowerCase()}`}
          onChange={(value) => update({ [field]: value })}
        />
      }
    />
  );
  return (
    <SettingsList>
      <SettingsListItem
        title="Typeface"
        description="Must be installed on each device you open bb on."
        control={
          <FamilyInput
            section={section}
            value={face.family ?? ""}
            onCommit={(family) => update({ family: family || undefined })}
          />
        }
      />
      <SettingsListItem
        title="Fallback fonts"
        description={`Used in order when a character or the typeface is missing. Separate with commas; ${section === "code" ? "monospace" : "sans-serif"} always comes last.`}
        control={
          <CommitInput
            value={face.fallbacks?.join(", ") ?? ""}
            onCommit={(text) => update({ fallbacks: splitFallbacks(text) })}
            placeholder="None"
            aria-label={`${name} fallback fonts`}
            className="h-8 w-52"
          />
        }
      />
      {tristate("italic", "Style", { on: "Italic", off: "Normal" })}
      {number("size", "Size", "px", String(BB_DEFAULTS[section]))}
      {number("weight", "Weight", "", "400")}
      {number("lineHeight", "Line height", "%", "Auto")}
      {number("letterSpacing", "Character spacing", "%", "100")}
      {tristate("ligatures", "Ligatures", ON_OFF)}
      {tristate(
        "synthesis",
        "Faux bold and italic",
        ON_OFF,
        "Let the browser draw bold or italic when the typeface has no such style.",
      )}
      <SettingsListItem
        title="Preview"
        description={
          section === "code" ? (
            <pre className="mt-1 overflow-x-auto rounded-md border border-border bg-muted/40 p-2 text-xs">
              <code className="font-mono">{PREVIEW.code}</code>
            </pre>
          ) : (
            <p className="mt-1 text-sm text-foreground">{PREVIEW.interface}</p>
          )
        }
      />
      <SettingsListItem
        title="Reset to bb defaults"
        control={
          <Button
            variant="outline"
            size="sm"
            disabled={Object.keys(face).length === 0}
            onClick={() => save((current) => ({ ...current, [section]: {} }))}
          >
            Reset
          </Button>
        }
      />
    </SettingsList>
  );
}

function RenderingSettings() {
  const settings = useFontSettings();
  const save = useSaveFontSettings();
  if (!settings) return null;
  return (
    <SettingsList>
      <SettingsListItem
        title="Font smoothing"
        description="Thinner, lighter text on macOS. Other systems ignore it."
        control={
          <TristateSelect
            value={settings.smoothing}
            labels={ON_OFF}
            label="Font smoothing"
            onChange={(smoothing) => save((current) => ({ ...current, smoothing }))}
          />
        }
      />
    </SettingsList>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "font-style", component: FontStyle });
  app.slots.settingsSection({
    id: "interface",
    title: "Interface",
    description: "Menus, threads, messages and the rest of bb's text. Weight and line height also reach code unless Code sets its own.",
    component: () => <FaceSettings section="interface" />,
  });
  app.slots.settingsSection({
    id: "code",
    title: "Code",
    description: "Code blocks, diffs and file previews. Inline code and paths take the typeface but keep their size.",
    component: () => <FaceSettings section="code" />,
  });
  app.slots.settingsSection({
    id: "rendering",
    title: "Rendering",
    component: RenderingSettings,
  });
});
