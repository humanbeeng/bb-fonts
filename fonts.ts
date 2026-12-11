import { z } from "zod";

// Every field is optional: an absent field means "leave bb's own value alone",
// so a fresh install emits no CSS at all.
const tristate = z.boolean().optional();

export const LIMITS = {
  size: { min: 8, max: 32, step: 0.5 },
  weight: { min: 100, max: 900, step: 1 },
  lineHeight: { min: 80, max: 250, step: 1 },
  letterSpacing: { min: 80, max: 150, step: 1 },
} as const;
export type NumericField = keyof typeof LIMITS;

const ranged = (field: NumericField) => {
  const base = z.number().min(LIMITS[field].min).max(LIMITS[field].max);
  return (LIMITS[field].step === 1 ? base.int() : base).optional();
};

export function inRange(field: NumericField, value: number): boolean {
  return value >= LIMITS[field].min && value <= LIMITS[field].max;
}

export function snapToStep(field: NumericField, value: number): number {
  return Math.round(value / LIMITS[field].step) * LIMITS[field].step;
}

export const faceSchema = z
  .object({
    family: z.string().trim().min(1).max(200).optional(),
    fallbacks: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
    italic: tristate,
    size: ranged("size"),
    weight: ranged("weight"),
    lineHeight: ranged("lineHeight"),
    letterSpacing: ranged("letterSpacing"),
    ligatures: tristate,
    synthesis: tristate,
  })
  .strict();

export const fontSettingsSchema = z
  .object({
    interface: faceSchema.default({}),
    code: faceSchema.default({}),
    smoothing: tristate,
  })
  .strict();

export type Face = z.infer<typeof faceSchema>;
export type FontSettings = z.infer<typeof fontSettingsSchema>;
export type Section = "interface" | "code";

export const EMPTY_SETTINGS: FontSettings = { interface: {}, code: {} };

export const DEVICES = ["desktop", "ipad", "phone"] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_LABELS: Record<Device, string> = {
  desktop: "Desktop",
  ipad: "iPad",
  phone: "Phone",
};

// A device type without its own record draws Desktop's.
export const deviceFontsSchema = z
  .object({
    desktop: fontSettingsSchema,
    ipad: fontSettingsSchema.optional(),
    phone: fontSettingsSchema.optional(),
  })
  .strict();
export type DeviceFonts = z.infer<typeof deviceFontsSchema>;

export function fontsFor(all: DeviceFonts, device: Device): FontSettings {
  return all[device] ?? all.desktop;
}

// Decided by the device, not the window, so an iPad in Split View or a narrow
// desktop window keeps its own fonts.
export function detectDevice({
  platform,
  maxTouchPoints,
  userAgent,
}: Pick<Navigator, "platform" | "maxTouchPoints" | "userAgent">): Device {
  // bb's own iPad check (its composer). iPadOS Safari and bb's iOS app on an
  // iPad say they are a Mac; only the touch points give them away.
  if (platform === "iPad" || (platform === "MacIntel" && maxTouchPoints > 2)) return "ipad";
  if (/\b(iPhone|iPod)\b|Mobi/.test(userAgent)) return "phone";
  // Android tablets are the Android devices without "Mobile" in their user
  // agent; tablet sizes suit them better than desktop ones.
  if (/\bAndroid\b/.test(userAgent)) return "ipad";
  return "desktop";
}

// One stored value per device type. A value that no longer validates is
// skipped (Desktop falls back to bb's fonts, the others to Desktop) and named,
// because the next save of that device replaces it.
export function readDeviceFonts(
  stored: Record<Device, unknown>,
  warn: (message: string) => void,
): DeviceFonts {
  const all: DeviceFonts = { desktop: EMPTY_SETTINGS };
  for (const device of DEVICES) {
    const value = stored[device];
    if (value === undefined || value === null) continue;
    const parsed = fontSettingsSchema.safeParse(value);
    if (parsed.success) all[device] = parsed.data;
    else warn(`Ignoring saved ${DEVICE_LABELS[device]} font settings that no longer validate: ${parsed.error.message}`);
  }
  return all;
}

