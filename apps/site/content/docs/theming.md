---
title: Theming
nav: Theming
description: Style the Shadow DOM explorer and picker with --gonja-* CSS custom properties, dark mode, formal radii, and Payload CMS tokens.
---

# Theming

Gonja's explorer and picker live inside Shadow DOM so your host stylesheet cannot accidentally break buttons, inputs, or scroll containers. Customization flows cleanly across the Shadow DOM boundary via 31 inherited `--gonja-*` CSS custom properties exported in `THEME_TOKENS`.

## Basic customization

Set `--gonja-*` properties on `:root` or on the container wrapping `<GonjaExplorer>` / `mountExplorer`:

```css title="theme.css"
.assets-shell {
  --gonja-bg: #f7f8fb;
  --gonja-surface: #ffffff;
  --gonja-surface-2: #f1f3f8;
  --gonja-border: #e2e6ef;
  --gonja-fg: #0f1424;
  --gonja-accent: #5146e5;
  --gonja-accent-hover: #4338ca;
  --gonja-accent-fg: #ffffff;
  --gonja-accent-soft: #eef0ff;
  --gonja-accent-ink: #3730a3;
  --gonja-font-sans: 'Inter Variable', 'Vazirmatn Variable', system-ui, sans-serif;
  --gonja-font-mono: 'JetBrains Mono Variable', ui-monospace, monospace;
}
```

## Formal and compact radii

Gonja defaults to soft modern corners (`10px` / `7px` / `14px`). For enterprise consoles or formal editorial admins, tighten the three radius tokens:

```css title="formal-radii.css"
.assets-formal {
  --gonja-radius-sm: 2px;
  --gonja-radius: 4px;
  --gonja-radius-lg: 6px;
}
```

## Dark theme

Override the surface, border, foreground, and `--gonja-color-scheme: dark` tokens (setting `--gonja-color-scheme` ensures native scrollbars and form controls match):

```css title="dark.css"
[data-theme='dark'] .assets-shell {
  --gonja-color-scheme: dark;
  --gonja-bg: #12141d;
  --gonja-surface: #1a1d29;
  --gonja-surface-2: #232736;
  --gonja-surface-3: #2e3346;
  --gonja-border: #2f3346;
  --gonja-border-strong: #474d65;
  --gonja-fg: #f2f3ff;
  --gonja-fg-2: #daddea;
  --gonja-muted: #a8afc6;
  --gonja-faint: #8a90a8;
  --gonja-accent: #7468f0;
  --gonja-accent-hover: #8a7ffa;
  --gonja-accent-fg: #ffffff;
  --gonja-accent-soft: #2d2a52;
  --gonja-accent-ink: #c6bfff;
  --gonja-danger: #f36570;
  --gonja-danger-soft: #4a2a33;
  --gonja-success: #5cd6b4;
  --gonja-success-soft: #113f3a;
  --gonja-warning: #f3be71;
  --gonja-warning-soft: #47351e;
  --gonja-overlay: rgb(8 9 20 / 0.66);
  --gonja-shadow: 0 1px 2px rgb(0 0 0 / 0.4);
  --gonja-shadow-lg: 0 24px 48px -12px rgb(0 0 0 / 0.6);
}
```

## Inheriting tokens in modal pickers (`themeRoot`)

Because `openPicker()` mounts its modal host on `document.body`, variables set only on a nested container won't automatically reach the modal unless you pass `themeRoot`:

```ts
const client = createClient({
  baseUrl: '/api/gonja',
  themeRoot: document.querySelector<HTMLElement>('.assets-shell')!,
})
```

Gonja reads the computed `--gonja-*` values from `themeRoot` and applies them to the modal host.

## Payload CMS theme bridge

Import `@gonja/ui/payload.css` once in your Payload admin CSS and optionally add the `gonja-payload` class to your container. It maps Payload's `--theme-*` and `--style-radius-*` tokens automatically and responds to `html[data-theme="dark"]`. See [Payload CMS v3](/docs/payload/).

## Complete token reference (`THEME_TOKENS`)

| Token                   | Default (light)              | Purpose                                                  |
| ----------------------- | ---------------------------- | -------------------------------------------------------- |
| `--gonja-bg`            | `#f7f8fa`                    | App shell and sidebar background                         |
| `--gonja-surface`       | `#ffffff`                    | Primary cards, toolbar, drawers, dialogs                 |
| `--gonja-surface-2`     | `#f2f4f7`                    | Subtle fills, hover chips, table headers                 |
| `--gonja-surface-3`     | `#e9ecf1`                    | Active/pressed controls, stronger subtle fills           |
| `--gonja-border`        | `#e4e7ec`                    | Dividers and default borders                             |
| `--gonja-border-strong` | `#d0d5dd`                    | Input borders and hover outlines                         |
| `--gonja-fg`            | `#0f172a`                    | Primary text                                             |
| `--gonja-fg-2`          | `#334155`                    | Secondary text                                           |
| `--gonja-muted`         | `#64748b`                    | Captions, metadata labels, helper copy                   |
| `--gonja-faint`         | `#94a3b8`                    | Placeholders and subtle icons                            |
| `--gonja-accent`        | `#4f46e5`                    | Primary action fill and focus rings                      |
| `--gonja-accent-hover`  | `#4338ca`                    | Primary action hover fill                                |
| `--gonja-accent-fg`     | `#ffffff`                    | Text on `--gonja-accent`                                 |
| `--gonja-accent-soft`   | `#eef0ff`                    | Selected rows, active nav pills, soft badges             |
| `--gonja-accent-ink`    | `#3730a3`                    | Text on `--gonja-accent-soft`                            |
| `--gonja-danger`        | `#dc2626`                    | Destructive buttons and error status                     |
| `--gonja-danger-soft`   | `#fef1f1`                    | Error banners and destructive hover background           |
| `--gonja-success`       | `#059669`                    | Completed uploads and active badges                      |
| `--gonja-success-soft`  | `#ecfdf5`                    | Success banners                                          |
| `--gonja-warning`       | `#b45309`                    | Caution badges and warnings                              |
| `--gonja-warning-soft`  | `#fff7e6`                    | Warning callouts                                         |
| `--gonja-radius`        | `10px`                       | Default buttons, inputs, cards                           |
| `--gonja-radius-sm`     | `7px`                        | Small chips, badges, compact controls                    |
| `--gonja-radius-lg`     | `14px`                       | Modals, drawers, outer panels                            |
| `--gonja-font-sans`     | Inter / Vazirmatn stack      | UI typography (switches Persian-first under `:lang(fa)`) |
| `--gonja-font-mono`     | JetBrains Mono / system mono | Keys, ETags, policy JSON, upload IDs                     |
| `--gonja-shadow`        | Subtle 2-layer shadow        | Floating controls and cards                              |
| `--gonja-shadow-lg`     | Elevated modal shadow        | Dialogs and drawers                                      |
| `--gonja-overlay`       | `rgb(15 23 42 / 0.42)`       | Modal backdrop                                           |
| `--gonja-focus`         | 38% accent mix               | Focus ring halo                                          |
| `--gonja-color-scheme`  | `light`                      | CSS `color-scheme` inside the Shadow DOM                 |
