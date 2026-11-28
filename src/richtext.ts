/**
 * Rich text as the studio stores it: ProseMirror JSON from the StarterKit
 * nodes (paragraphs, headings, lists, quotes, code, rules, breaks) and marks
 * (bold, italic, code, strike, underline, link).
 */
export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface RichTextNode {
  type: string;
  text?: string;
  marks?: RichTextMark[];
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
}

export interface RichTextDoc {
  type: "doc";
  content: RichTextNode[];
}

/** Link targets a renderer keeps: web, mail and same-site paths. Anything else (javascript:, data:) is dropped. */
export const SAFE_HREF = /^(https?:|mailto:|\/(?!\/)|#)/i;

/** Heading levels the renderers emit: h2 to h4, so a page keeps its own h1. */
export const headingLevel = (attrs: Record<string, unknown> | undefined) => Math.min(Math.max(Number(attrs?.level) || 2, 2), 4);

/** Plain text, blocks separated by newlines: for excerpts, search and meta descriptions. */
export function toText(node: RichTextNode | null | undefined): string {
  if (!node) return "";
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  const parts = (node.content ?? []).map(toText);
  return ["doc", "bulletList", "orderedList", "blockquote", "listItem"].includes(node.type) ? parts.join("\n") : parts.join("");
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Options for toHtml. */
export interface HtmlOptions {
  /** Attributes added to links, e.g. { rel: "nofollow" }. External links get rel="noopener" anyway. */
  linkAttributes?: Record<string, string>;
}

function marks(text: string, list: RichTextMark[] | undefined, options: HtmlOptions): string {
  let out = escape(text);
  for (const m of list ?? []) {
    if (m.type === "bold") out = `<strong>${out}</strong>`;
    else if (m.type === "italic") out = `<em>${out}</em>`;
    else if (m.type === "code") out = `<code>${out}</code>`;
    else if (m.type === "strike") out = `<s>${out}</s>`;
    else if (m.type === "underline") out = `<u>${out}</u>`;
    else if (m.type === "link" && typeof m.attrs?.href === "string" && SAFE_HREF.test(m.attrs.href)) {
      const href = m.attrs.href;
      const extra = { ...(/^https?:/i.test(href) ? { rel: "noopener" } : {}), ...options.linkAttributes };
      out = `<a href="${escape(href)}"${Object.entries(extra)
        .map(([k, v]) => ` ${k.replace(/[^a-z-]/gi, "")}="${escape(v)}"`)
        .join("")}>${out}</a>`;
    }
  }
  return out;
}

function node(n: RichTextNode, options: HtmlOptions): string {
  const kids = (n.content ?? []).map((c) => node(c, options)).join("");
  switch (n.type) {
    case "text":
      return marks(n.text ?? "", n.marks, options);
    case "paragraph":
      return `<p>${kids}</p>`;
    case "heading": {
      const h = headingLevel(n.attrs);
      return `<h${h}>${kids}</h${h}>`;
    }
    case "bulletList":
      return `<ul>${kids}</ul>`;
    case "orderedList":
      return `<ol>${kids}</ol>`;
    case "listItem":
      return `<li>${kids}</li>`;
    case "blockquote":
      return `<blockquote>${kids}</blockquote>`;
    case "codeBlock":
      return `<pre><code>${kids}</code></pre>`;
    case "hardBreak":
      return "<br>";
    case "horizontalRule":
      return "<hr>";
    default:
      // Unknown nodes keep their text and drop their wrapper.
      return kids;
  }
}

/** Escaped HTML for a rich-text document, safe to put in a page. */
export function toHtml(doc: RichTextNode | null | undefined, options: HtmlOptions = {}): string {
  if (!doc || !Array.isArray(doc.content)) return "";
  return doc.content.map((n) => node(n, options)).join("");
}
