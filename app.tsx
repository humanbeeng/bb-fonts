import { useEffect, useState, type ChangeEvent, type ComponentProps } from "react";
import { createPortal } from "react-dom";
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
  SettingsSection,
  SettingsListItem,
  SettingsListMessage,
} from "@/components/ui/settings-section";
import { rpcContract } from "./contract";
import { FontPicker } from "./font-picker";
import {
  BB_DEFAULTS,
  INTERFACE_SIZE_MAX,
  inRange,
  snapToStep,
  splitNames,
  fontSettingsSchema,
  fontsCss,
  LIMITS,
  type Face,
  type FontSettings,
  type NumericField,
  type Section,
} from "./fonts";

// Each save sends the whole settings object. Two saves in the same task (a
// script clicking both Reset buttons) would each build on the same render, and
// the second would undo the first, so saves build on the newest settings this
// window has seen or sent instead. Separate human clicks re-render in between.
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
  const css = settings ? fontsCss(settings) : "";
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

// Typing a partial name would flash bb's fallback font on every keystroke, so
// text applies on Enter or blur.
function CommitInput({
  value,
  onCommit,
  ...props
}: { value: string; onCommit: (value: string) => void } & Omit<
  ComponentProps<"input">,
  "value" | "onChange"
>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft.trim() !== value) onCommit(draft.trim());
  };
  return (
    <Input
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && commit()}
    />
  );
}

function NumberField({
  field,
  value,
  placeholder,
  unit,
  label,
  max = LIMITS[field].max,
  onCommit,
}: {
  field: NumericField;
  value: number | undefined;
  placeholder: string;
  unit: string;
  label: string;
  max?: number;
  onCommit: (value: number | undefined) => void;
}) {
  const { min, step } = LIMITS[field];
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
    if (next !== undefined && (!inRange(field, next) || next > max)) return;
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
  const names = splitNames(text);
  return names.length ? names : undefined;
}

function FaceSettings({
  section,
  title,
  description,
}: {
  section: Section;
  title: string;
  description: string;
}) {
  const settings = useFontSettings();
  const save = useSaveFontSettings();
  if (!settings)
    return (
      <SettingsList title={title} description={description}>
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
    max?: number,
  ) => (
    <SettingsListItem
      title={label}
      description={max === undefined ? undefined : `${LIMITS[field].min} to ${max} ${unit}.`}
      control={
        <NumberField
          field={field}
          // A size saved before the cap shows as what bb actually draws.
          value={face[field] === undefined || max === undefined ? face[field] : Math.min(face[field], max)}
          max={max}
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
    <SettingsList title={title} description={description}>
      <SettingsListItem
        title="Typeface"
        description="Must be installed on each device you open bb on."
        control={
          <FontPicker
            section={section}
            value={face.family}
            label={`${name} typeface`}
            onChange={update}
          />
        }
      />
      <SettingsListItem
        title="Fallback fonts"
        description={`${face.family ? "" : "Set a typeface first. "}Used after the typeface, in order, when it's missing or lacks a character. Separate with commas; ${section === "code" ? "monospace" : "sans-serif"} always comes last.`}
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
      {number(
        "size",
        "Size",
        "px",
        String(BB_DEFAULTS[section]),
        section === "interface" ? INTERFACE_SIZE_MAX : LIMITS.size.max,
      )}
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
    <SettingsList title="Rendering">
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

function FontsSettings() {
  return (
    <div className="space-y-6">
      <FaceSettings
        section="interface"
        title="Interface"
        description="Menus, threads, messages and the rest of bb's text. Weight and line height also reach code unless Code sets its own."
      />
      <FaceSettings
        section="code"
        title="Code"
        description="Code blocks, diffs and file previews. Inline code and paths take the typeface but keep their size."
      />
      <RenderingSettings />
    </div>
  );
}

// bb has no slot on its Appearance page, so the overlay adds a Fonts section
// after bb's own Appearance section. bb's settings search scrolls to
// section[data-settings-anchor], which makes that attribute the steadiest
// hook on the page. If bb renames it or the route, the section just isn't
// drawn there, and the plugin's own settings page still has every control.
const APPEARANCE_PATH = "/settings/appearance";
const APPEARANCE_ANCHOR = 'section[data-settings-anchor="Appearance"]';

function AppearanceFonts() {
  const pluginId = experimental_usePluginId();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const section = document.createElement("div");
    // Plugin styles only apply inside an element marked with the plugin's id.
    section.dataset.bbPluginRoot = "";
    section.dataset.bbPlugin = pluginId;
    // Plugins that add their own Appearance section (Motion) place it after
    // every [data-plugin-section] that follows the anchor, so Fonts stays first.
    section.dataset.pluginSection = "fonts";
    let frame = 0;
    const sync = () => {
      frame = 0;
      const anchor = location.pathname.endsWith(APPEARANCE_PATH)
        ? document.querySelector(APPEARANCE_ANCHOR)
        : null;
      if (!anchor) {
        section.remove();
        setHost(null);
        return;
      }
      // Moved, never recreated: a section another plugin puts next to it
      // can't make this one duplicate or remount and lose an open picker.
      if (section.previousElementSibling !== anchor) anchor.after(section);
      setHost(section);
    };
    // bb swaps pages without telling plugins; DOM changes are the only signal.
    const observer = new MutationObserver(() => {
      frame ||= requestAnimationFrame(sync);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      section.remove();
    };
  }, [pluginId]);
  if (!host) return null;
  return createPortal(
    <SettingsSection title="Fonts" bodyClassName="rounded-none border-0 bg-transparent p-0">
      <FontsSettings />
    </SettingsSection>,
    host,
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "font-style", component: FontStyle });
  app.slots.experimental_appOverlay({ id: "appearance-fonts", component: AppearanceFonts });
  app.slots.settingsSection({ id: "fonts", component: FontsSettings });
});
