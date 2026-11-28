/** Field editors generated from the field definitions. */
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Crosshair, Heading2, ImagePlus, Italic, List, ListOrdered, Lock, Quote, Trash2 } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { column, type FieldDef, type ImageValue, LOCK_MS, validate } from "../content.ts";
import { CollaborativeRichText } from "./collab.tsx";
import { type FieldInputProps, inputFor } from "./extend.tsx";
import { MediaPicker } from "./media.tsx";
import { Avatars, capital, errorText, FileImage, humanize, labelField, labelOf, type Row, useLiveQuery, useNow, useStudio, MEMBER } from "./shared.tsx";

const SAVE_DELAY_MS = 600;
const LOCK_RENEW_MS = LOCK_MS / 2;

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export interface FieldProps {
  type: string;
  id: string;
  name: string;
  def: FieldDef;
  row: Row;
  editable: boolean;
  changed: boolean;
  onError: (e: string) => void;
}

export function FieldEditor(props: FieldProps) {
  const { def, name, changed, id, type } = props;
  const { peers, extension } = useStudio();
  const here = peers.filter((p) => !p.isSelf && p.doc === id && p.field === name).map((p) => p.name);
  const Custom = inputFor(extension, type, name, def);
  let input;
  if (Custom) input = <CustomField {...props} input={Custom} />;
  else if (def.kind === "richText") input = def.collaborative ? <CollaborativeRichText {...props} /> : <RichTextField {...props} />;
  else if (def.kind === "reference") input = <ReferenceField {...props} />;
  else if (def.kind === "image") input = <ImageField {...props} />;
  else if (def.kind === "boolean") input = <BooleanField {...props} />;
  else if (def.kind === "select") input = <SelectField {...props} />;
  else if (def.kind === "date") input = <DateField {...props} />;
  else if (def.kind === "json") input = <JsonField {...props} />;
  else input = <ScalarField {...props} />;
  const shown = validate({ [name]: def }, props.row, false).filter((p) => !p.endsWith(": required"));
  return (
    <div className={changed ? "field changed" : "field"} data-field={name}>
      <label className="field-label">
        <span className="name">{def.label ?? capital(name)}</span>
        {def.required && <span className="req">Required</span>}
        <span className="field-side">
          <Avatars names={here} size={20} />
          {changed && (
            <span className="mark" title="Differs from the published revision">
              changed
            </span>
          )}
        </span>
      </label>
      {def.description && <div className="field-description">{def.description}</div>}
      {input}
      {props.editable && shown.length > 0 && <div className="field-problem">{shown.map(humanize).join(", ")}</div>}
    </div>
  );
}

/** Tells the room which field this person is in while it has focus. */
function useFieldPresence(name: string) {
  const { setPresence } = useStudio();
  return {
    onFocus: () => setPresence({ field: name }),
    onBlur: () => setPresence({ field: undefined }),
  };
}

