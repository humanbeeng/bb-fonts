# bb Fonts

A [bb](https://getbb.app) plugin that sets the fonts for bb's interface and
code text from a Settings page, with live preview. Your colour theme is never
touched.

## Install

```sh
bb plugin install git:https://github.com/humanbeeng/bb-fonts.git@main
```

Then open **Settings**, pick **Fonts** under plugins in the settings sidebar,
and change any value. Every open bb window updates at once.

## What each setting does

Two sections, **Interface** (all of bb's text) and **Code** (code blocks,
diffs, file previews, paths). Each has:

| Setting | Notes |
| --- | --- |
| Typeface | Type a name, or **Choose…** to list the fonts on this computer (Chrome and bb desktop only). The font must be installed on each device. |
| Fallback fonts | Comma separated, used in order. Generic names such as `system-ui` work. `sans-serif` or `monospace` is added last if missing. |
| Style | Normal or italic. |
| Size | Pixels. Interface size scales the whole UI. Code size applies to code blocks, diffs and file previews; inline code keeps the interface size. |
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
bb plugin rpc call fonts get --json
bb plugin rpc call fonts set --input-file settings.json
bb plugin disable fonts   # unloads the plugin; reload bb if its fonts linger
```

The bundled skill (`skills/fonts/SKILL.md`) documents the settings shape.

## How it works

- `fonts.ts`: the settings schema and the CSS generator. Every bb-internal
  hook it relies on (CSS variables, the diff viewer's inline sizes) is listed
  in one place there, so a bb release that renames one breaks only that
  control.
- `server.ts`, `contract.ts`: `get` and `set` over plugin RPC, stored in the
  plugin's key-value storage. `set` invalidates the `get` read so every
  window and device refreshes.
- `app.tsx`: an app overlay that keeps one `<style>` element in each bb
  window in step with the settings, and the three Settings sections.

## Develop

```sh
npm install
npx tsc -p .
node --test --test-concurrency=4 fonts.test.ts
bb plugin build
```

`components/ui/` is vendored from bb's component registry
(`npx shadcn add @bb/<name>`); edit freely.

## License

MIT
