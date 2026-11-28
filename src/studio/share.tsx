/** The page behind a preview link: one document's draft, read-only, no account needed. */
import { useEffect, useState } from "react";
import type { BrandClient } from "../brand.ts";
import type { ContentTypes } from "../content.ts";
import { BrandMark } from "./brand.tsx";
import { ReaderArticle } from "./document.tsx";
import type { StudioExtension } from "./extend.tsx";
import { type FileCache, type Row, stamp, Studio as StudioCtx, type StudioContext } from "./shared.tsx";

interface ShareData {
  type: string;
  row: Row;
  published: Row | null;
  which: "draft" | "published";
  names: Record<string, string>;
  expiresAt: number;
}

export function SharePage({ config, extension, token }: { config: { base: string; types: ContentTypes; brand: BrandClient }; extension: StudioExtension; token: string }) {
  const [data, setData] = useState<ShareData | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    fetch(`${config.base}/share/data?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const body: any = await r.json();
        if (!r.ok) throw new Error(body?.message ?? "This preview link has expired or is not valid.");
        setData(body);
      })
      .catch((e) => setError(e.message));
  }, []);

  // Images come through the link's own file route.
  const files: FileCache = {
    version: 0,
    url: (path) => `${config.base}/share/file?t=${encodeURIComponent(token)}&path=${encodeURIComponent(path)}`,
    load: () => {},
  };
  const ctx = { types: config.types, extension, files, role: 0, peers: [], nameOf: (s: string) => s ?? "" } as unknown as StudioContext;

  return (
    <StudioCtx.Provider value={ctx}>
      <div className="share">
        <header className="share-bar">
          <BrandMark brand={config.brand} />
          <span className="spacer" />
          {data && (
            <span className="share-note">
              {data.which === "draft" ? "Unpublished draft" : "Published version"} · link expires {stamp(data.expiresAt)}
            </span>
          )}
        </header>
        <main className="share-body">
          {error ? <div className="blank">{error}</div> : !data ? <div className="blank">Loading</div> : <ReaderArticle type={data.type} row={data.row} names={data.names} which={data.which} published={data.published} />}
        </main>
      </div>
    </StudioCtx.Provider>
  );
}