const GENERIC = { interface: "sans-serif", code: "monospace" } as const;

export const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

// Names come from the user and from queryLocalFonts(); quoting with every
// character outside a safe set escaped as a CSS hex escape means no name can
// close the string, the declaration, the rule or the <style> element.
export function quoteFamily(name: string): string {
  const escaped = Array.from(name.trim(), (char) =>
    /[\p{L}\p{N} _.-]/u.test(char)
      ? char
      : `\\${char.codePointAt(0)!.toString(16)} `,
  ).join("");
  return `"${escaped}"`;
}

// People paste names straight from CSS ('SF Mono', "Fira Code"); kept, the
// quotes would become part of a family name no font has.
export function unquote(name: string): string {
  return name.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
}

export function splitNames(text: string): string[] {
  return text.split(",").map(unquote).filter(Boolean);
}

// A pasted CSS stack ("Inter, system-ui") would otherwise be saved as one
// family name that no font has.
export function parseTypeface(text: string): Pick<Face, "family" | "fallbacks"> {
  const [family, ...fallbacks] = splitNames(text);
  return fallbacks.length ? { family, fallbacks } : { family };
}

// Generic families (system-ui, ui-monospace) are keywords: quoted they stop
// meaning the system font, so they stay bare and in the order given.
// Fallbacks follow the chosen typeface; without one they would replace bb's
// own font, so they only apply once a typeface is set.
export function fontStack(section: Section, face: Face): string | null {
  if (!face.family) return null;
  const names = [face.family, ...(face.fallbacks ?? [])]
    .map((name) => (name ? unquote(name) : ""))
    .filter(Boolean);
  if (!names.length) return null;
  const parts = names.map((name) =>
    GENERIC_FAMILIES.has(name.toLowerCase()) ? name.toLowerCase() : quoteFamily(name),
  );
  if (!parts.includes(GENERIC[section])) parts.push(GENERIC[section]);
  return parts.join(", ");
}

