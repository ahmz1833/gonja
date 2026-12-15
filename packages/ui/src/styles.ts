/**
 * Shadow DOM stylesheet. Hosts theme the UI through inherited `--gonja-*` custom properties;
 * every internal `--c-*` token falls back to the built-in light theme.
 */
export const THEME_TOKENS = [
  '--gonja-bg',
  '--gonja-surface',
  '--gonja-surface-2',
  '--gonja-surface-3',
  '--gonja-border',
  '--gonja-border-strong',
  '--gonja-fg',
  '--gonja-fg-2',
  '--gonja-muted',
  '--gonja-faint',
  '--gonja-accent',
  '--gonja-accent-hover',
  '--gonja-accent-fg',
  '--gonja-accent-soft',
  '--gonja-accent-ink',
  '--gonja-danger',
  '--gonja-danger-soft',
  '--gonja-success',
  '--gonja-success-soft',
  '--gonja-warning',
  '--gonja-warning-soft',
  '--gonja-radius',
  '--gonja-radius-sm',
  '--gonja-radius-lg',
  '--gonja-font-sans',
  '--gonja-font-mono',
  '--gonja-shadow',
  '--gonja-shadow-lg',
  '--gonja-overlay',
  '--gonja-focus',
  '--gonja-color-scheme',
] as const

