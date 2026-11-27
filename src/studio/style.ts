export const STUDIO_CSS = `
:root { color-scheme: light dark; --bg: #fbfaf8; --panel: #ffffff; --line: #e6e3de; --text: #1d1b18; --muted: #77716a; --accent: #3b5bdb; --ok: #2b8a3e; --warn: #b35c00; --bad: #c92a2a; }
@media (prefers-color-scheme: dark) { :root { --bg: #161514; --panel: #1e1d1b; --line: #2f2d2a; --text: #ecebe8; --muted: #9a958e; --accent: #7c95f0; --ok: #69c27a; --warn: #f0a24a; --bad: #f07070; } }
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); }
button { font: inherit; border: 1px solid var(--line); background: var(--panel); color: var(--text); border-radius: 6px; padding: 5px 11px; cursor: pointer; }
button:hover:not(:disabled) { border-color: var(--muted); }
button:disabled { opacity: .45; cursor: not-allowed; }
button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
input, select { font: inherit; width: 100%; padding: 7px 9px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); }
input:disabled, select:disabled { opacity: .75; }
.studio { display: grid; grid-template-columns: 180px 300px 1fr; height: 100vh; }
.types { border-right: 1px solid var(--line); padding: 14px 10px; display: flex; flex-direction: column; gap: 2px; }
.brand { font-weight: 650; padding: 4px 8px 12px; }
.type { text-align: left; border: 0; background: none; padding: 6px 8px; text-transform: capitalize; }
.type.active { background: var(--panel); box-shadow: inset 0 0 0 1px var(--line); font-weight: 600; }
.who { margin-top: auto; margin-bottom: 40px; color: var(--muted); font-size: 12px; padding: 8px; }
.list { border-right: 1px solid var(--line); overflow: auto; }
.list header { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--bg); }
.list h2 { margin: 0; font-size: 15px; text-transform: capitalize; }
.list ul { list-style: none; margin: 0; padding: 6px; }
.list li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
.list li:hover { background: var(--panel); }
.list li.selected { background: var(--panel); box-shadow: inset 0 0 0 1px var(--line); }
.label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badges { display: flex; gap: 4px; flex-shrink: 0; }
.badge { font-size: 11px; padding: 1px 6px; border-radius: 10px; border: 1px solid currentColor; }
.badge.published { color: var(--ok); } .badge.draft { color: var(--warn); }
.editor { overflow: auto; }
.empty, .pad { padding: 40px; color: var(--muted); }
.muted { color: var(--muted); }
.list > .muted { padding: 14px; }
.document { max-width: 760px; margin: 0 auto; padding: 24px 28px 80px; }
.doc-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 16px; }
.doc-header h1 { margin: 0 0 2px; font-size: 22px; }
.actions { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.error { background: color-mix(in srgb, var(--bad) 12%, transparent); color: var(--bad); padding: 8px 12px; border-radius: 6px; margin: 8px 0; }
.problems { color: var(--warn); margin: 8px 0 14px; font-size: 13px; }
.fields { display: flex; flex-direction: column; gap: 18px; }
.field-label { display: flex; gap: 8px; align-items: baseline; font-weight: 600; margin-bottom: 5px; text-transform: capitalize; }
.req { font-weight: 400; font-size: 11px; color: var(--muted); text-transform: none; }
.field-problem { color: var(--warn); font-size: 12px; margin-top: 4px; }
.row { display: flex; gap: 6px; } .row button { white-space: nowrap; }
.richtext { border: 1px solid var(--line); border-radius: 6px; background: var(--panel); }
.richtext.locked { opacity: .8; }
.richtext .ProseMirror { min-height: 140px; padding: 10px 12px; outline: none; }
.richtext .ProseMirror p { margin: 0 0 .6em; }
.toolbar { display: flex; gap: 4px; padding: 6px; border-bottom: 1px solid var(--line); }
.toolbar button { padding: 2px 8px; }
.lock-note { font-size: 12px; color: var(--warn); padding: 6px 10px; border-bottom: 1px solid var(--line); }
.revisions { list-style: none; padding: 0; margin: 0 0 18px; border: 1px solid var(--line); border-radius: 6px; }
.revisions li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--line); }
.revisions li:last-child { border-bottom: 0; }
div.revisions { padding: 10px 12px; }
.signin { max-width: 320px; margin: 15vh auto; display: flex; flex-direction: column; gap: 12px; }
.signin h1 { font-size: 18px; margin: 0; }
.signin label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
.signout { position: fixed; bottom: 12px; left: 12px; font-size: 12px; }
`;
