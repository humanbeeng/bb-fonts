# bb Fonts

A [bb](https://getbb.app) plugin that sets the fonts for bb's interface and
code text from a Settings page, with live preview. Your colour theme is never
touched.

## Install

```sh
bb plugin install git:https://github.com/humanbeeng/bb-fonts.git@main
```

Then open **Settings → Appearance**. **Fonts** sits directly under bb's own
Appearance card. The same controls are also on **Settings → Fonts**, under
plugins in the settings sidebar. Change any value and every open bb window
updates at once.

## Desktop, iPad and phone

Each device type keeps its own fonts, so a size that suits the Mac doesn't
have to suit the phone. The **Fonts for** switch at the top of the settings
opens on the device you're using and says which one that is; pick another to
edit its fonts from here.

- **iPad**: iPads, in Safari or bb's iOS app, including Split View. Android
  tablets use the iPad fonts too.
- **Phone**: iPhones and Android phones.
- **Desktop**: everything else, touchscreen laptops included.

The device decides, not the window size: a narrow desktop window keeps the
Desktop fonts. iPad and Phone use Desktop's fonts until you change one of
their values; that first change starts from Desktop's. **Follow Desktop**
drops their own fonts and goes back to Desktop's.

## What each setting does

Two sections, **Interface** (all of bb's text) and **Code** (code blocks,
diffs, file previews, paths). Each has:

| Setting | Notes |
| --- | --- |
| Typeface | Opens a searchable list of the fonts on this computer, each drawn in its own typeface (the list needs Chrome or bb desktop). Type any name to use one that isn't listed, or paste a CSS stack (`Inter, system-ui`) to set the typeface and its fallbacks at once. The font must be installed on each device. |
| Fallback fonts | Comma separated, used in order after the typeface, so they apply only once a typeface is set. Generic names such as `system-ui` work. `sans-serif` or `monospace` is added last if missing. |
| Style | Normal or italic. |
| Size | Pixels. Interface size (8 to 21) changes the size of bb's text only; spacing, icons and widths stay as they are. Above 21, bb's fixed-height rows start to cut text, so a larger size saved earlier is drawn at 21. Code size applies to code blocks, diffs and file previews; inline code keeps the interface size. |
| Weight | 100 to 900. |
| Line height | Percent of the font size. |
| Character spacing | Percent; 100 is normal. |
| Ligatures | On or off. |
| Faux bold and italic | Lets the browser draw bold or italic when the font has none. |

Plus one global **Font smoothing** setting (macOS only). Every value starts
at "bb default", which emits no CSS at all. Interface weight and line height
also reach code unless the Code section sets its own; the other Interface
settings stay out of code.

## Scripting and recovery

```sh
bb plugin rpc call fonts get --json   # {"desktop": {...}, "ipad"?: {...}, "phone"?: {...}}
bb plugin rpc call fonts set --input-file settings.json   # {"device": "phone", "settings": {...} or null}
bb plugin disable fonts   # unloads the plugin; reload bb if its fonts linger
```

The bundled skill (`skills/fonts/SKILL.md`) documents the settings shape.

## How it works

- `fonts.ts`: the settings schema and the CSS generator. Every bb-internal
  hook it relies on (CSS variables, the diff viewer's inline sizes) is listed
  in one place there, so a bb release that renames one breaks only that
  control.
- `server.ts`, `contract.ts`: `get` and `set` over plugin RPC, stored in the
  plugin's key-value storage, one key per device type. Desktop keeps the
  `settings` key that earlier versions wrote, so their saved fonts became
  Desktop's unchanged. `set` saves one device type and invalidates the `get`
  read so every window and device refreshes.
- `app.tsx`: an app overlay that keeps one `<style>` element in each bb
  window in step with that device type's settings (`detectDevice` in
  `fonts.ts`, which reuses bb's own iPad check), the settings controls on the plugin page,
  and a second overlay that places the same controls on Settings → Appearance,
  directly after bb's `section[data-settings-anchor="Appearance"]`, marked
  `data-plugin-section="fonts"` so other plugins can place their own section
  after it. If bb renames that anchor or the route, the Appearance copy is not
  drawn and the plugin page still works.
- `font-picker.tsx`, `picker-rows.ts`: the searchable typeface picker, and the
  rules for which row Enter picks.

## Develop

```sh
npm install
npx tsc -p .
node --test --test-concurrency=4 fonts.test.ts picker-rows.test.ts
bb plugin build
```

`components/ui/` is vendored from bb's component registry
(`npx shadcn add @bb/<name>`); edit freely.

## License

MIT