export const styles = /* css */ `
:host { display: block; height: 100%; }
:host([hidden]) { display: none; }

.shell {
  --c-bg: var(--gonja-bg, #f7f8fa);
  --c-surface: var(--gonja-surface, #ffffff);
  --c-surface-2: var(--gonja-surface-2, #f2f4f7);
  --c-surface-3: var(--gonja-surface-3, #e9ecf1);
  --c-border: var(--gonja-border, #e4e7ec);
  --c-border-strong: var(--gonja-border-strong, #d0d5dd);
  --c-fg: var(--gonja-fg, #0f172a);
  --c-fg-2: var(--gonja-fg-2, #334155);
  --c-muted: var(--gonja-muted, #64748b);
  --c-faint: var(--gonja-faint, #94a3b8);
  --c-accent: var(--gonja-accent, #4f46e5);
  --c-accent-hover: var(--gonja-accent-hover, #4338ca);
  --c-accent-fg: var(--gonja-accent-fg, #ffffff);
  --c-accent-soft: var(--gonja-accent-soft, #eef0ff);
  --c-accent-ink: var(--gonja-accent-ink, #3730a3);
  --c-danger: var(--gonja-danger, #dc2626);
  --c-danger-soft: var(--gonja-danger-soft, #fef1f1);
  --c-success: var(--gonja-success, #059669);
  --c-success-soft: var(--gonja-success-soft, #ecfdf5);
  --c-warning: var(--gonja-warning, #b45309);
  --c-warning-soft: var(--gonja-warning-soft, #fff7e6);
  --c-radius: var(--gonja-radius, 10px);
  --c-radius-sm: var(--gonja-radius-sm, 7px);
  --c-radius-lg: var(--gonja-radius-lg, 14px);
  --c-font: var(--gonja-font-sans, "Inter Variable", "Inter", "Vazirmatn Variable", "Vazirmatn", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif);
  --c-mono: var(--gonja-font-mono, ui-monospace, "JetBrains Mono", "SF Mono", SFMono-Regular, Menlo, Consolas, monospace);
  --c-shadow: var(--gonja-shadow, 0 1px 2px rgb(15 23 42 / .05), 0 1px 3px rgb(15 23 42 / .04));
  --c-shadow-lg: var(--gonja-shadow-lg, 0 24px 48px -12px rgb(15 23 42 / .18), 0 8px 16px -8px rgb(15 23 42 / .08));
  --c-overlay: var(--gonja-overlay, rgb(15 23 42 / .42));
  --c-focus: var(--gonja-focus, color-mix(in srgb, var(--c-accent) 38%, transparent));
  color-scheme: var(--gonja-color-scheme, light);
  position: relative;
  height: 100%;
  min-height: 0;
  font-family: var(--c-font);
  font-size: 14px;
  line-height: 1.45;
  color: var(--c-fg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  font-feature-settings: "cv11", "ss03";
}
.shell:lang(fa) { --c-font: var(--gonja-font-sans, "Vazirmatn Variable", "Vazirmatn", "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif); font-feature-settings: normal; }
*, *::before, *::after { box-sizing: border-box; }
button, input, select, textarea { font: inherit; color: inherit; letter-spacing: inherit; }
button { cursor: pointer; background: none; border: 0; padding: 0; }
button:disabled { cursor: not-allowed; }
svg { flex: none; display: block; }
:focus-visible { outline: 2px solid var(--c-accent); outline-offset: 2px; }
.ltr { direction: ltr; unicode-bidi: isolate; text-align: match-parent; }
.auto { unicode-bidi: isolate; text-align: match-parent; }
.mono { font-family: var(--c-mono); font-size: .92em; letter-spacing: -.01em; }
.num { font-variant-numeric: tabular-nums; }
.muted { color: var(--c-muted); }
.faint { color: var(--c-faint); }
.truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[dir="rtl"] .flip { transform: scaleX(-1); }
.spin { animation: spin .8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes fade-in { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(6px) scale(.985); } }
@keyframes slide-end { from { opacity: 0; transform: translateX(16px); } }
[dir="rtl"] { --slide: -16px; }
@keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
/* Off-canvas panels would sweep across the surface while the direction flips. */
.shell[data-switching] *, .shell[data-switching] *::before, .shell[data-switching] *::after { transition: none !important; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 1ms !important; transition-duration: 1ms !important; } }

/* ---------- App frame ---------- */
.frame { container: gonja / inline-size; position: relative; height: 100%; min-height: 0; border-radius: inherit; }
.app {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  height: 100%;
  min-height: 0;
  background: var(--c-bg);
  border-radius: inherit;
  overflow: hidden;
}
.app.picker { grid-template-columns: minmax(0, 1fr); background: var(--c-surface); }
.app.picker.with-sidebar { grid-template-columns: 220px minmax(0, 1fr); }
.workspace { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; min-height: 0; }
.workspace.has-inspector { grid-template-columns: minmax(0, 1fr) 360px; }
.main { container: gonja-main / inline-size; display: flex; flex-direction: column; min-width: 0; min-height: 0; }

/* ---------- Sidebar ---------- */
.sidebar {
  display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow-y: auto;
  padding: 16px 12px 12px; background: var(--c-bg);
  border-inline-end: 1px solid var(--c-border);
}
.picker .sidebar { background: var(--c-surface-2); }
.brand { display: flex; align-items: center; gap: 10px; padding: 2px 8px 14px; }
.brand-mark {
  display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--c-radius);
  background: linear-gradient(145deg, color-mix(in srgb, var(--c-accent) 88%, white), var(--c-accent-hover));
  color: var(--c-accent-fg); box-shadow: 0 1px 2px rgb(15 23 42 / .12), inset 0 1px 0 rgb(255 255 255 / .2);
}
.brand-name { font-weight: 650; font-size: 15px; letter-spacing: -.015em; }
.side-label {
  padding: 14px 10px 6px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--c-faint);
}
.shell:lang(fa) .side-label { letter-spacing: 0; text-transform: none; font-size: 12px; }
.side-group { display: flex; flex-direction: column; gap: 1px; }
.profile-label { display: flex; align-items: center; gap: 6px; padding: 6px 10px 4px; font-size: 12px; color: var(--c-muted); font-weight: 500; }
.nav-item {
  display: flex; align-items: center; gap: 10px; width: 100%; min-height: 34px; padding: 6px 10px;
  border-radius: var(--c-radius-sm); color: var(--c-fg-2); font-weight: 500; font-size: 13.5px; text-align: start;
  transition: background .12s, color .12s;
}
.nav-item svg { color: var(--c-faint); transition: color .12s; }
.nav-item:hover { background: var(--c-surface-3); color: var(--c-fg); }
.nav-item:hover svg { color: var(--c-muted); }
.nav-item[aria-current="true"] { background: var(--c-surface); color: var(--c-fg); box-shadow: var(--c-shadow), 0 0 0 1px var(--c-border); }
.nav-item[aria-current="true"] svg { color: var(--c-accent); }
.nav-item .count { margin-inline-start: auto; font-size: 12px; color: var(--c-faint); }
.side-footer { margin-top: auto; padding-top: 12px; }
.actor-card { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: var(--c-radius); background: var(--c-surface); border: 1px solid var(--c-border); }
.avatar {
  display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; /* avatar is a circle at any host radius */ flex: none;
  background: var(--c-accent-soft); color: var(--c-accent-ink); font-weight: 650; font-size: 12.5px; text-transform: uppercase;
}
.actor-meta { min-width: 0; display: flex; flex-direction: column; }
.actor-name { font-weight: 600; font-size: 13px; }
.actor-sub { font-size: 12px; color: var(--c-muted); }
.scope-chips { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 10px 0; }

/* ---------- Header & toolbar ---------- */
.header { display: flex; flex-direction: column; gap: 12px; padding: 18px 24px 14px; background: var(--c-surface); border-bottom: 1px solid var(--c-border); }
.picker .header { padding: 14px 20px 12px; }
.header-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
.header-row.wrap { flex-wrap: wrap; row-gap: 8px; }
.spacer { flex: 1 1 auto; }
.crumbs { display: flex; align-items: center; gap: 2px; min-width: 0; flex: 1 1 auto; overflow: hidden; }
.crumb {
  display: inline-flex; align-items: center; gap: 7px; min-width: 0; max-width: 240px; height: 32px; padding: 0 8px;
  border-radius: var(--c-radius-sm); font-size: 15px; font-weight: 500; color: var(--c-muted); white-space: nowrap;
}
.crumb span, .crumb bdi { overflow: hidden; text-overflow: ellipsis; }
button.crumb:hover { background: var(--c-surface-2); color: var(--c-fg); }
.crumb.current { color: var(--c-fg); font-weight: 650; font-size: 17px; letter-spacing: -.015em; }
.crumb-sep { color: var(--c-faint); flex: none; }
.crumb-root svg { color: var(--c-accent); }

.search {
  position: relative; display: flex; align-items: center; flex: 0 1 300px; min-width: 160px;
}
.search svg.lead { position: absolute; inset-inline-start: 11px; color: var(--c-faint); pointer-events: none; }
.search input {
  width: 100%; height: 36px; padding-inline: 34px 32px; border-radius: var(--c-radius); border: 1px solid var(--c-border);
  background: var(--c-surface-2); font-size: 13.5px; transition: border-color .12s, background .12s, box-shadow .12s;
}
.search input::placeholder { color: var(--c-faint); }
.search input:hover { border-color: var(--c-border-strong); }
.search input:focus { outline: none; background: var(--c-surface); border-color: var(--c-accent); box-shadow: 0 0 0 3px var(--c-focus); }
.search .clear { position: absolute; inset-inline-end: 6px; }

.toolbar-meta { display: flex; align-items: center; gap: 8px; color: var(--c-muted); font-size: 13px; min-width: 0; }
.selection-bar {
  display: flex; align-items: center; gap: 8px; min-height: 36px; overflow: hidden; padding: 0 6px 0 12px; border-radius: var(--c-radius);
  background: var(--c-accent-soft); color: var(--c-accent-ink); font-weight: 550; flex: 1 1 auto; min-width: 0;
  animation: fade-in .15s ease-out;
}
.selection-bar .btn.ghost { color: var(--c-accent-ink); }
.selection-bar .btn.ghost:hover { background: color-mix(in srgb, var(--c-accent) 12%, transparent); }

/* ---------- Buttons ---------- */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px;
  border-radius: var(--c-radius); font-weight: 550; font-size: 13.5px; white-space: nowrap; user-select: none;
  border: 1px solid var(--c-border); background: var(--c-surface); color: var(--c-fg-2);
  box-shadow: 0 1px 1px rgb(15 23 42 / .03);
  transition: background .12s, border-color .12s, color .12s, box-shadow .12s, transform .06s;
}
.btn:hover:not(:disabled) { background: var(--c-surface-2); border-color: var(--c-border-strong); color: var(--c-fg); }
.btn:active:not(:disabled) { transform: translateY(.5px); }
.btn:disabled { opacity: .5; }
.btn svg { color: currentColor; opacity: .85; }
.btn.primary { background: var(--c-accent); border-color: transparent; color: var(--c-accent-fg); box-shadow: 0 1px 2px rgb(15 23 42 / .12), inset 0 1px 0 rgb(255 255 255 / .12); }
.btn.primary:hover:not(:disabled) { background: var(--c-accent-hover); color: var(--c-accent-fg); border-color: transparent; }
.btn.primary svg { opacity: 1; }
.btn.danger { background: var(--c-danger); border-color: transparent; color: #fff; }
.btn.danger:hover:not(:disabled) { background: color-mix(in srgb, var(--c-danger) 88%, black); color: #fff; border-color: transparent; }
.btn.ghost { border-color: transparent; background: transparent; box-shadow: none; color: var(--c-fg-2); }
.btn.ghost:hover:not(:disabled) { background: var(--c-surface-2); border-color: transparent; }
.btn.ghost.danger-text { color: var(--c-danger); }
.btn.ghost.danger-text:hover:not(:disabled) { background: var(--c-danger-soft); color: var(--c-danger); }
.btn.sm { height: 30px; padding: 0 10px; font-size: 13px; gap: 6px; border-radius: var(--c-radius-sm); }
.btn.block { width: 100%; }
.icon-btn {
  display: inline-grid; place-items: center; width: 34px; height: 34px; border-radius: var(--c-radius-sm); color: var(--c-muted);
  transition: background .12s, color .12s; flex: none;
}
.icon-btn:hover:not(:disabled) { background: var(--c-surface-2); color: var(--c-fg); }
.icon-btn.sm { width: 28px; height: 28px; }
.icon-btn.danger:hover:not(:disabled) { background: var(--c-danger-soft); color: var(--c-danger); }
.icon-btn:disabled { opacity: .4; }
.segmented { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--c-radius); background: var(--c-surface-2); border: 1px solid var(--c-border); }
.segmented button {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: max(0px, calc(var(--c-radius) - 3px));
  color: var(--c-muted); font-size: 13px; font-weight: 550; transition: background .12s, color .12s, box-shadow .12s;
}
.segmented button:hover { color: var(--c-fg); }
.segmented button[aria-pressed="true"] { background: var(--c-surface); color: var(--c-fg); box-shadow: var(--c-shadow), 0 0 0 1px var(--c-border); }
.segmented button[aria-pressed="true"] svg { color: var(--c-accent); }
.btn-label { display: inline; }

/* ---------- Menu ---------- */
.menu {
  position: fixed; z-index: 60; min-width: 200px; max-width: 280px; padding: 5px; border-radius: var(--c-radius);
  background: var(--c-surface); border: 1px solid var(--c-border); box-shadow: var(--c-shadow-lg);
  animation: rise .12s ease-out; transform-origin: top;
}
.menu-item {
  display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border-radius: var(--c-radius-sm);
  font-size: 13.5px; color: var(--c-fg-2); text-align: start;
}
.menu-item svg { color: var(--c-muted); }
.menu-item:hover, .menu-item:focus-visible { background: var(--c-surface-2); color: var(--c-fg); outline: none; }
.menu-item[aria-checked="true"] { color: var(--c-accent-ink); font-weight: 550; }
.menu-item[aria-checked="true"] svg { color: var(--c-accent); }
.menu-item.danger { color: var(--c-danger); }
.menu-item.danger svg { color: var(--c-danger); }
.menu-item.danger:hover { background: var(--c-danger-soft); }
.menu-item .check { margin-inline-start: auto; }
.menu-sep { height: 1px; margin: 5px 4px; background: var(--c-border); }
.menu-label { padding: 6px 10px 4px; font-size: 11.5px; color: var(--c-faint); font-weight: 600; }

/* ---------- Content area ---------- */
.content { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 20px 24px 40px; scrollbar-gutter: stable; }
.picker .content { padding: 16px 20px 24px; }
.section-head { display: flex; align-items: center; gap: 8px; margin: 4px 0 10px; font-size: 12px; font-weight: 600; color: var(--c-muted); letter-spacing: .04em; text-transform: uppercase; }
.shell:lang(fa) .section-head { letter-spacing: 0; text-transform: none; font-size: 13px; }
.section-head .count { color: var(--c-faint); font-weight: 500; }
.section + .section { margin-top: 26px; }

.folder-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.folder-tile {
  position: relative; display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 12px; border-radius: var(--c-radius);
  background: var(--c-surface); border: 1px solid var(--c-border); text-align: start; min-width: 0;
  transition: border-color .12s, box-shadow .12s, background .12s;
}
.folder-tile:hover { border-color: var(--c-border-strong); box-shadow: var(--c-shadow); }
.folder-tile.selected { border-color: var(--c-accent); box-shadow: 0 0 0 1px var(--c-accent), 0 0 0 4px var(--c-focus); }
.folder-tile.active { border-color: var(--c-accent); box-shadow: 0 0 0 1px var(--c-accent); }
.folder-icon { display: grid; place-items: center; width: 34px; height: 34px; border-radius: var(--c-radius); background: var(--c-accent-soft); color: var(--c-accent); flex: none; }
.folder-tile .name { font-weight: 550; font-size: 13.5px; flex: 0 1 auto; }
.folder-tile .tile-actions { margin-inline-start: auto; }
.folder-tile .tile-actions { display: flex; align-items: center; opacity: 0; transition: opacity .12s; }
.folder-tile:hover .tile-actions, .folder-tile:focus-within .tile-actions, .folder-tile.selected .tile-actions { opacity: 1; }

.file-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 16px; }
.card {
  position: relative; display: flex; flex-direction: column; min-width: 0; border-radius: var(--c-radius-lg);
  background: var(--c-surface); border: 1px solid var(--c-border); overflow: hidden; text-align: start;
  transition: border-color .14s, box-shadow .14s, transform .14s;
}
.card:hover { border-color: var(--c-border-strong); box-shadow: 0 8px 20px -10px rgb(15 23 42 / .18), var(--c-shadow); }
.card.selected { border-color: var(--c-accent); box-shadow: 0 0 0 1px var(--c-accent), 0 0 0 5px var(--c-focus); }
.card.active:not(.selected) { border-color: var(--c-accent); box-shadow: 0 0 0 1px var(--c-accent), 0 8px 20px -12px color-mix(in srgb, var(--c-accent) 45%, transparent); }
.card.disabled { opacity: .45; }
.card.disabled:hover { box-shadow: none; border-color: var(--c-border); }
.card-media { position: relative; aspect-ratio: 4 / 3; background: var(--c-surface-2); border-bottom: 1px solid var(--c-border); overflow: hidden; }
.card-body { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px 11px; min-width: 0; }
.card-name { font-weight: 550; font-size: 13.5px; color: var(--c-fg); line-height: 1.35; align-self: flex-start; max-width: 100%; }
.card-meta { display: flex; align-items: baseline; gap: 6px; min-width: 0; font-size: 12px; color: var(--c-muted); }
.card-meta > span:first-child { flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-meta .date { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-meta [aria-hidden="true"] { flex: none; }
.card-check, .tile-check {
  position: absolute; inset-block-start: 8px; inset-inline-start: 8px; z-index: 2; opacity: 0; transition: opacity .12s;
}
.tile-check { position: static; opacity: 1; display: none; width: 34px; height: 34px; place-items: center; flex: none; }
.folder-tile:hover .tile-check, .folder-tile.selected .tile-check, .folder-tile:focus-within .tile-check { display: grid; }
.folder-tile:hover .tile-check + .folder-icon, .folder-tile.selected .tile-check + .folder-icon, .folder-tile:focus-within .tile-check + .folder-icon { display: none; }
.card:hover .card-check, .card.selected .card-check, .card:focus-within .card-check, .has-selection .card-check { opacity: 1; }
.card-menu { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; z-index: 2; opacity: 0; transition: opacity .12s; }
.card:hover .card-menu, .card:focus-within .card-menu { opacity: 1; }
.card-menu .icon-btn { background: color-mix(in srgb, var(--c-surface) 92%, transparent); color: var(--c-fg-2); box-shadow: var(--c-shadow); backdrop-filter: blur(6px); }
.card-menu .icon-btn:hover { background: var(--c-surface); }
.card-hit { position: absolute; inset: 0; z-index: 1; border-radius: inherit; }
.card-hit:focus-visible { outline-offset: -2px; }

.checkbox {
  display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: min(6px, var(--c-radius-sm)); flex: none;
  background: var(--c-surface); border: 1.5px solid var(--c-border-strong); color: transparent;
  transition: background .1s, border-color .1s, color .1s; box-shadow: 0 1px 2px rgb(15 23 42 / .08);
}
.checkbox:hover { border-color: var(--c-accent); }
.checkbox[aria-checked="true"] { background: var(--c-accent); border-color: var(--c-accent); color: var(--c-accent-fg); }
.checkbox[aria-checked="mixed"] { background: var(--c-accent); border-color: var(--c-accent); color: var(--c-accent-fg); }
.checkbox.round { border-radius: 50%; /* radio-style marker for single pick */ }

/* ---------- Thumbnails ---------- */
.thumb { position: absolute; inset: 0; display: grid; place-items: center; background: color-mix(in srgb, var(--tone, transparent) 5%, var(--c-surface-2)); }
.thumb img { width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .25s ease-out; }
.thumb img.contain { object-fit: contain; padding: 14px; }
.thumb img.loaded { opacity: 1; }
.thumb.loading::after {
  content: ""; position: absolute; inset: 0;
  background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / .55) 50%, transparent 70%) var(--c-surface-2);
  background-size: 200% 100%; animation: shimmer 1.4s ease-in-out infinite;
}
.type-art { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.type-badge {
  display: grid; place-items: center; width: 52px; height: 52px; border-radius: var(--c-radius-lg);
  background: var(--tone-soft); color: var(--tone); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tone) 14%, transparent);
}
.type-ext { font-family: var(--c-mono); font-size: 10.5px; font-weight: 600; letter-spacing: .06em; color: var(--tone); text-transform: uppercase; opacity: .9; }
.mini { position: relative; display: grid; place-items: center; width: 34px; height: 34px; border-radius: var(--c-radius-sm); overflow: hidden; flex: none; background: var(--tone-soft, var(--c-surface-2)); color: var(--tone, var(--c-muted)); }
.mini img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity .2s; }
.mini img.loaded { opacity: 1; }
.tone-folder { --tone: var(--c-accent); }
[class*="tone-"] { --tone-soft: color-mix(in srgb, var(--tone) 9%, var(--c-surface)); }
.tone-image { --tone: #0e9384; }
.tone-video { --tone: #c11574; }
.tone-audio { --tone: #7a5af8; }
.tone-pdf { --tone: #d92d20; }
.tone-text { --tone: #475467; }
.tone-code { --tone: #1570ef; }
.tone-archive { --tone: #b54708; }
.tone-sheet { --tone: #079455; }
.tone-font { --tone: #6941c6; }
.tone-other { --tone: #667085; }

/* ---------- List view ---------- */
.table { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--c-radius-lg); overflow: hidden; }
.table th {
  position: sticky; top: 0; z-index: 1; height: 38px; padding: 0 12px; background: var(--c-surface-2); border-bottom: 1px solid var(--c-border);
  font-size: 12px; font-weight: 600; color: var(--c-muted); text-align: start; white-space: nowrap;
}
.table th button { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; color: inherit; }
.table th button:hover { color: var(--c-fg); }
.table td { height: 52px; padding: 0 12px; border-bottom: 1px solid var(--c-border); font-size: 13.5px; vertical-align: middle; }
.table tr:last-child td { border-bottom: 0; }
.table tbody tr { transition: background .1s; cursor: default; }
.table tbody tr:hover { background: color-mix(in srgb, var(--c-surface-2) 70%, transparent); }
.table tbody tr.selected { background: var(--c-accent-soft); }
.table tbody tr.active:not(.selected) { background: color-mix(in srgb, var(--c-accent-soft) 60%, var(--c-surface)); box-shadow: inset 3px 0 0 var(--c-accent); }
[dir="rtl"] .table tbody tr.active:not(.selected) { box-shadow: inset -3px 0 0 var(--c-accent); }
.table tbody tr.disabled { opacity: .45; }
.table .col-check { width: 44px; padding-inline-end: 0; }
.table .col-size { width: 110px; color: var(--c-muted); white-space: nowrap; }
.table .col-date { width: 170px; color: var(--c-muted); white-space: nowrap; }
.table .col-type { width: 150px; color: var(--c-muted); }
.table .col-actions { width: 52px; text-align: end; }
.row-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
.row-name button.link { font-weight: 550; text-align: start; color: var(--c-fg); min-width: 0; }
.row-name button.link:hover { color: var(--c-accent); }
.table .row-actions { opacity: 0; transition: opacity .1s; }
.table tr:hover .row-actions, .table tr:focus-within .row-actions, .table tr.selected .row-actions { opacity: 1; }
.cell-sub { display: none; font-size: 12px; color: var(--c-muted); }
.data-table td { height: 48px; }
.data-table td.wrap { white-space: normal; padding-block: 10px; }

/* ---------- States ---------- */
.empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 72px 20px; text-align: center; }
.empty-art {
  display: grid; place-items: center; width: 64px; height: 64px; margin-bottom: 10px; border-radius: var(--c-radius-lg);
  background: var(--c-surface); border: 1px solid var(--c-border); color: var(--c-accent); box-shadow: var(--c-shadow);
}
.empty-title { font-weight: 650; font-size: 15.5px; letter-spacing: -.01em; }
.empty-text { color: var(--c-muted); font-size: 13.5px; max-width: 360px; }
.empty .btn { margin-top: 12px; }
.empty.compact { padding: 28px 12px; }
.empty.error .empty-art { color: var(--c-danger); }
.skeleton { border-radius: var(--c-radius-lg); background: linear-gradient(100deg, var(--c-surface-2) 30%, var(--c-surface-3) 50%, var(--c-surface-2) 70%); background-size: 200% 100%; animation: shimmer 1.4s ease-in-out infinite; }
.load-more { display: flex; justify-content: center; padding: 22px 0 4px; }
.hint-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; padding: 8px 12px; border-radius: var(--c-radius); background: var(--c-surface-2); color: var(--c-muted); font-size: 13px; }

.drop-zone {
  position: absolute; inset: 10px; z-index: 30; display: grid; place-items: center; pointer-events: none;
  border-radius: var(--c-radius-lg); border: 2px dashed var(--c-accent);
  background: color-mix(in srgb, var(--c-accent-soft) 88%, transparent); animation: fade-in .12s;
}
.drop-card { display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--c-accent-ink); font-weight: 600; text-align: center; }
.drop-card .empty-art { margin: 0; }

/* ---------- Chips ---------- */
.chip {
  display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px; /* status chips stay pills, like Payload pills */ font-size: 12px; font-weight: 550;
  background: var(--c-surface-2); color: var(--c-fg-2); white-space: nowrap; border: 1px solid transparent;
}
.chip.accent { background: var(--c-accent-soft); color: var(--c-accent-ink); }
.chip.success { background: var(--c-success-soft); color: var(--c-success); }
.chip.danger { background: var(--c-danger-soft); color: var(--c-danger); }
.chip.warning { background: var(--c-warning-soft); color: var(--c-warning); }
.chip.outline { background: transparent; border-color: var(--c-border); color: var(--c-muted); }
.chip .dot { width: 6px; height: 6px; border-radius: 50%; /* status dot */ background: currentColor; }
button.chip:hover { border-color: var(--c-border-strong); }
button.chip[aria-pressed="true"] { background: var(--c-accent-soft); color: var(--c-accent-ink); }

/* ---------- Inspector ---------- */
.inspector {
  display: flex; flex-direction: column; min-height: 0; min-width: 0; background: var(--c-surface);
  border-inline-start: 1px solid var(--c-border); animation: fade-in .16s ease-out;
}
.inspector-head { display: flex; align-items: flex-start; gap: 8px; padding: 16px 14px 12px 18px; }
.inspector-title { flex: 1 1 auto; min-width: 0; font-weight: 650; font-size: 15px; letter-spacing: -.01em; line-height: 1.35; word-break: break-word; padding-top: 5px; }
.inspector-body { flex: 1 1 auto; overflow-y: auto; padding: 0 18px 24px; }
.preview {
  position: relative; display: grid; place-items: center; min-height: 200px; max-height: 320px; border-radius: var(--c-radius);
  background: var(--c-surface-2); border: 1px solid var(--c-border); overflow: hidden;
}
.preview.checker {
  background-color: var(--c-surface);
  background-image: linear-gradient(45deg, var(--c-surface-2) 25%, transparent 25%), linear-gradient(-45deg, var(--c-surface-2) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, var(--c-surface-2) 75%), linear-gradient(-45deg, transparent 75%, var(--c-surface-2) 75%);
  background-size: 16px 16px; background-position: 0 0, 0 8px, 8px -8px, -8px 0;
}
.preview img { max-width: 100%; max-height: 318px; object-fit: contain; display: block; }
.preview video { width: 100%; max-height: 318px; background: #0b0f19; display: block; }
.preview audio { width: calc(100% - 28px); }
.preview pre {
  align-self: stretch; justify-self: stretch; margin: 0; padding: 12px 14px; max-height: 318px; overflow: auto; font-family: var(--c-mono);
  font-size: 12px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; color: var(--c-fg-2); background: var(--c-surface);
}
.preview .audio-art { display: flex; flex-direction: column; align-items: center; gap: 14px; width: 100%; padding: 24px 0; }
.preview-note { margin-top: 6px; font-size: 12px; color: var(--c-muted); }
.quick-actions { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 4px; }
.quick-actions .btn { flex: 1 1 auto; }
.tabs { display: flex; gap: 2px; margin: 16px -18px 0; padding: 0 18px; border-bottom: 1px solid var(--c-border); position: sticky; top: 0; background: var(--c-surface); z-index: 2; }
.tab { position: relative; height: 38px; padding: 0 10px; font-size: 13.5px; font-weight: 550; color: var(--c-muted); }
.tab:hover { color: var(--c-fg); }
.tab[aria-selected="true"] { color: var(--c-fg); }
.tab[aria-selected="true"]::after { content: ""; position: absolute; inset-inline: 8px; bottom: -1px; height: 2px; border-radius: min(2px, var(--c-radius-sm)); background: var(--c-accent); }
.tab-panel { padding-top: 16px; display: flex; flex-direction: column; gap: 18px; }
.props { display: grid; grid-template-columns: minmax(84px, auto) minmax(0, 1fr); gap: 10px 14px; margin: 0; font-size: 13px; }
.props dt { color: var(--c-muted); }
.props dd { margin: 0; min-width: 0; color: var(--c-fg); word-break: break-all; }
.props dd.with-copy { display: flex; align-items: flex-start; gap: 4px; }
.props dd.with-copy > :first-child { flex: 1 1 auto; min-width: 0; padding-top: 4px; }
.group-title { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 13px; font-weight: 650; color: var(--c-fg); }
.group-title .chip { margin-inline-start: auto; }
.group-hint { margin: -6px 0 12px; font-size: 12.5px; color: var(--c-muted); }
.panel-card { padding: 14px; border-radius: var(--c-radius); border: 1px solid var(--c-border); background: var(--c-surface); }
.panel-card + .panel-card { margin-top: 0; }
.panel-card.soft { background: var(--c-surface-2); border-color: transparent; }

/* ---------- Forms ---------- */
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field-label { font-size: 12.5px; font-weight: 600; color: var(--c-fg-2); }
.field-hint { font-size: 12px; color: var(--c-muted); }
.field-error { font-size: 12px; color: var(--c-danger); }
.input, .select, .textarea {
  width: 100%; height: 36px; padding: 0 11px; border-radius: var(--c-radius-sm); border: 1px solid var(--c-border-strong);
  background: var(--c-surface); font-size: 13.5px; transition: border-color .12s, box-shadow .12s; min-width: 0;
}
.input.sm, .select.sm { height: 32px; font-size: 13px; padding: 0 9px; }
.select { appearance: none; padding-inline-end: 30px; background-image: linear-gradient(45deg, transparent 50%, var(--c-muted) 50%), linear-gradient(135deg, var(--c-muted) 50%, transparent 50%); background-position: calc(100% - 15px) 52%, calc(100% - 10px) 52%; background-size: 5px 5px; background-repeat: no-repeat; }
[dir="rtl"] .select { background-position: 15px 52%, 10px 52%; }
.textarea { height: auto; min-height: 220px; padding: 10px 12px; font-family: var(--c-mono); font-size: 12.5px; line-height: 1.55; resize: vertical; }
.input:hover, .select:hover, .textarea:hover { border-color: var(--c-faint); }
.input:focus, .select:focus, .textarea:focus { outline: none; border-color: var(--c-accent); box-shadow: 0 0 0 3px var(--c-focus); }
.input[aria-invalid="true"], .textarea[aria-invalid="true"] { border-color: var(--c-danger); }
.input[readonly] { background: var(--c-surface-2); color: var(--c-fg-2); }
.row { display: flex; gap: 8px; align-items: flex-end; min-width: 0; }
.row > * { flex: 1 1 0; }
.row > .fixed { flex: none; }
.switch { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--c-fg-2); cursor: pointer; user-select: none; }
.switch input { appearance: none; position: relative; width: 32px; height: 18px; border-radius: 999px; /* toggle track reads as a switch only when pill-shaped */ background: var(--c-border-strong); transition: background .15s; cursor: pointer; flex: none; margin: 0; }
.switch input::after { content: ""; position: absolute; top: 2px; inset-inline-start: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / .2); transition: transform .15s; }
.switch input:checked { background: var(--c-accent); }
.switch input:checked::after { transform: translateX(14px); }
[dir="rtl"] .switch input:checked::after { transform: translateX(-14px); }
.kv { display: flex; flex-direction: column; gap: 6px; }
.kv-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 28px; gap: 6px; align-items: center; }
.kv-static { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.4fr); gap: 0; border: 1px solid var(--c-border); border-radius: var(--c-radius-sm); overflow: hidden; font-size: 12.5px; }
.kv-static > div { padding: 7px 10px; border-bottom: 1px solid var(--c-border); min-width: 0; word-break: break-all; }
.kv-static > div:nth-last-child(-n+2) { border-bottom: 0; }
.kv-static > div:nth-child(odd) { background: var(--c-surface-2); color: var(--c-muted); }
.form-actions { display: flex; justify-content: flex-end; gap: 8px; }
.link-box { display: flex; gap: 6px; align-items: center; }
.link-box .input { font-family: var(--c-mono); font-size: 12px; }
.share-list { display: flex; flex-direction: column; gap: 8px; }
.share-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: var(--c-radius-sm); border: 1px solid var(--c-border); }
.share-item .meta { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; font-size: 12.5px; }

/* ---------- Dialog ---------- */
.overlay {
  position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 24px;
  background: var(--c-overlay); backdrop-filter: blur(3px); animation: fade-in .14s ease-out;
}
.overlay.contained { position: absolute; }
.dialog {
  display: flex; flex-direction: column; width: min(100%, 480px); max-height: min(88vh, 760px); border-radius: var(--c-radius-lg);
  background: var(--c-surface); box-shadow: var(--c-shadow-lg), 0 0 0 1px rgb(15 23 42 / .06); animation: rise .18s cubic-bezier(.2,.9,.3,1.1);
  overflow: hidden; font-family: var(--c-font);
}
.dialog.wide { width: min(100%, 620px); }
.dialog-head { display: flex; align-items: flex-start; gap: 12px; padding: 20px 20px 4px 22px; }
.dialog-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--c-radius); background: var(--c-accent-soft); color: var(--c-accent); flex: none; }
.dialog-icon.danger { background: var(--c-danger-soft); color: var(--c-danger); }
.dialog-title { flex: 1 1 auto; min-width: 0; margin: 0; padding-top: 2px; font-size: 16.5px; font-weight: 650; letter-spacing: -.015em; line-height: 1.35; word-break: break-word; }
.dialog-desc { margin: 4px 0 0; font-size: 13.5px; color: var(--c-muted); font-weight: 400; letter-spacing: 0; }
.dialog-body { display: flex; flex-direction: column; gap: 14px; padding: 16px 22px 20px; overflow-y: auto; }
.dialog-foot { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 14px 20px; background: var(--c-surface-2); border-top: 1px solid var(--c-border); }
.dialog-foot .lead { margin-inline-end: auto; font-size: 13px; color: var(--c-muted); }
.item-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 8px; list-style: none; border-radius: var(--c-radius-sm); background: var(--c-surface-2); font-size: 13px; max-height: 180px; overflow: auto; }
.item-list li { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 3px 4px; }
.item-list li svg { color: var(--c-muted); }
.notice { display: flex; gap: 10px; padding: 10px 12px; border-radius: var(--c-radius-sm); font-size: 13px; line-height: 1.5; background: var(--c-surface-2); color: var(--c-fg-2); }
.notice.warning { background: var(--c-warning-soft); color: var(--c-warning); }
.notice.danger { background: var(--c-danger-soft); color: var(--c-danger); }
.notice.success { background: var(--c-success-soft); color: var(--c-success); }
.notice svg { margin-top: 1px; }
.dest-browser { border: 1px solid var(--c-border); border-radius: var(--c-radius); overflow: hidden; }
.dest-path { display: flex; align-items: center; gap: 2px; padding: 6px 8px; background: var(--c-surface-2); border-bottom: 1px solid var(--c-border); overflow-x: auto; font-size: 13px; }
.dest-path button { padding: 3px 6px; border-radius: var(--c-radius-sm); color: var(--c-muted); white-space: nowrap; }
.dest-path button:hover { background: var(--c-surface-3); color: var(--c-fg); }
.dest-path button.current { color: var(--c-fg); font-weight: 600; }
.dest-list { height: 220px; overflow-y: auto; padding: 4px; }
.dest-item { display: flex; align-items: center; gap: 10px; width: 100%; height: 36px; padding: 0 10px; border-radius: var(--c-radius-sm); font-size: 13.5px; text-align: start; }
.dest-item:hover { background: var(--c-surface-2); }
.dest-item:disabled { opacity: .45; }
.dest-item svg.folder { color: var(--c-accent); }
.dest-item .chev { margin-inline-start: auto; color: var(--c-faint); }
.progress { position: relative; height: 6px; border-radius: 999px; /* thin bar with round caps */ background: var(--c-surface-3); overflow: hidden; }
.progress > span { position: absolute; inset-block: 0; inset-inline-start: 0; border-radius: inherit; background: var(--c-accent); transition: width .2s ease-out; }
.progress.indeterminate > span { width: 35% !important; animation: indeterminate 1.1s ease-in-out infinite; }
.progress.success > span { background: var(--c-success); }
.progress.danger > span { background: var(--c-danger); }
@keyframes indeterminate { from { inset-inline-start: -35%; } to { inset-inline-start: 100%; } }
.failure-list { display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow: auto; font-size: 12.5px; }
.failure-list li { list-style: none; padding: 8px 10px; border-radius: var(--c-radius-sm); background: var(--c-danger-soft); }
.failure-list ul { margin: 0; padding: 0; }
.stat-line { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--c-muted); }
.stat-line strong { font-size: 22px; letter-spacing: -.02em; color: var(--c-fg); font-weight: 650; }

/* ---------- Upload tray ---------- */
.tray {
  position: absolute; z-index: 40; inset-block-end: 18px; inset-inline-end: 18px; width: min(380px, calc(100% - 36px));
  border-radius: var(--c-radius-lg); background: var(--c-surface); border: 1px solid var(--c-border); box-shadow: var(--c-shadow-lg);
  overflow: hidden; animation: rise .2s ease-out;
}
.tray-head { display: flex; align-items: center; gap: 10px; padding: 12px 10px 12px 16px; }
.tray-title { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.tray-title strong { font-size: 13.5px; font-weight: 650; }
.tray-title span { font-size: 12px; color: var(--c-muted); }
.tray-head .progress { margin-top: 6px; }
.tray-list { max-height: 260px; overflow-y: auto; border-top: 1px solid var(--c-border); margin: 0; padding: 4px 0; list-style: none; }
.tray-item { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 8px 10px 8px 16px; }
.tray-item .info { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.tray-item .line { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--c-muted); }
.tray-item .fname { font-size: 13px; font-weight: 550; align-self: flex-start; max-width: 100%; }
.tray-item .actions { display: flex; gap: 2px; }
.flip-y svg { transform: rotate(180deg); }
.status-ok { color: var(--c-success); }
.status-err { color: var(--c-danger); }
.status-warn { color: var(--c-warning); }

/* ---------- Toasts ---------- */
.toasts { position: absolute; z-index: 70; inset-block-end: 18px; inset-inline-start: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none; width: max-content; max-width: calc(100% - 32px); }
[dir="rtl"] .toasts { transform: translateX(50%); }
.toast {
  display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: var(--c-radius); max-width: 440px;
  background: #0f172a; color: #f8fafc; font-size: 13.5px; font-weight: 500; box-shadow: var(--c-shadow-lg); animation: rise .18s ease-out; pointer-events: auto;
}
.toast svg { color: #a5b4fc; }
.toast.success svg { color: #6ee7b7; }
.toast.error { background: #7f1d1d; }
.toast.error svg { color: #fecaca; }

/* ---------- Admin pages ---------- */
.page-head { display: flex; align-items: flex-start; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
.page-head h2 { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: -.02em; }
.page-head p { margin: 4px 0 0; color: var(--c-muted); font-size: 13.5px; max-width: 560px; }
.page-head .titles { flex: 1 1 280px; min-width: 0; }
.page-head .actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
.preset {
  display: flex; flex-direction: column; gap: 4px; padding: 14px; border-radius: var(--c-radius); border: 1px solid var(--c-border);
  background: var(--c-surface); text-align: start; transition: border-color .12s, box-shadow .12s;
}
.preset:hover { border-color: var(--c-border-strong); }
.preset[aria-checked="true"] { border-color: var(--c-accent); box-shadow: 0 0 0 1px var(--c-accent), 0 0 0 4px var(--c-focus); }
.preset .p-title { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13.5px; }
.preset .p-title svg { color: var(--c-accent); }
.preset .p-hint { font-size: 12.5px; color: var(--c-muted); }
.code-block {
  margin: 0; padding: 14px 16px; max-height: 360px; overflow: auto; border-radius: var(--c-radius); background: #0f172a; color: #e2e8f0;
  font-family: var(--c-mono); font-size: 12.5px; line-height: 1.6; direction: ltr; text-align: left; white-space: pre;
}
.diff { margin: 0; padding: 8px 0; max-height: 380px; overflow: auto; border-radius: var(--c-radius); border: 1px solid var(--c-border); background: var(--c-surface); font-family: var(--c-mono); font-size: 12.5px; line-height: 1.6; direction: ltr; text-align: left; }
.diff div { padding: 0 14px; white-space: pre; }
.diff .add { background: color-mix(in srgb, var(--c-success) 10%, var(--c-surface)); color: color-mix(in srgb, var(--c-success) 75%, var(--c-fg)); }
.diff .del { background: color-mix(in srgb, var(--c-danger) 9%, var(--c-surface)); color: color-mix(in srgb, var(--c-danger) 80%, var(--c-fg)); }
.diff .hunk { color: var(--c-muted); background: var(--c-surface-2); }
.stack { display: flex; flex-direction: column; gap: 16px; }
.card-pad { padding: 18px; border-radius: var(--c-radius-lg); background: var(--c-surface); border: 1px solid var(--c-border); }
.filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.filters .input { max-width: 260px; }
.filters .select { width: auto; }

/* ---------- Picker modal ---------- */
.picker-overlay::backdrop { background: transparent; }
.picker-overlay { width:100%;height:100%;max-width:none;max-height:none;border:0;margin:0;color:inherit; position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; padding: 28px; background: var(--c-overlay); backdrop-filter: blur(4px); animation: fade-in .16s ease-out; }
.picker-dialog {
  display: flex; flex-direction: column; width: min(1120px, 100%); height: min(780px, 100%); border-radius: var(--c-radius-lg); overflow: hidden;
  background: var(--c-surface); box-shadow: 0 32px 64px -16px rgb(15 23 42 / .35), 0 0 0 1px rgb(15 23 42 / .08); animation: rise .22s cubic-bezier(.2,.9,.3,1.05);
}
.picker-dialog > .picker-top { display: flex; align-items: center; gap: 12px; padding: 14px 14px 14px 20px; border-bottom: 1px solid var(--c-border); }
.picker-top h2 { margin: 0; font-size: 16.5px; font-weight: 650; letter-spacing: -.015em; }
.picker-top .accept { font-size: 12.5px; color: var(--c-muted); }
.picker-body { position: relative; flex: 1 1 auto; min-height: 0; }
.picker-foot { display: flex; align-items: center; gap: 10px; padding: 12px 16px 12px 20px; border-top: 1px solid var(--c-border); background: var(--c-surface-2); }
.picker-foot .summary { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--c-muted); }
.picker-foot .summary strong { color: var(--c-fg); font-weight: 600; }

/* ---------- Drawer variants ---------- */
.scrim { display: none; }
.only-narrow { display: none !important; }

@container gonja-main (max-width: 940px) {
  .selection-bar ~ * { display: none; }
  .selection-bar { min-width: 100%; }
}
@container gonja-main (max-width: 580px) {
  .selection-bar .btn-label { display: none; }
  .selection-bar { gap: 4px; padding-inline: 6px; }
  .selection-bar .btn { padding-inline: 6px; }
}
@container gonja (max-width: 1180px) {
  .workspace.has-inspector { grid-template-columns: minmax(0, 1fr); }
  .workspace.has-inspector .inspector {
    position: absolute; z-index: 35; inset-block: 0; inset-inline-end: 0; width: min(380px, 100%);
    box-shadow: var(--c-shadow-lg); animation: slide-end .18s ease-out;
  }
  .table .col-type { display: none; }
}
@container gonja (max-width: 860px) {
  .app, .app.picker.with-sidebar { grid-template-columns: minmax(0, 1fr); }
  .sidebar {
    position: absolute; z-index: 45; inset-block: 0; inset-inline-start: 0; width: min(288px, 86%);
    box-shadow: var(--c-shadow-lg); transform: translateX(-104%); transition: transform .2s ease-out; background: var(--c-surface);
  }
  [dir="rtl"] .sidebar { transform: translateX(104%); }
  .app.nav-open .sidebar { transform: none; }
  .app.nav-open .scrim { display: block; position: absolute; inset: 0; z-index: 44; background: var(--c-overlay); animation: fade-in .15s; }
  .only-narrow { display: inline-grid !important; }
  .header { padding: 14px 16px 12px; }
  .content { padding: 16px 16px 32px; }
  .table .col-date { display: none; }
  .cell-sub { display: block; }
}
@container gonja (max-width: 640px) {
  .header-row.top { flex-wrap: wrap; }
  .header-row.top .search { order: 3; flex: 1 1 100%; }
  .btn-label { display: none; }
  .btn.icon-sm { width: 36px; padding: 0; }
  .file-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
  .folder-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .table .col-size { display: none; }
  .crumb { max-width: 150px; }
  .crumb.current { font-size: 16px; }
  .crumb-hide-narrow { display: none; }
  .tray { inset-inline: 10px; inset-block-end: 10px; width: auto; }
  .card-check, .card-menu, .folder-tile .tile-actions { opacity: 1; }
  .table .row-actions { opacity: 1; }
  .workspace.has-inspector .inspector { width: 100%; }
  .page-head h2 { font-size: 18px; }
  .data-table .hide-sm { display: none; }
}
@container gonja (max-width: 440px) {
  .file-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .folder-grid { grid-template-columns: minmax(0, 1fr); }
  .card-body { padding: 8px 10px 9px; }
  .card-meta .date { display: none; }
  .header { padding: 12px 12px 10px; gap: 10px; }
  .content { padding: 12px 12px 28px; }
  .picker .content { padding: 12px; }
  .segmented button { padding: 0 7px; }
  .table td, .table th { padding: 0 8px; }
  .props { grid-template-columns: minmax(0, 1fr); gap: 2px 0; }
  .props dd { margin-bottom: 8px; }
}
@media (max-width: 640px) {
  .picker-overlay { padding: 0; }
  .picker-dialog { width: 100%; height: 100%; border-radius: 0; }
  .picker-foot { flex-wrap: wrap; padding: 10px 12px; }
  .picker-foot .summary { flex: 1 1 100%; }
  .picker-foot > .btn { flex: 1 1 0; }
  .overlay { padding: 12px; align-items: end; }
  .dialog { width: 100%; max-height: 92vh; }
}
`
