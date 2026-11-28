/**
 * Studio extensions: an app's own field inputs, previews and front-page
 * panels, written in `tapedb.cms.tsx` and built by the tapedb CLI (dev, deploy, `tapedb build`).
 *
 * The extension is a separate script. It shares the studio's React and the
 * studio SDK through `globalThis.__tapedbCms.modules`: the build maps
 * `react`, `react/jsx-runtime`, `react-dom` and `@tapedb/cms/studio` there, so
 * an extension's components are ordinary components inside the studio's tree.
 */
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import type { ComponentType } from "react";
import type { FieldDef } from "../content.ts";
import * as content from "../content.ts";
import type { Row } from "./shared.tsx";
import * as sdk from "./sdk.tsx";

/** What a custom input receives. */
export interface FieldInputProps<T = any> {
  /** The field's current value in the draft (or the published document when there is no draft). */
  value: T | null;
  /** Saves a new value. `now: true` saves at once; otherwise after a pause in typing. */
  onChange: (next: T | null, options?: { now?: boolean }) => void;
  /** False when the document is not open for editing or the person may not edit. */
  editable: boolean;
  field: FieldDef;
  /** The field's name and the content type's. */
  name: string;
  type: string;
  documentId: string;
  /** The whole row, for inputs that depend on other fields. */
  row: Row;
}

/** What a custom preview receives. */
export interface PreviewProps {
  type: string;
  /** The values shown: the draft or the published revision. */
  row: Row;
  which: "draft" | "published";
  /** The published document (rev, publishedAt), or null before the first publish. */
  published: Row | null;
}

export interface HomePanel {
  title: string;
  component: ComponentType;
}

export interface StudioExtension {
  /**
   * Field inputs, by key. A field uses, in order: the input named by its
   * `input` option, then `"<type>.<field>"`, then its kind (`"string"`,
   * `"image"`, …), then the studio's own.
   */
  inputs?: Record<string, ComponentType<FieldInputProps>>;
  /** Reader previews by content type, replacing the studio's generic one. */
  previews?: Record<string, ComponentType<PreviewProps>>;
  /** Extra panels on the front page. */
  panels?: HomePanel[];
}

declare global {
  // eslint-disable-next-line no-var
  var __tapedbCms: { modules: Record<string, unknown>; extension?: StudioExtension } | undefined;
}

/** Loads `<base>/extension.js` with the studio's modules shared. */
export async function loadExtension(src: string): Promise<StudioExtension> {
  globalThis.__tapedbCms = {
    modules: {
      react: React,
      "react/jsx-runtime": jsxRuntime,
      "react-dom": ReactDOM,
      "@tapedb/cms/studio": sdk,
      "@tapedb/cms": content,
    },
  };
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`could not load ${src}`));
    document.head.append(script);
  });
  return globalThis.__tapedbCms.extension ?? {};
}

export function inputFor(extension: StudioExtension, type: string, name: string, def: FieldDef) {
  const inputs = extension.inputs ?? {};
  return (def.input && inputs[def.input]) || inputs[`${type}.${name}`] || inputs[def.kind] || null;
}