function textDeclarations(face: Face): string[] {
  const out: string[] = [];
  if (face.italic !== undefined)
    out.push(`font-style: ${face.italic ? "italic" : "normal"};`);
  if (face.weight !== undefined) out.push(`font-weight: ${face.weight};`);
  if (face.letterSpacing !== undefined)
    out.push(`letter-spacing: ${round((face.letterSpacing - 100) / 100)}em;`);
  if (face.ligatures !== undefined)
    out.push(`font-variant-ligatures: ${face.ligatures ? "normal" : "none"};`);
  if (face.synthesis !== undefined)
    out.push(`font-synthesis: ${face.synthesis ? "weight style" : "none"};`);
  return out;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function rule(selector: string, body: string[]): string {
  return body.length ? `${selector} {\n  ${body.join("\n  ")}\n}\n` : "";
}

// bb's own sizes, used to turn a chosen size into a scale and to work out
// line heights the user left alone. Interface: Tailwind `text-sm`. Code:
// `text-xs` code blocks and the 12px bb gives Pierre diffs.
export const BB_DEFAULTS = { interface: 13, code: 12 } as const;

// Above this, bb's fixed-height rows start to cut text (measured live on bb
// 0.51: the composer's 24px footer labels clip at 22). Settings saved under
// the old 32 limit are clamped when drawn, so they still parse and render.
export const INTERFACE_SIZE_MAX = 21;

// Every bb-internal hook lives here; a bb release that renames one breaks
// only that control.
// - :root:root outranks the active theme's `:root` / `.dark` blocks.
// - Text sizes come from Tailwind's --text-* tokens, so scaling those (not
//   the root font size, which every rem of spacing also follows) resizes text
//   and leaves the layout alone. Line heights come from --text-*--line-height.
// - Diffs and file previews set --diffs-font-size/--diffs-line-height inline
//   on their wrapper, so only !important on that wrapper outranks them.
// - Pierre ignores --font-mono; it reads --diffs-font-family.
const ROOT = ":root:root";
const TEXT_TOKENS = ["2xs", "xs", "sm", "base", "lg", "xl", "2xl"];
// bb's own token values (bb 0.51), in rem: [size, line height]. A null line
// height is a ratio in bb's CSS, which already follows the size.
type TextScale = Record<string, [number, number | null]>;
const BB_TEXT: TextScale = {
  "2xs": [0.625, 0.875],
  xs: [0.75, null],
  sm: [0.8125, null],
  base: [0.9375, 1.375],
  lg: [1.125, null],
  xl: [1.25, null],
  "2xl": [1.5, null],
  "3xl": [1.875, null],
  "4xl": [2.25, null],
  "5xl": [3, null],
  "6xl": [3.75, null],
  "7xl": [4.5, null],
  "8xl": [6, null],
  "9xl": [8, null],
};
// bb swaps in larger small sizes on phones, under this exact query; without
// a copy of it, :root:root would hold phones at the desktop sizes.
const BB_TEXT_PHONE_QUERY = "@media (width<=767px) and (pointer:coarse)";
const BB_TEXT_PHONE: TextScale = {
  "2xs": [0.6875, 0.9375],
  xs: [0.875, 1.25],
  sm: [0.9375, 1.375],
  base: [1, 1.5],
};
// Text bb sizes with arbitrary values instead of tokens, in px (bb 0.51's app,
// none with a size variant).
const BB_FIXED_TEXT: [string, number][] = [
  [".text-\\[9px\\]", 9],
  [".text-\\[10px\\]", 10],
  [".text-\\[11px\\]", 11],
  [".text-\\[13px\\]", 13],
  [".text-\\[0\\.8rem\\]", 12.8],
];

// bb's fixed line heights (Tailwind leading-N, in rem; bb 0.51 uses 4 to 6,
// a bundled plugin 3.5). They followed the
// root font size before and must follow the text now, or a bigger line no
// longer fits and truncated labels cut off their descenders. --tw-leading is
// set too because text-* utilities read it ahead of their own line height.
const BB_FIXED_LEADING: [string, number][] = [
  [".leading-3\\.5", 0.875],
  [".leading-4", 1],
  [".leading-5", 1.25],
  [".leading-6", 1.5],
];

// The composer's hint is a zero-height overlay (Tiptap's placeholder). Bigger
// text wraps it past the composer's fixed minimum height, where it is cut, so
// it is laid over the empty line as one line that ends in an ellipsis.
const COMPOSER_HINT = ":root [data-promptbox] .ProseMirror p.is-editor-empty:first-child";

// These overrides outrank Tailwind utilities, variants included. bb 0.51
// never pairs these classes with a size or line-height variant, so nothing is
// guarded. If it ever does, scale that variant inside its own media query
// rather than skipping the element.
export function fixedClassRules(scale: number): string {
  return (
    BB_FIXED_TEXT.map(([cls, px]) =>
      rule(`:root ${cls}`, [`font-size: ${round(px * scale)}px;`]),
    ).join("") +
    BB_FIXED_LEADING.map(([cls, rem]) => {
      const height = `${round(rem * scale)}rem`;
      return rule(`:root ${cls}`, [
        `--tw-leading: ${height};`,
        `line-height: ${height};`,
      ]);
    }).join("")
  );
}

function textTokens(
  table: TextScale,
  scale: number | undefined,
  lineHeight: number | undefined,
): string[] {
  const out: string[] = [];
  for (const [token, [size, height]] of Object.entries(table)) {
    if (scale !== undefined) out.push(`--text-${token}: ${round(size * scale)}rem;`);
    if (lineHeight !== undefined && TEXT_TOKENS.includes(token))
      out.push(`--text-${token}--line-height: ${lineHeight};`);
    else if (scale !== undefined && height !== null)
      out.push(`--text-${token}--line-height: ${round(height * scale)}rem;`);
  }
  return out;
}
const PIERRE = '[style*="--diffs-font-size"]';
const CODE_BLOCK = "pre code";
const CODE_TEXT = `code, pre, kbd, samp, .font-mono, ${PIERRE}`;

// The body rule's values inherit into code, so where only the Interface
// section sets one, code gets bb's normal value back. Weight and line height
// still inherit: forcing 400 would also flatten bb's bold monospace labels.
const CODE_NORMAL: Face = { italic: false, letterSpacing: 100, ligatures: true, synthesis: true };

export function fontsCss(settings: FontSettings): string {
  const ui = settings.interface;
  const code = settings.code;
  const root: string[] = [];
  const body = textDeclarations(ui);
  const shielded = Object.entries(CODE_NORMAL).filter(
    ([key]) => ui[key as keyof Face] !== undefined,
  );
  const codeText = textDeclarations({ ...Object.fromEntries(shielded), ...code });
  const codeBlock: string[] = [];
  const pierre: string[] = [];

  const uiStack = fontStack("interface", ui);
  if (uiStack) root.push(`--font-sans: ${uiStack};`);
  const codeStack = fontStack("code", code);
  if (codeStack)
    root.push(`--font-mono: ${codeStack};`, `--diffs-font-family: ${codeStack};`);

  // bb's own size needs no overrides at all.
  const scale =
    ui.size === undefined || ui.size === BB_DEFAULTS.interface
      ? undefined
      : Math.min(ui.size, INTERFACE_SIZE_MAX) / BB_DEFAULTS.interface;
  const ratio = ui.lineHeight === undefined ? undefined : round(ui.lineHeight / 100);
  root.push(...textTokens(BB_TEXT, scale, ratio));
  const phone = textTokens(BB_TEXT_PHONE, scale, ratio);
  if (ratio !== undefined) body.push(`line-height: ${ratio};`);
  const fixed =
    scale === undefined
      ? ""
      : fixedClassRules(scale) +
        rule(COMPOSER_HINT, ["position: relative;"]) +
        rule(`${COMPOSER_HINT}::before`, [
          "position: absolute;",
          "inset-inline: 0;",
          "top: 0;",
          "float: none;",
          "height: auto;",
          "white-space: nowrap;",
          "overflow: hidden;",
          "text-overflow: ellipsis;",
        ]);
  if (settings.smoothing !== undefined)
    body.push(
      `-webkit-font-smoothing: ${settings.smoothing ? "antialiased" : "auto"};`,
      `-moz-osx-font-smoothing: ${settings.smoothing ? "grayscale" : "auto"};`,
    );

  const codeSize = code.size ?? BB_DEFAULTS.code;
  if (code.size !== undefined) {
    codeBlock.push(`font-size: ${code.size}px;`);
    pierre.push(`--diffs-font-size: ${code.size}px !important;`);
  }
  if (code.lineHeight !== undefined) {
    codeBlock.push(`line-height: ${round(code.lineHeight / 100)};`);
    pierre.push(
      `--diffs-line-height: ${Math.round((codeSize * code.lineHeight) / 100)}px !important;`,
    );
  } else if (code.size !== undefined) {
    // Keep bb's 12px/18px proportion when only the size changes.
    pierre.push(`--diffs-line-height: ${Math.round(codeSize * 1.5)}px !important;`);
  }
  if (code.ligatures !== undefined)
    root.push(
      `--diffs-font-features: ${code.ligatures ? "normal" : '"liga" 0, "calt" 0'};`,
    );

  return (
    rule(ROOT, root) +
    (phone.length ? `${BB_TEXT_PHONE_QUERY} {\n${rule(ROOT, phone)}}\n` : "") +
    fixed +
    rule("body", body) +
    rule(CODE_TEXT, codeText) +
    rule(CODE_BLOCK, codeBlock) +
    rule(PIERRE, pierre)
  );
}
