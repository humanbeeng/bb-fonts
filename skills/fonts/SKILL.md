---
name: fonts
description: Change or reset bb's interface and code fonts set by the Fonts plugin, for desktop, iPad or phone, or recover when a font setting makes bb unreadable.
---

# Fonts plugin

The Fonts plugin sets bb's interface and code typefaces, sizes, weights, line
heights, spacing and ligatures. The person changes them in Settings → Appearance,
under Fonts, or on the Fonts plugin page. Settings live on the bb server, one
set per device type: `desktop`, `ipad` (iPads, and Android tablets) and
`phone` (iPhones, Android phones). Every window on a device type gets the same
values. It never changes the colour theme.

## Read the current settings

```sh
bb plugin rpc call fonts get --json
```

The result has `desktop` and, when set, `ipad` and `phone`. A missing `ipad`
or `phone` means that device uses Desktop's fonts. An empty section (`{}`)
means bb's own fonts are in use.

## Change settings from a script

`set` replaces one device type's settings at once, so read them first and send
that device's full object back. Ask which device the person means; a size
right for a Mac is usually too small for a phone.

```sh
cat > /tmp/fonts.json <<'JSON'
{
  "device": "phone",
  "settings": {
    "interface": { "family": "Inter", "size": 14 },
    "code": { "family": "JetBrains Mono", "lineHeight": 150, "ligatures": false },
    "smoothing": true
  }
}
JSON
bb plugin rpc call fonts set --input-file /tmp/fonts.json
```

To make iPad or Phone use Desktop's fonts again, send `"settings": null` for
it. Desktop can't be set to `null`.

Fields per section, all optional (leave one out to keep bb's value):
`family`, `fallbacks` (list of names, used after `family` and ignored
until `family` is set), `italic`, `size` (px: Interface 8 to 21, changing text only, not spacing or icons, and a
larger stored value draws at 21; Code 8 to 32),
`weight` (100 to 900), `lineHeight` (percent, 80 to 250), `letterSpacing`
(percent, 80 to 150, 100 is normal), `ligatures`, `synthesis` (faux bold and
italic). `smoothing` is global and only affects macOS. Values out of range are
refused.

## Reset everything

Reset Desktop to bb's fonts, then make iPad and Phone follow it:

```sh
for input in '{"device":"desktop","settings":{"interface":{},"code":{}}}' \
  '{"device":"ipad","settings":null}' '{"device":"phone","settings":null}'; do
  echo "$input" > /tmp/fonts.json
  bb plugin rpc call fonts set --input-file /tmp/fonts.json
done
```

## Recover when bb is unreadable

The reset above works from a terminal whatever bb looks like. If it fails,
turn the plugin off: its code unloads and bb's own fonts come back (reload
the bb window if they don't).

```sh
bb plugin disable fonts
```

Saved settings stay. Run `bb plugin enable fonts` and then the reset command
to clear them.
