// Fonts are embedded at build time (scripts/build-studio.mjs).
declare const __FONT_CSS__: string;
const fonts = typeof __FONT_CSS__ === "string" ? __FONT_CSS__ : "";

/**
 * A proof desk: a quiet graphite interface in Inter, the document itself set
 * in Newsreader, and one vermilion accent for the proofreader's marks (fields
 * changed since the published revision) and keyboard focus.
 */
export const STUDIO_CSS = `${fonts}
:root {
  color-scheme: light;
  --bg: #fafafa; --side: #f4f4f5; --card: #ffffff; --raised: #f4f4f5;
  --line: rgba(23, 23, 23, 0.08); --line-strong: rgba(23, 23, 23, 0.14);
  --text: #171717; --text-2: #525252; --text-3: #737373;
  --mark: #c2410c; --mark-soft: rgba(194, 65, 12, 0.08);
  --ok: #16a34a; --bad: #dc2626; --bad-soft: rgba(220, 38, 38, 0.06);
  --ui: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
  --read: "Newsreader Variable", Georgia, serif;
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --bg: #141415; --side: #0f0f10; --card: #19191b; --raised: #232325;
    --line: rgba(237, 237, 237, 0.08); --line-strong: rgba(237, 237, 237, 0.14);
    --text: #ededed; --text-2: #a1a1a6; --text-3: #85858b;
    --mark: #f07a4a; --mark-soft: rgba(240, 122, 74, 0.10);
    --ok: #4cc38a; --bad: #e5484d; --bad-soft: rgba(229, 72, 77, 0.10);
  }
}
* { box-sizing: border-box; }
body { margin: 0; font: 400 14px/20px var(--ui); background: var(--bg); color: var(--text); -webkit-font-smoothing: antialiased; }
:focus-visible { outline: 2px solid var(--mark); outline-offset: 2px; }

button {
  font: 500 13px/20px var(--ui); height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--line-strong); background: var(--card); color: var(--text);
  transition: background-color 150ms var(--ease), border-color 150ms var(--ease), color 150ms var(--ease);
}
button:hover:not(:disabled) { background: var(--raised); }
button:active:not(:disabled) { transform: scale(0.98); }
button:disabled { color: var(--text-3); cursor: not-allowed; }
button.primary { background: var(--text); border-color: var(--text); color: var(--bg); }
button.primary:hover:not(:disabled) { background: var(--text-2); border-color: var(--text-2); }
button.primary:disabled { background: var(--raised); border-color: var(--line); color: var(--text-3); }
button.quiet { border-color: transparent; background: none; color: var(--text-2); }
button.quiet:hover:not(:disabled) { background: var(--raised); color: var(--text); }
input, select {
  font: 400 14px/20px var(--ui); width: 100%; height: 36px; padding: 0 12px; border-radius: 8px;
  border: 1px solid var(--line-strong); background: var(--card); color: var(--text);
  transition: border-color 150ms var(--ease);
}
input:hover:not(:disabled), select:hover:not(:disabled) { border-color: var(--text-3); }
input:disabled, select:disabled { background: transparent; border-color: var(--line); color: var(--text-2); }

/* Shell: sidebar 240; then a page, or a list (340) and a document, or a document with its preview. */
.studio { display: grid; height: 100vh; }
.studio.two, .studio.focus { grid-template-columns: 240px minmax(0, 1fr); }
.studio.three { grid-template-columns: 240px 340px minmax(0, 1fr); }
button.icon { width: 32px; padding: 0; display: inline-grid; place-items: center; }
button.on { background: var(--raised); color: var(--text); }
button.link { height: auto; padding: 0; border: 0; background: none; color: var(--text-3); font-weight: 400; font-size: 13px; }
button.link:hover:not(:disabled) { background: none; color: var(--text); }
.spacer { flex: 1; }
.keycap { display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 4px; border-radius: 4px; border: 1px solid var(--line-strong); border-bottom-width: 2px; font: 500 11px/1 var(--ui); color: var(--text-3); background: var(--card); }
.badge { display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; font: 500 12px/1 var(--ui); background: rgba(127,127,127,0.25); }
.blank { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px; color: var(--text-3); text-align: center; font-size: 13px; }

/* People: initials on a muted tone each person keeps. */
.avatar { display: inline-grid; place-items: center; border-radius: 50%; color: #fff; font-weight: 600; flex-shrink: 0; letter-spacing: 0.02em; user-select: none; }
.avatar.ring { box-shadow: 0 0 0 2px var(--bg); }
.avatar.more { width: 24px; height: 24px; background: var(--raised); color: var(--text-2); font-size: 11px; }
.avatars { display: inline-flex; } .avatars > * + * { margin-left: -6px; }

.types { background: var(--side); border-right: 1px solid var(--line); padding: 16px 12px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: baseline; gap: 8px; height: 32px; padding: 0 8px; margin-bottom: 16px; }
.jump { display: flex; align-items: center; gap: 8px; width: 100%; margin-bottom: 16px; color: var(--text-3); font-weight: 400; padding: 0 6px 0 10px; }
.jump span:not(.keycap) { flex: 1; text-align: left; }
.live-dot { margin-left: auto; width: 6px; height: 6px; border-radius: 3px; background: var(--ok); }
.brand b { font-weight: 600; font-size: 15px; }
.brand span { color: var(--text-3); font: 12px/16px var(--mono); }
.nav-label { color: var(--text-3); font-size: 12px; padding: 0 8px; margin: 16px 0 8px; }
.type { display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 8px; margin-bottom: 2px; border: 1px solid transparent; background: none; color: var(--text-2); font-weight: 400; text-align: left; }
.type:hover:not(:disabled) { background: var(--raised); color: var(--text); }
.type.active { background: var(--card); border-color: var(--line); color: var(--text); font-weight: 500; }
.type svg { color: var(--text-3); flex-shrink: 0; } .type.active svg { color: var(--text-2); }
.who { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 12px 0 0 4px; border-top: 1px solid var(--line); }
.who-text { flex: 1; min-width: 0; }
.who-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who-role { color: var(--text-3); font-size: 12px; }

.list { border-right: 1px solid var(--line); overflow: auto; background: var(--bg); }
.list header { display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 16px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--bg); z-index: 1; }
.list h2 { margin: 0; font-size: 15px; font-weight: 500; }
.list-tools { padding: 12px 12px 4px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid var(--line); }
.search { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 8px 0 12px; border-radius: 8px; border: 1px solid var(--line-strong); background: var(--card); color: var(--text-3); }
.search:focus-within { border-color: var(--text-3); }
.search input { border: 0; height: 32px; padding: 0; background: none; } .search input:focus { outline: none; }
.tabs { display: flex; gap: 2px; margin: 0 -4px; overflow-x: auto; }
.tab { height: 32px; padding: 0 8px; border: 0; background: none; color: var(--text-3); font-weight: 500; display: inline-flex; align-items: center; gap: 6px; border-radius: 0; box-shadow: inset 0 -2px 0 transparent; }
.tab:hover:not(:disabled) { background: none; color: var(--text); }
.tab.on { color: var(--text); background: none; box-shadow: inset 0 -2px 0 var(--text); }
.count-badge { font: 11px/1 var(--mono); color: var(--text-3); }
.list ul { list-style: none; margin: 0; padding: 8px; }
.list li { display: flex; flex-direction: column; gap: 4px; padding: 10px 10px; margin-bottom: 2px; border-radius: 8px; border: 1px solid transparent; cursor: pointer; transition: background-color 150ms var(--ease); }
.li-top { display: flex; align-items: center; gap: 8px; } .li-top .label { font-weight: 500; }
.excerpt { color: var(--text-2); font-size: 13px; line-height: 18px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.li-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
.li-meta .state { font-size: 12px; }
.by { display: inline-flex; align-items: center; gap: 6px; color: var(--text-3); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.list li:hover { background: var(--raised); }
.list li.selected { background: var(--card); border-color: var(--line); }
.list .label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.list .untitled { color: var(--text-3); }
.list-note { color: var(--text-3); padding: 16px; }

/* Status: a dot, a word, a revision number like a proof stamp. */
.state { display: inline-flex; align-items: center; gap: 8px; color: var(--text-2); font-size: 13px; white-space: nowrap; }
.dot { width: 8px; height: 8px; border-radius: 4px; flex-shrink: 0; border: 1.5px solid var(--text-3); }
.dot.published { background: var(--ok); border-color: var(--ok); }
.dot.changes { background: var(--mark); border-color: var(--mark); }
.rev { font: 12px/16px var(--mono); color: var(--text-3); font-variant-numeric: tabular-nums; }

.editor { overflow: auto; }
.empty { display: grid; place-items: center; height: 100%; color: var(--text-3); }
.document { max-width: 800px; padding: 32px 40px 96px; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 32px; }
.doc-head-main { min-width: 0; }
.crumbs { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; min-height: 20px; }
.doc-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; }
.edited { color: var(--text-3); font-size: 13px; }
button .state { color: inherit; font-size: inherit; }
.split .doc-header { flex-wrap: wrap; gap: 16px; }
.split .doc-title { font-size: 28px; }
.doc-title { margin: 0 0 8px; font: 500 32px/1.15 var(--read); letter-spacing: -0.01em; }
.doc-title.untitled { color: var(--text-3); }
.actions { display: flex; gap: 8px; flex-shrink: 0; }
.notice { display: flex; gap: 8px; align-items: flex-start; padding: 12px 16px; border-radius: 8px; margin-bottom: 24px; font-size: 13px; }
.notice.error { background: var(--bad-soft); color: var(--bad); }
.notice.todo { background: var(--raised); color: var(--text-2); }
.notice svg { flex-shrink: 0; margin-top: 2px; }

.fields { display: flex; flex-direction: column; gap: 24px; }
.field { position: relative; }
.field.changed::before { content: ""; position: absolute; left: -16px; top: 0; bottom: 0; width: 2px; border-radius: 1px; background: var(--mark); }
.field-label { display: flex; gap: 8px; align-items: baseline; margin-bottom: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.field-label .name::first-letter { text-transform: uppercase; }
.field-label .req { font-weight: 400; color: var(--text-3); }
.field-side { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; }
.field-label .mark { font: 12px/16px var(--mono); color: var(--mark); }
.field-hint { display: flex; align-items: center; gap: 6px; color: var(--text-3); font-size: 12px; margin-top: 8px; }
.grow { position: relative; flex: 1; }
.count { position: absolute; right: 10px; top: 10px; font: 11px/16px var(--mono); color: var(--text-3); }
.count.over { color: var(--bad); }
.field-problem { color: var(--text-3); font-size: 12px; margin-top: 8px; }
.row { display: flex; gap: 8px; } .row button { flex-shrink: 0; }

.richtext { border: 1px solid var(--line-strong); border-radius: 12px; background: var(--card); transition: border-color 150ms var(--ease); }
.richtext:focus-within { border-color: var(--text-3); }
.richtext.readonly { border-color: var(--line); background: transparent; }
.richtext .ProseMirror { min-height: 160px; padding: 16px 20px; outline: none; font: 400 17px/28px var(--read); }
.richtext .ProseMirror p { margin: 0 0 12px; }
.richtext .ProseMirror h2 { font: 500 22px/30px var(--read); margin: 20px 0 8px; }
.richtext .ProseMirror ul, .richtext .ProseMirror ol { padding-left: 24px; margin: 0 0 12px; }
.richtext .ProseMirror blockquote { margin: 0 0 12px; padding-left: 16px; border-left: 2px solid var(--line-strong); color: var(--text-2); font-style: italic; }
.toolbar .sep { width: 1px; margin: 6px 4px; background: var(--line); }
.toolbar .words { margin-left: auto; align-self: center; padding-right: 8px; font: 12px/16px var(--mono); color: var(--text-3); }

/* Images: the frame, its focal point, and the crops it produces. */
.image-field { display: flex; flex-direction: column; gap: 12px; }
.image-frame { position: relative; border-radius: 12px; overflow: hidden; background: var(--raised); line-height: 0; }
.image-frame.editable { cursor: crosshair; }
.image-full { width: 100%; max-height: 360px; object-fit: contain; display: block; }
.focal { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.4), 0 1px 4px rgba(0,0,0,0.3); pointer-events: none; transition: left 200ms var(--ease), top 200ms var(--ease); }
.crops { display: flex; gap: 12px; align-items: flex-end; }
.crops figure { margin: 0; display: flex; flex-direction: column; gap: 4px; }
.crops figcaption { font-size: 11px; color: var(--text-3); }
.crop { height: 64px; width: auto; object-fit: cover; border-radius: 6px; display: block; background: var(--raised); }
.image-empty { height: 120px; width: 100%; border-style: dashed; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-3); font-weight: 400; }
.image-none { color: var(--text-3); font-size: 13px; }
.img-pending { display: block; background: var(--raised); min-height: 48px; }
.toolbar { display: flex; gap: 4px; padding: 4px; border-bottom: 1px solid var(--line); }
.toolbar button { width: 32px; padding: 0; display: grid; place-items: center; border-color: transparent; background: none; color: var(--text-2); border-radius: 8px; }
.toolbar button:hover:not(:disabled) { background: var(--raised); color: var(--text); }
.toolbar button.on { background: var(--raised); color: var(--text); }
.lock-note { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-2); padding: 8px 16px; border-bottom: 1px solid var(--line); }

.history { border: 1px solid var(--line); border-radius: 12px; margin-bottom: 24px; background: var(--card); }
.history header { display: flex; justify-content: space-between; align-items: center; height: 44px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
.history ol { list-style: none; margin: 0; padding: 4px 8px; }
.history li { display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 8px; }
.history li .who { border: 0; padding: 0; margin: 0; color: var(--text-2); }
.history li button { margin-left: auto; }
.stamp { display: inline-block; padding: 1px 6px; border: 1px solid currentColor; border-radius: 4px; transform: rotate(-2deg); color: var(--text-2); }
.history .note { padding: 12px 16px; color: var(--text-3); }

.signin { max-width: 320px; margin: 20vh auto 0; display: flex; flex-direction: column; gap: 16px; }
.signin h1 { font: 500 24px/1.2 var(--read); margin: 0 0 8px; }
.signin p { margin: -8px 0 8px; color: var(--text-3); font-size: 13px; }
.signin label { display: flex; flex-direction: column; gap: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.signin button { height: 36px; }

/* Pages: home and media. */
.home, .media { overflow: auto; padding: 40px 48px 96px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; margin-bottom: 32px; max-width: 1120px; }
.page-title { margin: 0 0 6px; font: 500 32px/1.15 var(--read); letter-spacing: -0.01em; }
.page-sub { margin: 0; color: var(--text-3); }
.tally { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; margin-bottom: 32px; max-width: 1120px; }
.tally-card { height: auto; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 16px; border-radius: 12px; border-color: var(--line); text-align: left; }
.tally-name { color: var(--text-2); font-weight: 500; }
.tally-num { font: 500 28px/1.1 var(--read); font-variant-numeric: tabular-nums; }
.home-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; max-width: 1120px; align-items: start; }
.panel { border: 1px solid var(--line); border-radius: 12px; background: var(--card); overflow: hidden; }
.panel > header { display: flex; justify-content: space-between; align-items: center; height: 44px; padding: 0 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
.rows { list-style: none; margin: 0; padding: 4px; }
.rows li { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: 8px; cursor: pointer; transition: background-color 150ms var(--ease); }
.rows li:hover:not(.static) { background: var(--raised); }
.rows li.static { cursor: default; }
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-main .label, .row-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-main .untitled { color: var(--text-3); }
.row-sub { color: var(--text-3); font-size: 12px; }
.row-sub i { font-style: normal; color: var(--text-2); }
.rows .go { color: var(--text-3); opacity: 0; transition: opacity 150ms var(--ease); } .rows li:hover .go { opacity: 1; }
.media-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 16px; max-width: 1120px; }
.media-grid.small { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; padding: 16px; max-height: 60vh; overflow: auto; }
.media-grid .blank { grid-column: 1 / -1; }
.media-item { position: relative; margin: 0; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--card); }
.thumb { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; background: var(--raised); }
.media-item figcaption { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px 10px; }
.media-name { font-weight: 500; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.media-delete { position: absolute; top: 8px; right: 8px; background: var(--card) !important; opacity: 0; transition: opacity 150ms var(--ease); }
.media-item:hover .media-delete, .media-delete:focus-visible { opacity: 1; }
.media-pick { height: auto; padding: 0; border-radius: 8px; overflow: hidden; border: 2px solid transparent; }
.media-pick:hover:not(:disabled) { border-color: var(--text); background: none; }
.dropping { outline: 2px dashed var(--mark); outline-offset: -8px; }

/* Dialogs: the palette, the image picker and the review sheet. */
.scrim { position: fixed; inset: 0; background: rgba(10, 10, 12, 0.32); display: grid; place-items: center; z-index: 20; animation: fade 150ms var(--ease); padding: 24px; }
.scrim.top { place-items: start center; padding-top: 14vh; }
.dialog { background: var(--card); border: 1px solid var(--line-strong); border-radius: 12px; box-shadow: 0 24px 64px rgba(0,0,0,0.24); width: min(720px, 100%); max-height: calc(100vh - 48px); display: flex; flex-direction: column; animation: rise 200ms var(--ease); overflow: hidden; }
.dialog > header { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) scale(0.99); } }
@media (prefers-reduced-motion: reduce) { .scrim, .dialog { animation: none; } .focal { transition: none; } }
.palette { width: min(600px, 100%); }
.palette-input { display: flex; align-items: center; gap: 10px; padding: 0 12px 0 16px; border-bottom: 1px solid var(--line); color: var(--text-3); }
.palette-input input { border: 0; height: 52px; padding: 0; font-size: 15px; background: none; } .palette-input input:focus { outline: none; }
.palette ul { list-style: none; margin: 0; padding: 4px 8px 8px; overflow: auto; max-height: 50vh; }
.palette-group { padding: 12px 8px 4px; font-size: 12px; color: var(--text-3); }
.palette-item { display: flex; align-items: center; gap: 12px; width: 100%; height: 40px; padding: 0 8px; border: 0; background: none; font-weight: 400; text-align: left; }
.palette-item.on, .palette-item:hover:not(:disabled) { background: var(--raised); }
.palette-icon { width: 16px; display: grid; place-items: center; color: var(--text-3); }
.palette-label { flex-shrink: 0; max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.palette-hint { flex: 1; min-width: 0; color: var(--text-3); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.palette-none { padding: 16px 8px; color: var(--text-3); }
.palette footer { display: flex; gap: 16px; padding: 8px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--text-3); }
.palette footer span { display: inline-flex; align-items: center; gap: 4px; }
.sheet { width: min(760px, 100%); }
.sheet-title { font: 500 20px/1.3 var(--read); }
.sheet-body { overflow: auto; padding: 8px 0; }
.proof-row { padding: 12px 24px 16px; border-bottom: 1px solid var(--line); position: relative; }
.proof-row::before { content: ""; position: absolute; left: 12px; top: 14px; bottom: 16px; width: 2px; border-radius: 1px; background: var(--mark); }
.proof-row:last-child { border-bottom: 0; }
.proof-row header { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.plus { color: var(--ok); } .minus { color: var(--mark); }
.proof { white-space: pre-wrap; overflow-wrap: anywhere; }
.proof.reading { font: 400 16px/26px var(--read); max-height: 320px; overflow: auto; }
.proof del { color: var(--mark); text-decoration: line-through; text-decoration-thickness: 1.5px; background: var(--mark-soft); border-radius: 2px; }
.proof ins { text-decoration: underline; text-decoration-color: var(--ok); text-decoration-thickness: 2px; text-underline-offset: 3px; }
.proof-images { display: flex; align-items: center; gap: 12px; }
.proof-thumb { width: 120px; height: 80px; object-fit: cover; border-radius: 8px; display: grid; place-items: center; background: var(--raised); color: var(--text-3); font-size: 12px; }
.proof-thumb.was { opacity: 0.55; filter: grayscale(0.6); }
.arrow { color: var(--text-3); }
.dialog > footer { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--line); }
.dialog > footer .notice { margin: 0; padding: 6px 10px; }
.dialog > footer .keycap { background: transparent; border-color: rgba(127,127,127,0.5); color: inherit; opacity: 0.7; }
.picker > .notice { margin: 12px 16px 0; }

/* Preview: the document as a reader sees it, beside the form. */
.split { display: grid; grid-template-columns: minmax(420px, 1fr) minmax(380px, 1fr); height: 100%; }
.split-form { overflow: auto; border-right: 1px solid var(--line); }
.split .document { padding: 32px 32px 96px; }
.preview { overflow: auto; background: var(--card); }
.preview > header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 24px; border-bottom: 1px solid var(--line); background: var(--card); }
.preview-label { font-weight: 500; }
.segmented { display: inline-flex; padding: 2px; border-radius: 8px; background: var(--raised); }
.segmented button { height: 28px; border: 0; background: none; color: var(--text-3); border-radius: 6px; }
.segmented button.on { background: var(--card); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.12); }
.reader { max-width: 640px; margin: 0 auto; padding: 48px 32px 96px; font: 400 18px/30px var(--read); }
.kicker { font: 500 12px/16px var(--ui); letter-spacing: 0.08em; text-transform: uppercase; color: var(--mark); margin-bottom: 12px; }
.reader h1 { font: 500 40px/1.1 var(--read); letter-spacing: -0.015em; margin: 0 0 16px; }
.reader .dek { font-size: 21px; line-height: 30px; color: var(--text-2); margin: 0 0 16px; }
.reader .byline { font: 500 13px/20px var(--ui); color: var(--text-3); margin: 0 0 24px; }
.reader figure { margin: 0 0 32px; }
.reader .cover { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; display: block; }
.reader figcaption { font: 12px/18px var(--ui); color: var(--text-3); margin-top: 8px; }
.reader-body p { margin: 0 0 20px; }
.reader-body h2 { font: 500 26px/1.25 var(--read); margin: 36px 0 12px; }
.reader-body h3 { font: 500 21px/1.3 var(--read); margin: 28px 0 8px; }
.reader-body blockquote { margin: 0 0 20px; padding-left: 20px; border-left: 2px solid var(--mark); font-style: italic; color: var(--text-2); }
.reader-body ul, .reader-body ol { padding-left: 24px; margin: 0 0 20px; }
.reader-body a { color: inherit; text-decoration-color: var(--mark); }
`;
