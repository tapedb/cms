/**
 * `@tapedb/cms/studio`: what a studio extension (tapedb.cms.tsx) may use.
 *
 *   import { defineStudio, type FieldInputProps } from "@tapedb/cms/studio";
 *
 *   function Colour({ value, onChange, editable }: FieldInputProps<string>) {
 *     return <input type="color" disabled={!editable} value={value ?? "#000000"} onChange={(e) => onChange(e.target.value)} />;
 *   }
 *
 *   export default defineStudio({ inputs: { colour: Colour } });
 *
 * Inside the studio these are the studio's own instances, shared with the
 * extension at run time.
 */
import type { StudioExtension } from "./extend.tsx";
import { useStudio as useStudioInternal } from "./shared.tsx";

export type { FieldInputProps, HomePanel, PreviewProps, StudioExtension } from "./extend.tsx";
export type { Content, ContentTypes, FieldDef, ImageValue } from "../content.ts";
export { MediaPicker } from "./media.tsx";
export { ago, Avatar, excerptOf, FileImage, labelOf, RichText, textOf, useLiveQuery } from "./shared.tsx";

/** Declares the extension; the default export of tapedb.cms.tsx. */
export function defineStudio(extension: StudioExtension): StudioExtension {
  return extension;
}

/** The signed-in person, the workspace's client and the content operations. */
export function useStudio() {
  const s = useStudioInternal();
  return { db: s.db, cms: s.cms, types: s.types, sub: s.sub, name: s.name, role: s.role, nameOf: s.nameOf, go: s.go };
}