/** A value saved after SAVE_DELAY_MS of no typing; remote changes show when the field is not being edited. */
function useAutosave(props: FieldProps, col: string) {
  const { cms } = useStudio();
  const { type, id, row, onError } = props;
  const remote = row[col];
  const [value, setValue] = useState(remote);
  const dirty = useRef(false);
  // The last value this field sent, until the live row shows it: an older
  // value arriving meanwhile is an echo of an earlier save, not news.
  const sent = useRef<{ json: string; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const remoteJson = JSON.stringify(remote ?? null);
  const latest = useRef(remote);
  latest.current = remote;
  useEffect(() => {
    if (dirty.current) return;
    if (sent.current && remoteJson !== sent.current.json) {
      // Settle on whatever the row says once the save has had time to land.
      const wait = Math.max(0, sent.current.at + 3000 - Date.now());
      const t = setTimeout(() => {
        if (!dirty.current) {
          sent.current = null;
          setValue(latest.current);
        }
      }, wait);
      return () => clearTimeout(t);
    }
    sent.current = null;
    setValue(remote);
  }, [remoteJson]);
  const change = (next: unknown, now = false) => {
    dirty.current = true;
    setValue(next);
    clearTimeout(timer.current);
    const save = () => {
      sent.current = { json: JSON.stringify(next ?? null), at: Date.now() };
      return cms
        .edit(type, id, { [col]: next })
        .catch((e: unknown) => {
          sent.current = null;
          onError(errorText(e));
        })
        .finally(() => {
          dirty.current = false;
        });
    };
    if (now) save();
    else timer.current = setTimeout(save, SAVE_DELAY_MS);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return [value, change] as const;
}

/** An extension's input, saved through the same autosave as the studio's own. */
function CustomField(props: FieldProps & { input: React.ComponentType<FieldInputProps> }) {
  const { def, name, editable, row, type, id, input: Input } = props;
  const [value, change] = useAutosave(props, column(name, def));
  const presence = useFieldPresence(name);
  return (
    <div className="custom-input" onFocus={presence.onFocus} onBlur={presence.onBlur}>
      <Input value={value ?? null} onChange={(next, o) => change(next, o?.now)} editable={editable} field={def} name={name} type={type} documentId={id} row={row} />
    </div>
  );
}

function BooleanField(props: FieldProps) {
  const { name, editable } = props;
  const [value, change] = useAutosave(props, name);
  return (
    <label className={editable ? "switch" : "switch disabled"}>
      <input type="checkbox" role="switch" disabled={!editable} checked={value === true} onChange={(e) => change(e.target.checked, true)} />
      <span className="track" aria-hidden="true">
        <span className="thumb" />
      </span>
      <span>{value === true ? "Yes" : "No"}</span>
    </label>
  );
}

function SelectField(props: FieldProps) {
  const { def, name, editable } = props;
  const [value, change] = useAutosave(props, name);
  const options = def.kind === "select" ? def.options : [];
  return (
    <select disabled={!editable} value={value ?? ""} onChange={(e) => change(e.target.value || null, true)}>
      <option value="">None</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** Dates are stored as ISO strings: "2026-11-28", or in UTC with `time`. Shown in local time. */
function DateField(props: FieldProps) {
  const { def, name, editable } = props;
  const [value, change] = useAutosave(props, name);
  const time = def.kind === "date" && def.time;
  if (!time) return <input type="date" disabled={!editable} value={value ?? ""} onChange={(e) => change(e.target.value || null, true)} />;
  const local = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  return <input type="datetime-local" disabled={!editable} value={local(value)} onChange={(e) => change(e.target.value ? new Date(e.target.value).toISOString() : null, true)} />;
}

/** Any JSON value, edited as text; saved only when it parses. */
function JsonField(props: FieldProps) {
  const { name, editable } = props;
  const [value, change] = useAutosave(props, name);
  const [text, setText] = useState(() => (value == null ? "" : JSON.stringify(value, null, 2)));
  const [bad, setBad] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value == null ? "" : JSON.stringify(value, null, 2));
  }, [JSON.stringify(value ?? null)]);
  const presence = useFieldPresence(name);
  return (
    <>
      <textarea
        className="json"
        spellCheck={false}
        disabled={!editable}
        value={text}
        rows={Math.min(16, Math.max(4, text.split("\n").length + 1))}
        onFocus={() => {
          focused.current = true;
          presence.onFocus();
        }}
        onBlur={() => {
          focused.current = false;
          presence.onBlur();
        }}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) {
            setBad(false);
            change(null);
            return;
          }
          try {
            const parsed = JSON.parse(e.target.value);
            setBad(false);
            change(parsed);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <div className="field-problem">Not valid JSON yet; the last valid value is saved</div>}
    </>
  );
}

