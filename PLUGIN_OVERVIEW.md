Pick the fonts bb uses for its interface and for code, without touching your
colour theme.

## What you get

- A **Fonts** section on Settings → Appearance, also on its own page under
  plugins, with two parts, Interface and Code.
- For each: typeface (a searchable list of the fonts on your computer in
  Chrome and bb desktop, or any name you type), style, size, weight, line height, character spacing,
  ligatures, fallback fonts and faux bold and italic.
- A font smoothing switch for macOS.
- Separate fonts for desktop, iPad and phone, each editable from any device.
  iPad and phone use the desktop fonts until you change them.
- Changes show at once in every open bb window, with a preview under each
  section.
- One reset per section brings back bb's own fonts.

## How it works

Settings are stored in this plugin's storage on your bb server, one set per
device type, so every desktop gets the desktop fonts, every iPad the iPad
fonts and every phone the phone fonts. The font itself must be installed on
each device. A setting you never touch leaves bb's own value alone, so
installing the plugin changes nothing until you pick something.

Nothing leaves your bb server. No account, key or external service.

## For agents

The bundled skill shows how to read, change and reset the settings with
`bb plugin rpc call fonts`, and how to recover with `bb plugin disable fonts`
if a setting makes bb unreadable.
