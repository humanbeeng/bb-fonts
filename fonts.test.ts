import assert from "node:assert/strict";
import { test } from "node:test";
import { detectDevice, fontsFor, readDeviceFonts, fontSettingsSchema, snapToStep, inRange, fontsCss, fixedClassRules, quoteFamily, type FontSettings } from "./fonts.ts";

const css = (settings: Partial<FontSettings>) =>
  fontsCss({ interface: {}, code: {}, ...settings });

test("untouched settings emit no CSS, so installing changes nothing", () => {
  assert.equal(css({}), "");
  assert.equal(fontsCss(fontSettingsSchema.parse({})), "");
});

test("interface typeface sets --font-sans and always ends in the generic family", () => {
  const out = css({ interface: { family: "Inter Display", fallbacks: ["Helvetica Neue"] } });
  assert.match(out, /:root:root \{[^}]*--font-sans: "Inter Display", "Helvetica Neue", sans-serif;/);
});

test("a generic family the user added is not duplicated or quoted", () => {
  const out = css({ code: { family: "Berkeley Mono", fallbacks: ["monospace"] } });
  assert.match(out, /--font-mono: "Berkeley Mono", monospace;/);
});

test("each interface control maps to its declaration", () => {
  const out = css({
    interface: { size: 15, weight: 450, lineHeight: 140, letterSpacing: 102, italic: true, ligatures: false, synthesis: false },
    smoothing: true,
  });
  assert.match(out, /--text-sm: 0.937rem;/);
  // A ratio, not a length: children of other sizes must scale it to their own.
  assert.match(out, /--text-sm--line-height: 1.4;/);
  assert.match(out, /body \{[^}]*font-weight: 450;/);
  assert.match(out, /body \{[^}]*line-height: 1.4;/);
  assert.match(out, /body \{[^}]*letter-spacing: 0\.02em;/);
  assert.match(out, /body \{[^}]*font-style: italic;/);
  assert.match(out, /body \{[^}]*font-variant-ligatures: none;/);
  assert.match(out, /body \{[^}]*font-synthesis: none;/);
  assert.match(out, /body \{[^}]*-webkit-font-smoothing: antialiased;/);
});

test("code typeface reaches --font-mono and Pierre, which ignores --font-mono", () => {
  const out = css({ code: { family: "JetBrains Mono" } });
  assert.match(out, /--font-mono: "JetBrains Mono", monospace;/);
  assert.match(out, /--diffs-font-family: "JetBrains Mono", monospace;/);
});

test("code size and line height reach code blocks and outrank bb's inline diff sizes", () => {
  const out = css({ code: { size: 14, lineHeight: 150, ligatures: false } });
  assert.match(out, /pre code \{[^}]*font-size: 14px;[^}]*line-height: 1.5;/);
  assert.match(out, /\[style\*="--diffs-font-size"\] \{[^}]*--diffs-font-size: 14px !important;[^}]*--diffs-line-height: 21px !important;/);
  assert.match(out, /--diffs-font-features: "liga" 0, "calt" 0;/);
});

test("changing only the code size keeps bb's 1.5 diff line spacing", () => {
  assert.match(css({ code: { size: 16 } }), /--diffs-line-height: 24px !important;/);
});

