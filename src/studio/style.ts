/**
 * The studio wears tapedb's identity by default: a warm graphite ground,
 * Space Grotesk for display, Inter for the interface, JetBrains Mono for
 * labels and numbers, and tapedb orange as the one accent (primary actions,
 * focus, and the proofreader's marks on changed fields). Reading text is set
 * in Newsreader. Every token here can be replaced through `brand` in
 * the CMS extension; the server writes the overrides after this sheet.
 */
export const STUDIO_CSS = `
:root {
  color-scheme: light;
  --ground: #fafaf9; --surface: #f1f1ef; --card: #ffffff; --raised: #e9e9e6;
  --line: #e3e3df; --line-strong: #c4c4bf;
  --text: #141516; --text-2: #4a4f55; --text-3: #5e646b;
  --accent: #b8440a; --accent-soft: #f6e4d8; --on-accent: #fafaf9;
  --ok: #1f6f63; --danger: #b42318; --danger-soft: rgba(180, 35, 24, 0.07);
  --display: "Space Grotesk", ui-sans-serif, system-ui, sans-serif;
  --ui: "Inter", ui-sans-serif, system-ui, sans-serif;
  --reading: "Newsreader", Georgia, serif;
  --mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  --control: 4px; --panel: 6px;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-scheme="light"]) {
    color-scheme: dark;
    --ground: #0c0d0e; --surface: #101214; --card: #131517; --raised: #1a1d20;
    --line: #25292d; --line-strong: #3a4046;
    --text: #eceef0; --text-2: #a9b0b7; --text-3: #838b93;
    --accent: #ff6b1a; --accent-soft: #2a1a10; --on-accent: #0c0d0e;
    --ok: #4fb8a8; --danger: #f97066; --danger-soft: rgba(249, 112, 102, 0.10);
  }
}
:root[data-scheme="dark"] {
  color-scheme: dark;
  --ground: #0c0d0e; --surface: #101214; --card: #131517; --raised: #1a1d20;
  --line: #25292d; --line-strong: #3a4046;
  --text: #eceef0; --text-2: #a9b0b7; --text-3: #838b93;
  --accent: #ff6b1a; --accent-soft: #2a1a10; --on-accent: #0c0d0e;
  --ok: #4fb8a8; --danger: #f97066; --danger-soft: rgba(249, 112, 102, 0.10);
}
* { box-sizing: border-box; }
body { margin: 0; font: 400 14px/20px var(--ui); background: var(--ground); color: var(--text); -webkit-font-smoothing: antialiased; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

button {
  font: 500 13px/20px var(--ui); height: 32px; padding: 0 12px; border-radius: var(--control); cursor: pointer;
  border: 1px solid var(--line-strong); background: var(--card); color: var(--text);
  transition: background-color 150ms var(--ease), border-color 150ms var(--ease), color 150ms var(--ease);
}
button:hover:not(:disabled) { background: var(--raised); }
button:active:not(:disabled) { transform: scale(0.98); }
button:disabled { color: var(--text-3); cursor: not-allowed; }
button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
button.primary:hover:not(:disabled) { background: var(--accent); filter: brightness(1.08); }
button.primary:disabled { background: var(--raised); border-color: var(--line); color: var(--text-3); }
button.quiet { border-color: transparent; background: none; color: var(--text-2); }
button.quiet:hover:not(:disabled) { background: var(--raised); color: var(--text); }
input, select {
  font: 400 14px/20px var(--ui); width: 100%; height: 36px; padding: 0 12px; border-radius: var(--control);
  border: 1px solid var(--line-strong); background: var(--card); color: var(--text);
  transition: border-color 150ms var(--ease);
}
textarea {
  font: 400 14px/22px var(--ui); width: 100%; padding: 8px 12px; border-radius: var(--control); resize: vertical; display: block;
  border: 1px solid var(--line-strong); background: var(--card); color: var(--text); transition: border-color 150ms var(--ease);
}
textarea.json { font: 13px/20px var(--mono); }
textarea:hover:not(:disabled) { border-color: var(--text-3); }
textarea:disabled { background: transparent; border-color: var(--line); color: var(--text-2); }
input[type="date"], input[type="datetime-local"] { width: auto; min-width: 220px; }
.field-description { margin: -4px 0 8px; color: var(--text-3); font-size: 13px; }
.switch { display: inline-flex; align-items: center; gap: 10px; cursor: pointer; color: var(--text-2); }
.switch.disabled { cursor: default; opacity: 0.7; }
.switch input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.switch .track { width: 36px; height: 20px; border-radius: 10px; background: var(--line-strong); position: relative; transition: background-color 150ms var(--ease); }
.switch .thumb { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--card); box-shadow: 0 1px 2px rgba(0,0,0,0.2); transition: transform 200ms var(--ease); }
.switch input:checked + .track { background: var(--accent); }
.switch input:checked + .track .thumb { transform: translateX(16px); }
.switch input:focus-visible + .track { outline: 2px solid var(--accent); outline-offset: 2px; }
.workspaces { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.workspaces button { width: 100%; height: auto; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left; font-weight: 400; }
.ws-id { font: 12px/16px var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reader.custom { font: inherit; }
.panel-body { padding: 12px 16px 16px; }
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
.avatar.ring { box-shadow: 0 0 0 2px var(--ground); }
.avatar.more { width: 24px; height: 24px; background: var(--raised); color: var(--text-2); font-size: 11px; }
.avatars { display: inline-flex; } .avatars > * + * { margin-left: -6px; }

.types { background: var(--surface); border-right: 1px solid var(--line); padding: 16px 12px; display: flex; flex-direction: column; }
/* Brand: the tapedb cassette and wordmark, or the app's own logo and name. */
.brand { display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 6px; margin-bottom: 16px; color: var(--text); min-width: 0; }
.brand .cassette { flex-shrink: 0; }
.wordmark { font: 600 19px/1 var(--display); letter-spacing: -0.02em; white-space: nowrap; }
.wordmark i { font-style: normal; color: var(--accent); }
.brand-tag { padding-left: 10px; border-left: 1px solid var(--line-strong); font: 500 11px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
.brand-logo { height: 28px; width: auto; max-width: 120px; object-fit: contain; flex-shrink: 0; }
.brand-name { font: 600 16px/1.1 var(--display); letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hub { transform-box: view-box; animation: hub 3s linear infinite; animation-play-state: paused; }
.hub.left { transform-origin: 22px 28px; } .hub.right { transform-origin: 42px 28px; }
.writing .hub { animation-play-state: running; }
@keyframes hub { to { transform: rotate(360deg); } }
.powered { display: flex; align-items: center; gap: 6px; padding: 8px 6px 0; color: var(--text-3); font: 500 11px/16px var(--mono); letter-spacing: 0.04em; text-decoration: none; }
.powered:hover { color: var(--text-2); }
.jump { display: flex; align-items: center; gap: 8px; width: 100%; margin-bottom: 16px; color: var(--text-3); font-weight: 400; padding: 0 6px 0 10px; }
.jump span:not(.keycap) { flex: 1; text-align: left; }
.live-dot { margin-left: auto; width: 6px; height: 6px; border-radius: 3px; background: var(--ok); }
.nav-label { font: 500 11px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); padding: 0 8px; margin: 20px 0 8px; }
.type { display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 8px; margin-bottom: 2px; border: 1px solid transparent; background: none; color: var(--text-2); font-weight: 400; text-align: left; }
.type:hover:not(:disabled) { background: var(--raised); color: var(--text); }
.type.active { background: var(--card); border-color: var(--line); color: var(--text); font-weight: 500; }
.type svg { color: var(--text-3); flex-shrink: 0; } .type.active svg { color: var(--text-2); }
.types > .who { margin-top: auto; } .who { display: flex; align-items: center; gap: 10px; padding: 12px 0 0 4px; border-top: 1px solid var(--line); }
.who-text { flex: 1; min-width: 0; }
.who-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who-role { color: var(--text-3); font-size: 12px; }

.list { border-right: 1px solid var(--line); overflow: auto; background: var(--ground); }
.list header { display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 16px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--ground); z-index: 1; }
.list h2 { margin: 0; font-size: 15px; font-weight: 500; }
.list-tools { padding: 12px 12px 4px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid var(--line); }
.search { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 8px 0 12px; border-radius: var(--control); border: 1px solid var(--line-strong); background: var(--card); color: var(--text-3); }
.search:focus-within { border-color: var(--text-3); }
.search input { border: 0; height: 32px; padding: 0; background: none; } .search input:focus { outline: none; }
.tabs { display: flex; gap: 2px; margin: 0 -4px; overflow-x: auto; }
.tab { height: 32px; padding: 0 8px; border: 0; background: none; color: var(--text-3); font-weight: 500; display: inline-flex; align-items: center; gap: 6px; border-radius: 0; box-shadow: inset 0 -2px 0 transparent; }
.tab:hover:not(:disabled) { background: none; color: var(--text); }
.tab.on { color: var(--text); background: none; box-shadow: inset 0 -2px 0 var(--text); }
.count-badge { font: 11px/1 var(--mono); color: var(--text-3); }
.list ul { list-style: none; margin: 0; padding: 8px; }
.list li { display: flex; flex-direction: column; gap: 4px; padding: 10px 10px; margin-bottom: 2px; border-radius: var(--control); border: 1px solid transparent; cursor: pointer; transition: background-color 150ms var(--ease); }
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
.dot.changes { background: var(--accent); border-color: var(--accent); }
.rev { font: 12px/16px var(--mono); color: var(--text-3); font-variant-numeric: tabular-nums; }

.editor { overflow: auto; }
.empty { display: grid; place-items: center; height: 100%; color: var(--text-3); }
.document { max-width: 800px; padding: 32px 40px 96px; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 32px; }
.doc-head-main { min-width: 0; flex: 1; }
.crumbs { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; min-height: 20px; }
.doc-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; }
.edited { color: var(--text-3); font-size: 13px; }
button .state { color: inherit; font-size: inherit; }
.split .doc-header { flex-wrap: wrap; gap: 16px; }
.split .doc-title { font-size: 28px; }
.doc-title { margin: 0 0 8px; font: 600 32px/1.15 var(--display); letter-spacing: -0.02em; color: var(--text); }
.doc-title.untitled { color: var(--text-3); }
.actions { display: flex; gap: 8px; flex-shrink: 0; }
.notice { display: flex; gap: 8px; align-items: flex-start; padding: 12px 16px; border-radius: var(--control); margin-bottom: 24px; font-size: 13px; }
.notice.error { background: var(--danger-soft); color: var(--danger); }
.notice.todo { background: var(--raised); color: var(--text-2); }
.notice svg { flex-shrink: 0; margin-top: 2px; }

.fields { display: flex; flex-direction: column; gap: 24px; }
.field { position: relative; }
.field.changed::before { content: ""; position: absolute; left: -16px; top: 0; bottom: 0; width: 2px; border-radius: 1px; background: var(--accent); }
.field-label { display: flex; gap: 8px; align-items: baseline; margin-bottom: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.field-label .name::first-letter { text-transform: uppercase; }
.field-label .req { font-weight: 400; color: var(--text-3); }
.field-side { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; }
.field-label .mark { font: 12px/16px var(--mono); color: var(--accent); }
.field-hint { display: flex; align-items: center; gap: 6px; color: var(--text-3); font-size: 12px; margin-top: 8px; }
.grow { position: relative; flex: 1; }
.count { position: absolute; right: 10px; top: 10px; font: 11px/16px var(--mono); color: var(--text-3); }
.count.over { color: var(--danger); }
.field-problem { color: var(--text-3); font-size: 12px; margin-top: 8px; }
.row { display: flex; gap: 8px; } .row button { flex-shrink: 0; }

.richtext { border: 1px solid var(--line-strong); border-radius: var(--panel); background: var(--card); transition: border-color 150ms var(--ease); }
.richtext:focus-within { border-color: var(--text-3); }
.richtext.readonly { border-color: var(--line); background: transparent; }
.richtext .ProseMirror { min-height: 160px; padding: 16px 20px; outline: none; font: 400 17px/28px var(--reading); }
.richtext .ProseMirror p { margin: 0 0 12px; }
.richtext .ProseMirror h2 { font: 500 22px/30px var(--reading); margin: 20px 0 8px; }
.richtext .ProseMirror ul, .richtext .ProseMirror ol { padding-left: 24px; margin: 0 0 12px; }
.richtext .ProseMirror blockquote { margin: 0 0 12px; padding-left: 16px; border-left: 2px solid var(--line-strong); color: var(--text-2); font-style: italic; }
.toolbar .sep { width: 1px; margin: 6px 4px; background: var(--line); }
.toolbar .words { margin-left: auto; align-self: center; padding-right: 8px; font: 12px/16px var(--mono); color: var(--text-3); }

/* Images: the frame, its focal point, and the crops it produces. */
.image-field { display: flex; flex-direction: column; gap: 12px; }
.image-frame { position: relative; border-radius: var(--panel); overflow: hidden; background: var(--raised); line-height: 0; }
.image-frame.editable { cursor: crosshair; }
.image-full { width: 100%; max-height: 360px; object-fit: contain; display: block; }
.focal { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.4), 0 1px 4px rgba(0,0,0,0.3); pointer-events: none; transition: left 200ms var(--ease), top 200ms var(--ease); }
.crops { display: flex; gap: 12px; align-items: flex-end; }
.crops figure { margin: 0; display: flex; flex-direction: column; gap: 4px; }
.crops figcaption { font-size: 11px; color: var(--text-3); }
.crop { height: 64px; width: auto; object-fit: cover; border-radius: var(--control); display: block; background: var(--raised); }
.image-empty { height: 120px; width: 100%; border-style: dashed; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--text-3); font-weight: 400; }
.image-none { color: var(--text-3); font-size: 13px; }
.img-pending { display: block; background: var(--raised); min-height: 48px; }
.toolbar { display: flex; gap: 4px; padding: 4px; border-bottom: 1px solid var(--line); }
.toolbar button { width: 32px; padding: 0; display: grid; place-items: center; border-color: transparent; background: none; color: var(--text-2); border-radius: var(--control); }
.toolbar button:hover:not(:disabled) { background: var(--raised); color: var(--text); }
.toolbar button.on { background: var(--raised); color: var(--text); }
.lock-note { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-2); padding: 8px 16px; border-bottom: 1px solid var(--line); }

.history { border: 1px solid var(--line); border-radius: var(--panel); margin-bottom: 24px; background: var(--card); }
.history header { display: flex; justify-content: space-between; align-items: center; height: 44px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
.history ol { list-style: none; margin: 0; padding: 4px 8px; }
.history li { display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 8px; }
.history li .who { border: 0; padding: 0; margin: 0; color: var(--text-2); }
.history li button { margin-left: auto; }
.stamp { display: inline-block; padding: 1px 6px; border: 1px solid currentColor; border-radius: 4px; transform: rotate(-2deg); color: var(--text-2); }
.history .note { padding: 12px 16px; color: var(--text-3); }

.signin { max-width: 360px; margin: 16vh auto 0; display: flex; flex-direction: column; gap: 16px; padding: 32px; border: 1px solid var(--line); border-radius: var(--panel); background: var(--card); }
.signin .brand { padding: 0; margin-bottom: 24px; }
.signin h1 { font: 600 26px/1.2 var(--display); letter-spacing: -0.02em; margin: 0 0 8px; color: var(--text); }
.signin p { margin: -8px 0 8px; color: var(--text-3); font-size: 13px; }
.signin label { display: flex; flex-direction: column; gap: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.signin button { height: 36px; }
.signin .sign-out { align-self: center; }

/* Pages: home and media. */
.home, .media { overflow: auto; padding: 40px 48px 96px; }
.page-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; margin-bottom: 32px; max-width: 1120px; }
.page-title { margin: 0 0 6px; font: 600 34px/1.1 var(--display); letter-spacing: -0.03em; }
.page-title i { font-style: normal; color: var(--accent); }
.page-sub { margin: 0; color: var(--text-3); }
.tally { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; margin-bottom: 32px; max-width: 1120px; }
.tally-card { height: auto; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 16px; border-radius: var(--panel); border-color: var(--line); text-align: left; }
.tally-name { color: var(--text-2); font-weight: 500; }
.tally-num { font: 600 30px/1.1 var(--display); letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--text); }
.home-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; max-width: 1120px; align-items: start; }
.panel { border: 1px solid var(--line); border-radius: var(--panel); background: var(--card); overflow: hidden; }
.panel > header { display: flex; justify-content: space-between; align-items: center; height: 44px; padding: 0 16px; border-bottom: 1px solid var(--line); font: 500 11px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
.rows { list-style: none; margin: 0; padding: 4px; }
.rows li { display: flex; align-items: center; gap: 12px; padding: 8px 12px; border-radius: var(--control); cursor: pointer; transition: background-color 150ms var(--ease); }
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
.media-item { position: relative; margin: 0; border: 1px solid var(--line); border-radius: var(--panel); overflow: hidden; background: var(--card); }
.thumb { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; background: var(--raised); }
.media-item figcaption { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px 10px; }
.media-name { font-weight: 500; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.media-delete { position: absolute; top: 8px; right: 8px; background: var(--card) !important; opacity: 0; transition: opacity 150ms var(--ease); }
.media-item:hover .media-delete, .media-delete:focus-visible { opacity: 1; }
.media-pick { height: auto; padding: 0; border-radius: var(--control); overflow: hidden; border: 2px solid transparent; }
.media-pick:hover:not(:disabled) { border-color: var(--text); background: none; }
.dropping { outline: 2px dashed var(--accent); outline-offset: -8px; }

/* Dialogs: the palette, the image picker and the review sheet. */
.scrim { position: fixed; inset: 0; background: rgba(10, 10, 12, 0.32); display: grid; place-items: center; z-index: 20; animation: fade 150ms var(--ease); padding: 24px; }
.scrim.top { place-items: start center; padding-top: 14vh; }
.dialog { background: var(--card); border: 1px solid var(--line-strong); border-radius: var(--panel); box-shadow: 0 24px 64px rgba(0,0,0,0.24); width: min(720px, 100%); max-height: calc(100vh - 48px); display: flex; flex-direction: column; animation: rise 200ms var(--ease); overflow: hidden; }
.dialog > header { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 8px 8px 8px 16px; border-bottom: 1px solid var(--line); font-weight: 500; }
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) scale(0.99); } }
@media (prefers-reduced-motion: reduce) { .scrim, .dialog { animation: none; } .focal { transition: none; } }
.palette { width: min(600px, 100%); }
.palette-input { display: flex; align-items: center; gap: 10px; padding: 0 12px 0 16px; border-bottom: 1px solid var(--line); color: var(--text-3); }
.palette-input input { border: 0; height: 52px; padding: 0; font-size: 15px; background: none; } .palette-input input:focus { outline: none; }
.palette ul { list-style: none; margin: 0; padding: 4px 8px 8px; overflow: auto; max-height: 50vh; }
.palette-group { padding: 12px 8px 4px; font: 500 11px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); }
.palette-item { display: flex; align-items: center; gap: 12px; width: 100%; height: 40px; padding: 0 8px; border: 0; background: none; font-weight: 400; text-align: left; }
.palette-item.on, .palette-item:hover:not(:disabled) { background: var(--raised); }
.palette-icon { width: 16px; display: grid; place-items: center; color: var(--text-3); }
.palette-label { flex-shrink: 0; max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.palette-hint { flex: 1; min-width: 0; color: var(--text-3); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.palette-none { padding: 16px 8px; color: var(--text-3); }
.palette footer { display: flex; gap: 16px; padding: 8px 16px; border-top: 1px solid var(--line); font-size: 12px; color: var(--text-3); }
.palette footer span { display: inline-flex; align-items: center; gap: 4px; }
.sheet { width: min(760px, 100%); }
.sheet-title { font: 600 20px/1.3 var(--display); letter-spacing: -0.01em; }
.sheet-body { overflow: auto; padding: 8px 0; }
.proof-row { padding: 12px 24px 16px; border-bottom: 1px solid var(--line); position: relative; }
.proof-row::before { content: ""; position: absolute; left: 12px; top: 14px; bottom: 16px; width: 2px; border-radius: 1px; background: var(--accent); }
.proof-row:last-child { border-bottom: 0; }
.proof-row header { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.plus { color: var(--ok); } .minus { color: var(--accent); }
.proof { white-space: pre-wrap; overflow-wrap: anywhere; }
.proof.reading { font: 400 16px/26px var(--reading); max-height: 320px; overflow: auto; }
.proof del { color: var(--accent); text-decoration: line-through; text-decoration-thickness: 1.5px; background: var(--accent-soft); border-radius: 2px; }
.proof ins { text-decoration: underline; text-decoration-color: var(--ok); text-decoration-thickness: 2px; text-underline-offset: 3px; }
.proof-images { display: flex; align-items: center; gap: 12px; }
.proof-thumb { width: 120px; height: 80px; object-fit: cover; border-radius: var(--control); display: grid; place-items: center; background: var(--raised); color: var(--text-3); font-size: 12px; }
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
.segmented { display: inline-flex; padding: 2px; border-radius: var(--control); background: var(--raised); }
.segmented button { height: 28px; border: 0; background: none; color: var(--text-3); border-radius: var(--control); }
.segmented button.on { background: var(--card); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.12); }
.reader { max-width: 640px; margin: 0 auto; padding: 48px 32px 96px; font: 400 18px/30px var(--reading); }
.kicker { font: 500 12px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); margin-bottom: 12px; }
.reader h1 { font: 500 40px/1.1 var(--reading); letter-spacing: -0.015em; margin: 0 0 16px; }
.reader .dek { font-size: 21px; line-height: 30px; color: var(--text-2); margin: 0 0 16px; }
.reader .byline { font: 500 13px/20px var(--ui); color: var(--text-3); margin: 0 0 24px; }
.reader figure { margin: 0 0 32px; }
.reader .cover { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; display: block; }
.reader figcaption { font: 12px/18px var(--ui); color: var(--text-3); margin-top: 8px; }
.reader-body p { margin: 0 0 20px; }
.reader-body h2 { font: 500 26px/1.25 var(--reading); margin: 36px 0 12px; }
.reader-body h3 { font: 500 21px/1.3 var(--reading); margin: 28px 0 8px; }
.reader-body blockquote { margin: 0 0 20px; padding-left: 20px; border-left: 2px solid var(--accent); font-style: italic; color: var(--text-2); }
.reader-body ul, .reader-body ol { padding-left: 24px; margin: 0 0 20px; }
.reader-body a { color: inherit; text-decoration-color: var(--accent); }

/* Releases. */
.list-divider { cursor: default !important; padding: 16px 10px 6px !important; font: 500 11px/16px var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-3); background: none !important; }
.nav-count { margin-left: auto; font: 11px/16px var(--mono); color: var(--accent); }
.title-input { height: auto; padding: 0; margin: 0 0 8px; border: 0; background: none; font: 600 32px/1.15 var(--display); letter-spacing: -0.02em; color: var(--text); }
.title-input:hover:not(:disabled) { border: 0; } .title-input:focus { outline: none; box-shadow: inset 0 -2px 0 var(--accent); }
.schedule { display: flex; align-items: center; gap: 12px; padding: 12px 16px; margin-bottom: 24px; border: 1px solid var(--line); border-radius: var(--panel); background: var(--card); color: var(--text-2); }
.schedule b { color: var(--text); font-weight: 600; }
.release-items { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--panel); background: var(--card); }
.release-items li { display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
.release-items li:last-child { border-bottom: 0; }
.release-items .link.label { font-size: 14px; color: var(--text); font-weight: 500; text-align: left; }
.menu-anchor { position: relative; display: inline-flex; }
.menu { position: absolute; top: 36px; right: 0; z-index: 10; min-width: 220px; padding: 4px; display: flex; flex-direction: column; background: var(--card); border: 1px solid var(--line-strong); border-radius: var(--panel); box-shadow: 0 12px 32px rgba(0,0,0,0.16); animation: rise 150ms var(--ease); }
.menu button { justify-content: flex-start; display: flex; align-items: center; gap: 8px; border: 0; background: none; font-weight: 400; text-align: left; }
.menu button:hover:not(:disabled) { background: var(--raised); }
.notice.ok { color: var(--ok); background: color-mix(in srgb, var(--ok) 8%, transparent); }
.dialog > footer input[type="datetime-local"] { height: 32px; min-width: 0; }

.share-link span { display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0; }
.share-link input { height: 30px; font: 12px/16px var(--mono); }
.notice.confirm { align-items: center; }
button.danger { background: var(--danger); border-color: var(--danger); color: #fff; }
button.danger:hover:not(:disabled) { background: var(--danger); filter: brightness(1.08); }
.share { min-height: 100vh; background: var(--card); }
.share-bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 16px; height: 56px; padding: 0 24px; border-bottom: 1px solid var(--line); background: var(--surface); }
.share-bar .brand { margin: 0; }
.share-note { font: 500 12px/16px var(--mono); color: var(--text-3); }
.share-body { padding-bottom: 64px; }

.people { display: grid; grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr); gap: 16px; max-width: 1120px; align-items: start; }
.people .rows select { width: auto; height: 32px; }
.row-sub.mono { font: 12px/16px var(--mono); }
.add-member { display: flex; flex-direction: column; gap: 12px; }
.add-member label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.people-lists { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.add-member input[aria-invalid="true"] { border-color: var(--danger); }
.field-error { margin: 0; font-size: 13px; color: var(--danger); }
.empty-note { margin: 0; font-size: 13px; color: var(--text-3); }
.invite-mark { display: grid; place-items: center; width: 28px; height: 28px; flex: none; border-radius: 50%; border: 1px solid var(--line); color: var(--text-3); }
.invite-made { margin: 0 12px 12px; flex-direction: column; align-items: stretch; gap: 10px; }
.invite-made-head { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }
.invite-made-head p { margin: 0; }
.invite-made-head button { flex: none; margin: -4px -8px 0 0; }
.invite-link { display: flex; gap: 6px; }
.invite-link input { flex: 1; min-width: 0; height: 32px; font: 12px/16px var(--mono); }
.invite-link button { flex: none; height: 32px; }

/* The studio's own controls: listbox, popovers, calendar, number stepper, tooltips, scrollbars. */
.label-like { display: flex; flex-direction: column; gap: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.listbox { position: relative; width: 100%; }
.listbox.compact { width: auto; min-width: 140px; }
.listbox-trigger { width: 100%; height: 36px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 10px 0 12px; font-weight: 400; font-size: 14px; text-align: left; background: var(--card); }
.listbox.compact .listbox-trigger { height: 32px; font-size: 13px; }
.listbox-trigger:hover:not(:disabled) { background: var(--card); border-color: var(--text-3); }
.listbox-trigger[aria-expanded="true"] { border-color: var(--accent); }
.listbox-trigger:disabled { background: transparent; border-color: var(--line); color: var(--text-2); cursor: default; }
.listbox-trigger svg { color: var(--text-3); flex-shrink: 0; }
.listbox-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.listbox-value.empty { color: var(--text-3); }
.listbox-trigger .clear { display: grid; place-items: center; width: 20px; height: 20px; border-radius: var(--control); color: var(--text-3); }
.listbox-trigger .clear:hover { background: var(--raised); color: var(--text); }
.popover { position: absolute; top: calc(100% + 4px); left: 0; min-width: 100%; z-index: 30; background: var(--card); border: 1px solid var(--line-strong); border-radius: var(--panel); box-shadow: 0 16px 40px rgba(0,0,0,0.18); animation: rise 150ms var(--ease); overflow: hidden; }
.popover.above { top: auto; bottom: calc(100% + 4px); }
.popover.dialogish { width: max-content; min-width: 0; padding: 12px; overflow: visible; }
/* A field holding an open popover sits above the fields after it. */
.field:has(.popover), .schedule:has(.popover), .list-tools:has(.popover) { position: relative; z-index: 20; }
.popover ul { list-style: none; margin: 0; padding: 4px; max-height: 280px; overflow: auto; outline: none; }
.popover li { display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 6px 10px; border-radius: var(--control); cursor: pointer; font-size: 14px; }
.popover li.active { background: var(--raised); }
.popover li[aria-selected="true"] { color: var(--text); font-weight: 500; }
.popover li.none .listbox-label { color: var(--text-3); }
.listbox-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.listbox-hint { font: 11px/16px var(--mono); color: var(--text-3); white-space: nowrap; }
.listbox-check { color: var(--accent); flex-shrink: 0; }
.listbox-none { color: var(--text-3); cursor: default !important; }
.popover-search { display: flex; align-items: center; gap: 8px; padding: 0 10px; border-bottom: 1px solid var(--line); color: var(--text-3); }
.popover-search input { border: 0; height: 36px; padding: 0; background: none; } .popover-search input:focus { outline: none; }
.calendar { width: 264px; }
.calendar-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.calendar-month { font: 600 14px/20px var(--display); }
.calendar-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.weekday { text-align: center; font: 500 11px/24px var(--mono); color: var(--text-3); }
.day { height: 34px; padding: 0; border: 0; background: none; font: 400 13px/1 var(--ui); font-variant-numeric: tabular-nums; border-radius: var(--control); }
.day:hover:not(:disabled) { background: var(--raised); }
.day.out { color: var(--text-3); }
.day.today { box-shadow: inset 0 0 0 1px var(--line-strong); }
.day.on, .day.on:hover:not(:disabled) { background: var(--accent); color: var(--on-accent); font-weight: 600; }
.day:disabled { color: var(--line-strong); background: none; }
.datetime .time-row { display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 13px; color: var(--text-2); }
.time-input { width: 72px; height: 32px; text-align: center; font: 500 14px/20px var(--mono); }
.time-zone { margin-top: 8px; font: 11px/16px var(--mono); color: var(--text-3); }
.number-field { display: inline-flex; align-items: center; border: 1px solid var(--line-strong); border-radius: var(--control); background: var(--card); }
.number-field:focus-within { border-color: var(--text-3); }
.number-field input { width: 120px; border: 0; height: 34px; text-align: center; font-variant-numeric: tabular-nums; background: none; }
.number-field input:focus { outline: none; }
.number-field button { height: 34px; width: 34px; border-radius: 0; }
.search .clear { width: 24px; height: 24px; }
.dialog > footer .listbox { width: auto; }
.dialog > footer .picker-field .listbox-trigger { height: 32px; min-width: 200px; }
.schedule .picker-field { width: auto; }
.schedule .picker-field .listbox-trigger { min-width: 240px; }
.dialog { overflow: visible; }
.sheet-body { border-radius: 0; }

/* Tooltips: the studio's, not the browser's. */
[data-tip] { position: relative; }
[data-tip]:hover::after, [data-tip]:focus-visible::after {
  content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%); z-index: 40;
  padding: 4px 8px; border-radius: var(--control); background: var(--text); color: var(--ground);
  font: 500 12px/16px var(--ui); letter-spacing: 0; text-transform: none; white-space: nowrap; pointer-events: none;
  animation: fade 120ms var(--ease) 350ms both;
}
.types [data-tip]:hover::after, .list [data-tip]:hover::after { bottom: auto; top: calc(100% + 6px); }
.avatar[data-tip]:hover::after { bottom: calc(100% + 4px); }

/* Tape-style scrollbars, as in tapedb's studio: a hairline that thickens on hover. */
* { scrollbar-width: thin; scrollbar-color: var(--line-strong) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--line-strong); border-radius: 5px; border: 3px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background-color: var(--text-3); border-width: 2px; }
::selection { background: var(--accent-soft); color: var(--text); }
textarea { resize: none; }
input[type="number"]::-webkit-inner-spin-button { appearance: none; }

/* Shell on a wide screen: the narrow-screen bar and drawer controls stay hidden. */
.bar, button.nav-close, .nav-scrim { display: none; }

/*
 * Narrow screens (phones, a tablet held upright, a split window): one column
 * at a time. A bar on top carries the menu, or a back button when a document
 * or release is open; the nav slides in as a drawer; a list and the document
 * picked from it take turns. The studio used to keep its 240 + 340 px columns
 * here and leave the document almost no room.
 */
@media (max-width: 900px) {
  .studio, .studio.two, .studio.three, .studio.focus { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100dvh; }
  .bar { display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 8px; border-bottom: 1px solid var(--line); background: var(--surface); position: sticky; top: 0; z-index: 5; }
  .bar-title { flex: 1; min-width: 0; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .types { position: fixed; inset: 0 auto 0 0; width: min(300px, 86vw); z-index: 30; overflow: auto; transform: translateX(-100%); transition: transform 200ms var(--ease); padding-top: 12px; }
  .studio.nav-open .types { transform: none; box-shadow: 0 0 48px rgba(0,0,0,0.24); }
  button.nav-close { display: inline-grid; align-self: flex-end; margin-bottom: 4px; }
  .nav-scrim { display: block; position: fixed; inset: 0; z-index: 25; background: rgba(10, 10, 12, 0.32); animation: fade 150ms var(--ease); }
  .studio.three.detail > .list { display: none; }
  .studio.three:not(.detail) > .editor { display: none; }
  .list { border-right: 0; }
  .list header { height: 48px; }
  .split { grid-template-columns: minmax(0, 1fr); height: auto; }
  .document { max-width: none; padding: 20px 16px 80px; }
  .doc-header { flex-direction: column; align-items: stretch; gap: 12px; margin-bottom: 24px; }
  .doc-header .actions { flex-wrap: wrap; justify-content: flex-end; }
  .doc-title, .split .doc-title { font-size: 28px; }
  .home, .media { padding: 20px 16px 80px; }
  .page-header { flex-wrap: wrap; align-items: flex-start; gap: 12px; margin-bottom: 20px; }
  .page-title { font-size: 26px; }
  .home-grid, .people { grid-template-columns: minmax(0, 1fr); }
  .tally { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
  .reader { padding: 24px 16px 80px; font-size: 17px; line-height: 28px; }
  .preview > header, .share-bar { padding: 0 12px; }
  .scrim { padding: 12px; }
  .scrim.top { padding-top: 8vh; }
  input[type="date"], input[type="datetime-local"] { min-width: 0; width: 100%; }
  .dialog > footer { flex-wrap: wrap; }
  .dialog > footer .picker-field .listbox-trigger, .schedule .picker-field .listbox-trigger { min-width: 0; }
  .menu { max-width: calc(100vw - 24px); }
}
`;
