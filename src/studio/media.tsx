/** The media library: images in the workspace's files under `public/media/`. */
import { Trash2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { id as newId } from "@tapedb/tapedb";
import { ago, EDITOR, errorText, FileImage, MEMBER, useStudio } from "./shared.tsx";

export const MEDIA_PREFIX = "public/media/";

interface StoredFile {
  path: string;
  size: number;
  contentType: string | null;
  uploadedBy: string;
  createdAt: number;
}

function useMedia() {
  const { db } = useStudio();
  const [files, setFiles] = useState<StoredFile[]>();
  const [error, setError] = useState<string>();
  const refresh = useCallback(() => {
    db.$files
      .list({ prefix: MEDIA_PREFIX })
      .then((all: StoredFile[]) => setFiles([...all].sort((a, b) => b.createdAt - a.createdAt)))
      .catch((e: unknown) => setError(errorText(e)));
  }, [db]);
  // Files have no live list: refresh on a timer and when the window comes back.
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  const upload = async (list: FileList | File[]) => {
    setError(undefined);
    const uploaded: string[] = [];
    for (const file of Array.from(list)) {
      if (!file.type.startsWith("image/")) {
        setError(`${file.name} is not an image`);
        continue;
      }
      const safe = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+/, "").slice(-60) || "image";
      const path = `${MEDIA_PREFIX}${newId()}/${safe}`;
      try {
        await db.$files.upload(file, { path });
        uploaded.push(path);
      } catch (e) {
        setError(errorText(e));
      }
    }
    refresh();
    return uploaded;
  };
  const remove = async (path: string) => {
    try {
      await db.$files.delete(path);
    } catch (e) {
      setError(errorText(e));
    }
    refresh();
  };
  return { files, error, upload, remove };
}

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const sizeOf = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function UploadButton({ onFiles, primary }: { onFiles: (files: FileList) => void; primary?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && onFiles(e.target.files)} />
      <button className={primary ? "primary" : ""} onClick={() => input.current?.click()}>
        <span className="state">
          <Upload size={16} strokeWidth={1.5} />
          Upload
        </span>
      </button>
    </>
  );
}

/** Drop files anywhere on the element to upload them. */
function useDrop(onFiles: (files: FileList) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
      },
    },
  };
}

export function MediaLibrary() {
  const { role, nameOf, sub } = useStudio();
  const { files, error, upload, remove } = useMedia();
  const canWrite = role >= MEMBER;
  const drop = useDrop((f) => canWrite && upload(f));
  return (
    <main className={drop.over ? "media dropping" : "media"} {...drop.props}>
      <header className="page-header">
        <div>
          <h1 className="page-title">Media</h1>
          <p className="page-sub">{files ? `${files.length} ${files.length === 1 ? "image" : "images"}` : "Loading"}{canWrite ? ", drop files here to upload" : ""}</p>
        </div>
        {canWrite && <UploadButton primary onFiles={upload} />}
      </header>
      {error && <div className="notice error">{error}</div>}
      {files && files.length === 0 && <div className="blank">No images yet. Images uploaded here can be placed in any image field.</div>}
      <div className="media-grid">
        {(files ?? []).map((f) => (
          <figure key={f.path} className="media-item">
            <FileImage path={f.path} className="thumb" />
            <figcaption>
              <span className="media-name" data-tip={fileName(f.path)}>
                {fileName(f.path)}
              </span>
              <span className="rev">
                {sizeOf(f.size)} · {nameOf(f.uploadedBy)}, {ago(f.createdAt)}
              </span>
            </figcaption>
            {(role >= EDITOR || f.uploadedBy === sub) && (
              <button className="quiet icon media-delete" aria-label={`Delete ${fileName(f.path)}`} data-tip="Delete" onClick={() => remove(f.path)}>
                <Trash2 size={16} strokeWidth={1.5} />
              </button>
            )}
          </figure>
        ))}
      </div>
    </main>
  );
}

export function MediaPicker({ onPick, onClose }: { onPick: (path: string) => void; onClose: () => void }) {
  const { role } = useStudio();
  const { files, error, upload } = useMedia();
  const canWrite = role >= MEMBER;
  const pickUploaded = async (f: FileList) => {
    const [first] = await upload(f);
    if (first) onPick(first);
  };
  const drop = useDrop((f) => canWrite && pickUploaded(f));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={drop.over ? "dialog picker dropping" : "dialog picker"} role="dialog" aria-label="Choose an image" {...drop.props}>
        <header>
          <span>Choose an image</span>
          <span className="spacer" />
          {canWrite && <UploadButton onFiles={pickUploaded} />}
          <button className="quiet icon" aria-label="Close" onClick={onClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </header>
        {error && <div className="notice error">{error}</div>}
        <div className="media-grid small">
          {files && files.length === 0 && <div className="blank">{canWrite ? "No images yet. Upload one, or drop it here." : "No images yet."}</div>}
          {(files ?? []).map((f) => (
            <button key={f.path} className="media-pick" onClick={() => onPick(f.path)} data-tip={fileName(f.path)}>
              <FileImage path={f.path} className="thumb" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
