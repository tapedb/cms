/**
 * A rich-text field several people edit at once. Each editor holds a Yjs
 * document; changes travel between them on a TapeDB broadcast topic and merge
 * as they type. The person typing saves the field's JSON with the merged state
 * beside it (`<field>Collab`: the state and a hash of the JSON it produced),
 * so someone who opens the document later picks up the same history.
 *
 * When the JSON changes outside co-editing (a restore, a discard, an import),
 * the hash no longer matches: every editor starts over from that JSON, seeded
 * with a client id derived from it, so they all build the same document.
 */
import Collaboration from "@tiptap/extension-collaboration";
import { getSchema } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { prosemirrorJSONToYXmlFragment } from "@tiptap/y-tiptap";
import { Bold, Heading2, Italic, List, ListOrdered, Quote, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { errorText, useStudio } from "./shared.tsx";
import type { FieldProps } from "./fields.tsx";

const SAVE_DELAY_MS = 800;
const FRAGMENT = "default";
const schema = getSchema([StarterKit]);

const toB64 = (u: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** FNV-1a over the JSON text: which JSON a saved state belongs to. */
export function hashJson(value: unknown) {
  const text = JSON.stringify(value ?? null);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

interface Collab {
  state: string;
  of: number;
}

/** A Yjs document built from the field's row: its saved state, or a deterministic seed from its JSON. */
function docFromRow(json: unknown, collab: Collab | null | undefined) {
  const doc = new Y.Doc();
  const hash = hashJson(json);
  if (collab && collab.of === hash && collab.state) {
    Y.applyUpdate(doc, fromB64(collab.state), "load");
  } else if (json) {
    // Everyone seeding from the same JSON gets identical structs, which merge as one.
    const seed = new Y.Doc();
    seed.clientID = (hash % 0x7ffffffe) + 1;
    prosemirrorJSONToYXmlFragment(schema, json, seed.getXmlFragment(FRAGMENT));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(seed), "load");
    seed.destroy();
  }
  return { doc, hash };
}

type Message = { u: string } | { sv: string };

export function CollaborativeRichText(props: FieldProps) {
  const { db, cms, peers, setPresence, nameOf } = useStudio();
  const { type, id, name, row, editable, onError } = props;
  const json = row[name];
  const collab = row[`${name}Collab`] as Collab | null | undefined;
  const rowHash = hashJson(json);
  // Start over when the JSON changed outside co-editing: its hash matches neither the saved state nor ours.
  const ours = useRef<number | null>(null);
  const [epoch, setEpoch] = useState(0);
  const external = collab?.of !== rowHash && ours.current !== rowHash && ours.current !== null;
  useEffect(() => {
    if (external) setEpoch((e) => e + 1);
  }, [external, rowHash]);

  const { doc } = useMemo(() => {
    const built = docFromRow(json, collab);
    ours.current = built.hash;
    return built;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch]);

  // A saved state that arrives later (someone else's save) merges in.
  useEffect(() => {
    if (collab && collab.of === rowHash && collab.state) Y.applyUpdate(doc, fromB64(collab.state), "load");
  }, [collab?.state]);

  // Live: send our changes, apply theirs, and catch up with whoever is here.
  const dirty = useRef(false);
  const save = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editorRef = useRef<any>(null);
  useEffect(() => {
    const topic = db.$broadcast(`cms:${type}:${id}:${name}`);
    const stop = topic.subscribe((m: Message) => {
      if ("u" in m) Y.applyUpdate(doc, fromB64(m.u), "remote");
      else if ("sv" in m) topic.send({ u: toB64(Y.encodeStateAsUpdate(doc, fromB64(m.sv))) });
    });
    topic.send({ sv: toB64(Y.encodeStateVector(doc)) });
    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === "remote" || origin === "load") return;
      topic.send({ u: toB64(update) });
      dirty.current = true;
      clearTimeout(save.current);
      save.current = setTimeout(persist, SAVE_DELAY_MS);
    };
    const persist = () => {
      const editor = editorRef.current;
      if (!editor || !dirty.current) return;
      dirty.current = false;
      const value = editor.getJSON();
      const of = hashJson(value);
      ours.current = of;
      cms.edit(type, id, { [name]: value, [`${name}Collab`]: { state: toB64(Y.encodeStateAsUpdate(doc)), of } }).catch((e: unknown) => onError(errorText(e)));
    };
    doc.on("update", onUpdate);
    return () => {
      persist();
      clearTimeout(save.current);
      doc.off("update", onUpdate);
      stop();
    };
  }, [doc]);

  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ undoRedo: false }), Collaboration.configure({ document: doc, field: FRAGMENT })],
      editable,
      onFocus: () => setPresence({ field: name }),
      onBlur: () => setPresence({ field: undefined }),
    },
    [doc],
  );
  editorRef.current = editor;
  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);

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
  const here = peers.filter((p) => !p.isSelf && p.doc === id && p.field === name).map((p) => nameOf(p.sub) || p.name);
  const ico = { size: 16, strokeWidth: 1.5 };
  const tool = (key: keyof NonNullable<typeof state>, label: string, icon: React.ReactNode, run: () => void) => (
    <button className={state?.[key] ? "on" : ""} aria-label={label} aria-pressed={Boolean(state?.[key])} data-tip={label} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {icon}
    </button>
  );
  return (
    <div className={editable ? "richtext collaborative" : "richtext readonly"}>
      {editor && editable && (
        <div className="toolbar">
          {tool("bold", "Bold", <Bold {...ico} />, () => editor.chain().focus().toggleBold().run())}
          {tool("italic", "Italic", <Italic {...ico} />, () => editor.chain().focus().toggleItalic().run())}
          <span className="sep" />
          {tool("heading", "Heading", <Heading2 {...ico} />, () => editor.chain().focus().toggleHeading({ level: 2 }).run())}
          {tool("list", "Bulleted list", <List {...ico} />, () => editor.chain().focus().toggleBulletList().run())}
          {tool("ordered", "Numbered list", <ListOrdered {...ico} />, () => editor.chain().focus().toggleOrderedList().run())}
          {tool("quote", "Quote", <Quote {...ico} />, () => editor.chain().focus().toggleBlockquote().run())}
          <span className="words">
            {here.length > 0 && (
              <span className="co-editing" data-tip={`${here.join(", ")} editing with you`}>
                <Users size={12} strokeWidth={1.5} /> {here.length === 1 ? `${here[0]} is here` : `${here.length} here`} ·{" "}
              </span>
            )}
            {state?.words ?? 0} words
          </span>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
