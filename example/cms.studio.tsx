/**
 * The newsroom's studio extension: a colour input, a preview laid out like
 * the newsroom's article page, and a front-page panel. Built into
 * cms-studio.gen.ts by `tapedb-cms studio build`.
 */
import { defineStudio, FileImage, type FieldInputProps, type PreviewProps, RichText, useLiveQuery, useStudio } from "@tapedb/cms/studio";
import "./cms.studio.css";

const SWATCHES = ["#0f6b73", "#b8440a", "#5b3fa6", "#2f6b2f", "#9c2b4b", "#1f2933"];

function ColourInput({ value, onChange, editable }: FieldInputProps<string>) {
  return (
    <div className="nw-colour">
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          className={value === c ? "nw-swatch on" : "nw-swatch"}
          style={{ background: c }}
          aria-label={c}
          aria-pressed={value === c}
          disabled={!editable}
          onClick={() => onChange(c, { now: true })}
        />
      ))}
      <input type="color" aria-label="Another colour" disabled={!editable} value={value ?? "#000000"} onChange={(e) => onChange(e.target.value)} />
      <code>{value ?? "none"}</code>
    </div>
  );
}

function PostPreview({ row, which }: PreviewProps) {
  const accent = typeof row.accent === "string" ? row.accent : "#0f6b73";
  return (
    <div className="nw-article" style={{ ["--nw-accent" as string]: accent }}>
      <div className="nw-masthead">
        <span>Northwind</span>
        <span>{row.section ?? "News"}</span>
      </div>
      {row.featured && <div className="nw-flag">Featured</div>}
      <h1>{row.title || "Untitled"}</h1>
      {row.summary && <p className="nw-dek">{row.summary}</p>}
      <p className="nw-meta">
        {row.publishOn ? new Date(`${row.publishOn}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "Date to be set"}
        {which === "draft" ? " · draft" : ""}
      </p>
      {row.cover?.path && <FileImage path={row.cover.path} alt={row.cover.alt} className="nw-cover" style={{ objectPosition: `${(row.cover.x ?? 0.5) * 100}% ${(row.cover.y ?? 0.5) * 100}%` }} />}
      <div className="nw-body">
        <RichText doc={row.body} />
      </div>
    </div>
  );
}

/** Published posts that are missing something a reader would notice. */
function ContentHealth() {
  const { db, go } = useStudio();
  const posts = useLiveQuery<any[]>(() => db.post.findMany({ where: { publishedAt: { isNull: false } } }), "nw-health", []);
  if (!posts) return <p className="nw-muted">Checking</p>;
  const missing = posts.filter((p) => !p.cover || !p.summary || !p.section);
  if (missing.length === 0) return <p className="nw-muted">Every published post has a cover, a summary and a section.</p>;
  return (
    <ul className="nw-health">
      {missing.map((p) => (
        <li key={p.id}>
          <button type="button" onClick={() => go({ view: "type", type: "post", doc: p.id })}>
            {p.title}
          </button>
          <span>no {[!p.cover && "cover", !p.summary && "summary", !p.section && "section"].filter(Boolean).join(", no ")}</span>
        </li>
      ))}
    </ul>
  );
}

export default defineStudio({
  inputs: { colour: ColourInput },
  previews: { post: PostPreview },
  panels: [{ title: "Content health", component: ContentHealth }],
});
