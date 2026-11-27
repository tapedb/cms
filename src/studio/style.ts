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

/* Shell: sidebar 240, list 320, document fluid. */
.studio { display: grid; grid-template-columns: 240px 320px minmax(0, 1fr); height: 100vh; }

.types { background: var(--side); border-right: 1px solid var(--line); padding: 16px 12px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: baseline; gap: 8px; height: 32px; padding: 0 8px; margin-bottom: 24px; }
.brand b { font-weight: 600; font-size: 15px; }
.brand span { color: var(--text-3); font: 12px/16px var(--mono); }
.nav-label { color: var(--text-3); font-size: 12px; padding: 0 8px; margin-bottom: 8px; }
.type { display: flex; align-items: center; width: 100%; height: 32px; padding: 0 8px; margin-bottom: 2px; border: 1px solid transparent; background: none; color: var(--text-2); font-weight: 400; text-align: left; }
.type:hover:not(:disabled) { background: var(--raised); color: var(--text); }
.type.active { background: var(--card); border-color: var(--line); color: var(--text); font-weight: 500; }
.who { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0 0 8px; border-top: 1px solid var(--line); }
.who-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who-role { color: var(--text-3); font-size: 12px; }

.list { border-right: 1px solid var(--line); overflow: auto; background: var(--bg); }
.list header { display: flex; align-items: center; justify-content: space-between; height: 56px; padding: 0 16px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--bg); z-index: 1; }
.list h2 { margin: 0; font-size: 15px; font-weight: 500; }
.list ul { list-style: none; margin: 0; padding: 8px; }
.list li { display: flex; align-items: center; gap: 12px; height: 40px; padding: 0 8px; margin-bottom: 2px; border-radius: 8px; border: 1px solid transparent; cursor: pointer; transition: background-color 150ms var(--ease); }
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
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 24px; }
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
.field-label .mark { margin-left: auto; font: 12px/16px var(--mono); color: var(--mark); }
.field-problem { color: var(--text-3); font-size: 12px; margin-top: 8px; }
.row { display: flex; gap: 8px; } .row button { flex-shrink: 0; }

.richtext { border: 1px solid var(--line-strong); border-radius: 12px; background: var(--card); transition: border-color 150ms var(--ease); }
.richtext:focus-within { border-color: var(--text-3); }
.richtext.readonly { border-color: var(--line); background: transparent; }
.richtext .ProseMirror { min-height: 160px; padding: 16px 20px; outline: none; font: 400 17px/28px var(--read); }
.richtext .ProseMirror p { margin: 0 0 12px; }
.richtext .ProseMirror h2 { font: 500 22px/30px var(--read); margin: 20px 0 8px; }
.richtext .ProseMirror ul { padding-left: 24px; margin: 0 0 12px; }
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
.history .note { padding: 12px 16px; color: var(--text-3); }

.signin { max-width: 320px; margin: 20vh auto 0; display: flex; flex-direction: column; gap: 16px; }
.signin h1 { font: 500 24px/1.2 var(--read); margin: 0 0 8px; }
.signin p { margin: -8px 0 8px; color: var(--text-3); font-size: 13px; }
.signin label { display: flex; flex-direction: column; gap: 8px; font-size: 13px; font-weight: 500; color: var(--text-2); }
.signin button { height: 36px; }
`;
