/**
 * `@tapedb/cms/react`: render CMS content in a React site.
 *
 *   import { RichText, Image } from "@tapedb/cms/react";
 *   <RichText doc={post.body} />
 *   <Image site={site} image={post.cover} width={1200} height={630} />
 */
import type { ReactNode } from "react";
import type { ImageValue } from "./content.ts";
import type { Delivery } from "./delivery.ts";
import { headingLevel, type RichTextDoc, type RichTextMark, type RichTextNode, SAFE_HREF } from "./richtext.ts";

export type { RichTextDoc, RichTextNode } from "./richtext.ts";

export interface RichTextProps {
  doc: RichTextDoc | RichTextNode | null | undefined;
  /** Replace how a node type renders, e.g. { heading: (node, children) => <h2 id=…>{children}</h2> }. */
  components?: Partial<Record<string, (node: RichTextNode, children: ReactNode) => ReactNode>>;
}

function withMarks(text: string, list: RichTextMark[] | undefined, key: number): ReactNode {
  let out: ReactNode = text;
  for (const m of list ?? []) {
    if (m.type === "bold") out = <strong>{out}</strong>;
    else if (m.type === "italic") out = <em>{out}</em>;
    else if (m.type === "code") out = <code>{out}</code>;
    else if (m.type === "strike") out = <s>{out}</s>;
    else if (m.type === "underline") out = <u>{out}</u>;
    else if (m.type === "link" && typeof m.attrs?.href === "string" && SAFE_HREF.test(m.attrs.href))
      out = (
        <a href={m.attrs.href} rel={/^https?:/i.test(m.attrs.href) ? "noopener" : undefined}>
          {out}
        </a>
      );
  }
  return <span key={key}>{out}</span>;
}

function render(n: RichTextNode, key: number, components: RichTextProps["components"]): ReactNode {
  const kids = (n.content ?? []).map((c, i) => render(c, i, components));
  const custom = components?.[n.type];
  if (custom) return <span key={key} style={{ display: "contents" }}>{custom(n, kids)}</span>;
  switch (n.type) {
    case "text":
      return withMarks(n.text ?? "", n.marks, key);
    case "paragraph":
      return <p key={key}>{kids}</p>;
    case "heading": {
      const h = headingLevel(n.attrs);
      return h === 2 ? <h2 key={key}>{kids}</h2> : h === 3 ? <h3 key={key}>{kids}</h3> : <h4 key={key}>{kids}</h4>;
    }
    case "bulletList":
      return <ul key={key}>{kids}</ul>;
    case "orderedList":
      return <ol key={key}>{kids}</ol>;
    case "listItem":
      return <li key={key}>{kids}</li>;
    case "blockquote":
      return <blockquote key={key}>{kids}</blockquote>;
    case "codeBlock":
      return (
        <pre key={key}>
          <code>{kids}</code>
        </pre>
      );
    case "hardBreak":
      return <br key={key} />;
    case "horizontalRule":
      return <hr key={key} />;
    default:
      return <span key={key}>{kids}</span>;
  }
}

/** A rich-text field as React elements. Links other than http(s), mailto and same-site paths are dropped. */
export function RichText({ doc, components }: RichTextProps) {
  if (!doc || !Array.isArray(doc.content)) return null;
  return <>{doc.content.map((n, i) => render(n, i, components))}</>;
}

export interface ImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "width" | "height"> {
  site: Delivery<any>;
  image: ImageValue | null | undefined;
  width?: number;
  height?: number;
}

/** An image field, resized and cropped around its focal point by the delivery Worker. */
export function Image({ site, image, width, height, alt, ...rest }: ImageProps) {
  if (!image?.path) return null;
  return <img src={site.image(image, { width, height })} width={width} height={height} alt={alt ?? image.alt ?? ""} loading="lazy" decoding="async" {...rest} />;
}