test("hostile font names cannot break out of the declaration", () => {
  const hostile = [
    'Evil"; } body { display: none } :root { --x: "',
    "</style><script>alert(1)</script>",
    "a\\\"; }",
    "x\n}\nbody{color:red}",
  ];
  for (const name of hostile) {
    const quoted = quoteFamily(name);
    const unescaped = quoted.slice(1, -1).replace(/\\[0-9a-f]+ /g, "");
    assert.doesNotMatch(unescaped, /["'{};<>\n\\]/);
    const out = css({ interface: { family: name } });
    assert.equal(out.split("{").length, 2, `one rule only for ${JSON.stringify(name)}`);
    assert.doesNotMatch(out, /<\/style/i);
  }
});

test("schema rejects out-of-range values and unknown keys", () => {
  assert.equal(fontSettingsSchema.safeParse({ interface: { size: 400 } }).success, false);
  assert.equal(fontSettingsSchema.safeParse({ interface: { color: "red" } }).success, false);
  assert.equal(fontSettingsSchema.safeParse({ code: { weight: 450.5 } }).success, false);
});

test("typed values snap onto the step, and out-of-range values are caught before saving", () => {
  assert.equal(snapToStep("size", 13.3), 13.5);
  assert.equal(snapToStep("lineHeight", 142.6), 143);
  assert.equal(inRange("size", 1), false);
  assert.equal(inRange("weight", 1000), false);
  assert.equal(inRange("size", Number.NaN), false);
  assert.equal(fontSettingsSchema.safeParse({ interface: { size: 13.5, letterSpacing: 100 } }).success, true);
});

test("generic families stay bare keywords in the order given", () => {
  assert.match(css({ interface: { family: "system-ui" } }), /--font-sans: system-ui, sans-serif;/);
  assert.match(
    css({ code: { family: "ui-monospace", fallbacks: ["Menlo"] } }),
    /--font-mono: ui-monospace, "Menlo", monospace;/,
  );
});

test("names pasted with CSS quotes lose them instead of becoming part of the name", () => {
  const out = css({ code: { family: "'SF Mono'", fallbacks: ['"Fira Code"'] } });
  assert.match(out, /--font-mono: "SF Mono", "Fira Code", monospace;/);
});

test("interface style, spacing, ligatures and synthesis do not leak into code", () => {
  const out = css({ interface: { italic: true, letterSpacing: 110, ligatures: false, synthesis: false, weight: 300 } });
  const codeRule = out.slice(out.indexOf("code, pre"));
  assert.match(codeRule, /font-style: normal;/);
  assert.match(codeRule, /letter-spacing: 0em;/);
  assert.match(codeRule, /font-variant-ligatures: normal;/);
  assert.match(codeRule, /font-synthesis: weight style;/);
  assert.doesNotMatch(codeRule, /font-weight/);
  assert.match(css({ interface: { italic: true }, code: { italic: true } }), /code, pre[^}]*font-style: italic;/);
  assert.doesNotMatch(css({ interface: { size: 15 } }), /code, pre/);
});

test("interface size scales bb's text tokens only, never the root font size", () => {
  const out = css({ interface: { size: 18 } });
  assert.doesNotMatch(out, /(^|\s)font-size: [\d.]+%/m);
  // 18/13 of bb's 0.8125rem text-sm is 1.125rem (18px).
  assert.match(out, /:root:root \{[^}]*--text-sm: 1.125rem;/);
  assert.match(out, /:root:root \{[^}]*--text-xs: 1.038rem;/);
  // bb's fixed line heights grow with the text; its ratio ones already do.
  assert.match(out, /:root:root \{[^}]*--text-base--line-height: 1.904rem;/);
  assert.doesNotMatch(out, /^:root:root \{[^}]*--text-sm--line-height/);
  // Phones keep bb's larger sizes, scaled the same way.
  assert.match(out, /@media \(width<=767px\) and \(pointer:coarse\) \{\n:root:root \{[^}]*--text-sm: 1.298rem;/);
  assert.match(out, /:root \.text-\\\[13px\\\] \{\n  font-size: 18px;/);
});

test("a chosen line height replaces bb's fixed ones rather than being scaled", () => {
  const out = css({ interface: { size: 18, lineHeight: 150 } });
  assert.match(out, /--text-base--line-height: 1.5;/);
  assert.doesNotMatch(out, /--text-base--line-height: [\d.]+rem/);
});

test("an interface size above the cap, saved under the old limit, draws at the cap", () => {
  assert.equal(css({ interface: { size: 24 } }), css({ interface: { size: 21 } }));
  assert.match(css({ interface: { size: 32 } }), /--text-sm: 1.313rem;/);
  assert.ok(fontSettingsSchema.safeParse({ interface: { size: 24 } }).success);
});

test("a set interface size keeps the composer hint on one line; bb's default size leaves it alone", () => {
  assert.match(css({ interface: { size: 18 } }), /is-editor-empty:first-child::before \{[^}]*white-space: nowrap;/);
  assert.doesNotMatch(css({ interface: { family: "Inter" } }), /is-editor-empty/);
});

test("fallbacks without a typeface leave bb's own font alone", () => {
  // e.g. "Inter, system-ui" pasted, then bb default picked: the fallbacks stay saved but unused.
  assert.equal(css({ interface: { fallbacks: ["system-ui"] } }), "");
  assert.match(css({ interface: { family: "Inter", fallbacks: ["system-ui"] } }), /--font-sans: "Inter", system-ui, sans-serif;/);
});

test("bb's own size emits nothing", () => {
  assert.equal(css({ interface: { size: 13 } }), "");
});

test("bb's fixed text and line-height classes scale with the interface size", () => {
  const out = fixedClassRules(1.5);
  assert.match(out, /:root \.leading-5 \{\n  --tw-leading: 1.875rem;\n  line-height: 1.875rem;/);
  assert.match(out, /:root \.text-\\\[11px\\\] \{\n  font-size: 16.5px;/);
});

const UA = {
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ipadSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  androidPhone: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidTablet: "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("the device type comes from the device, so iPads that say they are a Mac are still iPads", () => {
  assert.equal(detectDevice({ platform: "MacIntel", maxTouchPoints: 0, userAgent: UA.mac }), "desktop");
  assert.equal(detectDevice({ platform: "MacIntel", maxTouchPoints: 5, userAgent: UA.ipadSafari }), "ipad");
  assert.equal(detectDevice({ platform: "iPad", maxTouchPoints: 5, userAgent: UA.ipadSafari }), "ipad");
  assert.equal(detectDevice({ platform: "iPhone", maxTouchPoints: 5, userAgent: UA.iphone }), "phone");
  assert.equal(detectDevice({ platform: "Linux armv81", maxTouchPoints: 5, userAgent: UA.androidPhone }), "phone");
  assert.equal(detectDevice({ platform: "Linux armv81", maxTouchPoints: 5, userAgent: UA.androidTablet }), "ipad");
  // Touchscreen laptops are desktops.
  assert.equal(detectDevice({ platform: "Win32", maxTouchPoints: 10, userAgent: UA.windows }), "desktop");
});

test("the single record saved before per-device fonts becomes Desktop's, and every device draws it", () => {
  const saved = { interface: { family: "Source Sans 3", fallbacks: ["SF Pro Text"], size: 15 }, code: { family: "SF Mono" }, smoothing: true };
  const warnings: string[] = [];
  const all = readDeviceFonts({ desktop: saved, ipad: undefined, phone: undefined }, (m) => warnings.push(m));
  assert.deepEqual(all, { desktop: saved });
  assert.deepEqual(warnings, []);
  const desktopCss = fontsCss(fontsFor(all, "desktop"));
  assert.notEqual(desktopCss, "");
  assert.equal(fontsCss(fontsFor(all, "ipad")), desktopCss);
  assert.equal(fontsCss(fontsFor(all, "phone")), desktopCss);
});

test("a device with its own record draws it and leaves the others alone", () => {
  const all = readDeviceFonts(
    { desktop: { interface: { size: 15 } }, ipad: undefined, phone: { interface: { size: 18 } } },
    () => {},
  );
  assert.equal(fontsFor(all, "phone").interface.size, 18);
  assert.equal(fontsFor(all, "ipad").interface.size, 15);
  assert.equal(fontsFor(all, "desktop").interface.size, 15);
});

test("a saved record that no longer validates is named and skipped, not drawn", () => {
  const warnings: string[] = [];
  const all = readDeviceFonts(
    { desktop: { interface: { size: 15 } }, ipad: { interface: { color: "red" } }, phone: null },
    (m) => warnings.push(m),
  );
  assert.equal(all.ipad, undefined);
  assert.equal(fontsFor(all, "ipad").interface.size, 15);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /iPad/);
  assert.deepEqual(readDeviceFonts({ desktop: { interface: { size: 400 } }, ipad: undefined, phone: undefined }, () => {}).desktop, { interface: {}, code: {} });
});