function ScalarField(props: FieldProps) {
  const { types } = useStudio();
  const { def, name, editable, row, type } = props;
  const [value, change] = useAutosave(props, name);
  const presence = useFieldPresence(name);
  if (def.kind === "number") {
    return <input type="number" disabled={!editable} value={value ?? ""} {...presence} onChange={(e) => change(e.target.value === "" ? null : Number(e.target.value))} />;
  }
  const source = labelField(types[type]);
  const max = def.kind === "string" ? def.max : undefined;
  const length = typeof value === "string" ? value.length : 0;
  if (def.kind === "string" && def.multiline) {
    return (
      <div className="grow">
        <textarea disabled={!editable} value={value ?? ""} rows={3} {...presence} onChange={(e) => change(e.target.value)} />
        {max && editable && length > max * 0.8 && (
          <span className={length > max ? "count over" : "count"}>
            {length}/{max}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="row">
      <div className="grow">
        <input type="text" disabled={!editable} value={value ?? ""} {...presence} onChange={(e) => change(e.target.value)} />
        {max && editable && length > max * 0.8 && (
          <span className={length > max ? "count over" : "count"}>
            {length}/{max}
          </span>
        )}
      </div>
      {def.kind === "slug" && editable && source && <button onClick={() => change(slugify(String(row[source] ?? "")))}>From {source}</button>}
    </div>
  );
}

function ReferenceField(props: FieldProps) {
  const { db, types, role } = useStudio();
  const { def, name, editable } = props;
  const to = def.kind === "reference" ? def.to : "";
  const [value, change] = useAutosave(props, column(name, def));
  const targets = useLiveQuery<Row[]>(() => db[to].findMany({ orderBy: { updatedAt: "desc" } }), `ref:${to}`, []);
  const targetDrafts = useLiveQuery<Row[]>(role >= MEMBER ? () => db[`${to}Draft`].findMany({}) : null, `refdrafts:${to}:${role}`, []);
  const draftById = new Map((targetDrafts ?? []).map((d) => [d.documentId, d]));
  return (
    <select disabled={!editable} value={value ?? ""} onChange={(e) => change(e.target.value || null, true)}>
      <option value="">None</option>
      {(targets ?? []).map((t) => (
        <option key={t.id} value={t.id}>
          {labelOf(types[to], draftById.get(t.id) ?? t) || "Untitled"}
          {t.publishedAt == null ? ", not published" : ""}
        </option>
      ))}
    </select>
  );
}

function ImageField(props: FieldProps) {
  const { name, editable } = props;
  const [value, change] = useAutosave(props, name);
  const [picking, setPicking] = useState(false);
  const img = value as ImageValue | null;
  const [alt, setAlt] = useState(img?.alt ?? "");
  useEffect(() => {
    setAlt(img?.alt ?? "");
  }, [img?.path, img?.alt]);
  const box = useRef<HTMLDivElement>(null);
  const setFocus = (e: React.MouseEvent) => {
    if (!editable || !img || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const clamp = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
    change({ ...img, x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }, true);
  };
  const x = img?.x ?? 0.5;
  const y = img?.y ?? 0.5;
  return (
    <div className="image-field">
      {img ? (
        <>
          <div className={editable ? "image-frame editable" : "image-frame"} ref={box} onClick={setFocus} title={editable ? "Click to set the focal point" : undefined}>
            <FileImage path={img.path} alt={img.alt} className="image-full" />
            <span className="focal" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />
          </div>
          <div className="crops" aria-label="Crops at the focal point">
            {[
              ["Wide", "16 / 9"],
              ["Square", "1 / 1"],
              ["Tall", "4 / 5"],
            ].map(([label, ratio]) => (
              <figure key={label}>
                <FileImage path={img.path} className="crop" style={{ aspectRatio: ratio, objectPosition: `${x * 100}% ${y * 100}%` }} />
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
          <div className="row">
            <input
              type="text"
              placeholder="Describe the image for people who cannot see it"
              disabled={!editable}
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              onBlur={() => alt !== (img.alt ?? "") && change({ ...img, alt }, true)}
            />
            {editable && (
              <>
                <button onClick={() => setPicking(true)}>Replace</button>
                <button className="quiet icon" aria-label="Remove image" title="Remove image" onClick={() => change(null, true)}>
                  <Trash2 size={16} strokeWidth={1.5} />
                </button>
              </>
            )}
          </div>
          {editable && (
            <div className="field-hint">
              <Crosshair size={12} strokeWidth={1.5} /> Click the image to set its focal point; crops keep it in view
            </div>
          )}
        </>
      ) : editable ? (
        <button className="image-empty" onClick={() => setPicking(true)}>
          <ImagePlus size={20} strokeWidth={1.5} />
          Choose an image
        </button>
      ) : (
        <div className="image-none">No image</div>
      )}
      {picking && (
        <MediaPicker
          onClose={() => setPicking(false)}
          onPick={(path) => {
            setPicking(false);
            change({ path, alt: img?.path === path ? img.alt : "", x: 0.5, y: 0.5 }, true);
          }}
        />
      )}
    </div>
  );
}

function RichTextField(props: FieldProps) {
  const { cms, sub, setPresence, peers, nameOf } = useStudio();
  const { type, id, name, def, row, editable, onError } = props;
  const lockable = def.kind === "richText" && def.lock !== false;
  const lockedBy: string | null = row[`${name}LockedBy`] ?? null;
  const lockedUntil: number = row[`${name}LockedUntil`] ?? 0;
  const now = useNow(2000);
  const heldByOther = Boolean(lockable && lockedBy && lockedBy !== sub && lockedUntil > now);
  const focused = useRef(false);
  const renew = useRef<ReturnType<typeof setInterval>>(undefined);
  const save = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The editor is created once; its handlers read the latest values from here.
  const latest = useRef({ cms, type, id, name, lockable, onError, setPresence });
  latest.current = { cms, type, id, name, lockable, onError, setPresence };

  const editor = useEditor(
    {
      extensions: [StarterKit],
      content: row[name] ?? "",
      editable: editable && !heldByOther,
      onFocus: async ({ editor }) => {
        focused.current = true;
        const { cms, type, id, name, lockable, onError, setPresence } = latest.current;
        setPresence({ field: name });
        if (!lockable) return;
        try {
          await cms.lock(type, id, name);
          clearInterval(renew.current);
          renew.current = setInterval(() => latest.current.cms.lock(type, id, name).catch(() => {}), LOCK_RENEW_MS);
        } catch (e) {
          onError(errorText(e));
          editor.commands.blur();
        }
      },
      onBlur: async ({ editor }) => {
        focused.current = false;
        clearInterval(renew.current);
        clearTimeout(save.current);
        const { cms, type, id, name, lockable, onError, setPresence } = latest.current;
        setPresence({ field: undefined });
        try {
          await cms.edit(type, id, { [name]: editor.getJSON() });
          if (lockable) await cms.unlock(type, id, name);
        } catch (e) {
          onError(errorText(e));
        }
      },
      onUpdate: ({ editor }) => {
        if (!focused.current) return;
        clearTimeout(save.current);
        save.current = setTimeout(() => {
          const { cms, type, id, name, onError } = latest.current;
          cms.edit(type, id, { [name]: editor.getJSON() }).catch((e: unknown) => onError(errorText(e)));
        }, SAVE_DELAY_MS);
      },
    },
    [],
  );

  // Another editor's saved changes appear while this one is not editing the field.
  const remote = row[name];
  const remoteKey = JSON.stringify(remote ?? null);
  useEffect(() => {
    if (!editor || focused.current) return;
    const next = remote ?? { type: "doc", content: [] };
    if (JSON.stringify(next) !== JSON.stringify(editor.getJSON())) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, remoteKey]);
  useEffect(() => {
    if (editor && editor.isEditable !== (editable && !heldByOther)) editor.setEditable(editable && !heldByOther, false);
  }, [editor, editable, heldByOther]);
  useEffect(
    () => () => {
      clearInterval(renew.current);
      clearTimeout(save.current);
    },
    [],
  );

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      heading: editor?.isActive("heading", { level: 2 }) ?? false,
      list: editor?.isActive("bulletList") ?? false,
      ordered: editor?.isActive("orderedList") ?? false,
      quote: editor?.isActive("blockquote") ?? false,
      words: editor ? editor.getText().trim().split(/\s+/).filter(Boolean).length : 0,
    }),
  });
  const tool = (key: "bold" | "italic" | "heading" | "list" | "ordered" | "quote", label: string, keys: string, icon: React.ReactNode, run: () => void) => (
    <button className={state?.[key] ? "on" : ""} aria-label={label} aria-pressed={state?.[key] ?? false} title={keys ? `${label} (${keys})` : label} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {icon}
    </button>
  );
  const writable = editable && !heldByOther;
  const ico = { size: 16, strokeWidth: 1.5 };
  const lockHolder = peers.find((p) => p.sub === lockedBy);
  return (
    <div className={writable ? "richtext" : "richtext readonly"}>
      {heldByOther && (
        <div className="lock-note">
          <Lock {...ico} />
          {nameOf(lockedBy)} is editing this field{lockHolder ? "" : "; it frees up within 30 seconds of their last keystroke"}
        </div>
      )}
      {editor && writable && (
        <div className="toolbar">
          {tool("bold", "Bold", "⌘B", <Bold {...ico} />, () => editor.chain().focus().toggleBold().run())}
          {tool("italic", "Italic", "⌘I", <Italic {...ico} />, () => editor.chain().focus().toggleItalic().run())}
          <span className="sep" />
          {tool("heading", "Heading", "", <Heading2 {...ico} />, () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
          {tool("list", "Bulleted list", "", <List {...ico} />, () => editor.chain().focus().toggleBulletList().run())}
          {tool("ordered", "Numbered list", "", <ListOrdered {...ico} />, () => editor.chain().focus().toggleOrderedList().run())}
          {tool("quote", "Quote", "", <Quote {...ico} />, () => editor.chain().focus().toggleBlockquote().run())}
          <span className="words">{state?.words ?? 0} words</span>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
