/** Word-level differences between two texts, for the review sheet's proof marks. */
export type Piece = { kind: "same" | "del" | "ins"; text: string };

// Words, runs of space and single punctuation marks, so "Hello," to "Hello again," marks only "again".
const tokens = (s: string) => s.match(/\s+|[\p{L}\p{N}\p{M}'’]+|[^\s\p{L}\p{N}\p{M}]/gu) ?? [];

export function diffWords(before: string, after: string): Piece[] {
  const a = tokens(before);
  const b = tokens(after);
  // Trim the common start and end so the table stays small for long texts.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const mid: Piece[] = [];
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  if (x.length * y.length > 4_000_000) {
    // Too large to align word by word: show it as replaced.
    if (x.length) mid.push({ kind: "del", text: x.join("") });
    if (y.length) mid.push({ kind: "ins", text: y.join("") });
  } else {
    const n = x.length;
    const m = y.length;
    const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && x[i] === y[j]) mid.push({ kind: "same", text: x[i++]! }), j++;
      // Deletions before insertions, the way a proofreader marks a replacement.
      else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) mid.push({ kind: "del", text: x[i++]! });
      else mid.push({ kind: "ins", text: y[j++]! });
    }
  }
  const out: Piece[] = [];
  const push = (p: Piece) => {
    const last = out[out.length - 1];
    if (last && last.kind === p.kind) last.text += p.text;
    else out.push({ ...p });
  };
  if (start) push({ kind: "same", text: a.slice(0, start).join("") });
  mid.forEach(push);
  if (endA < a.length) push({ kind: "same", text: a.slice(endA).join("") });
  return out;
}

/** Counts of inserted and deleted words. */
export function tally(pieces: Piece[]) {
  let ins = 0;
  let del = 0;
  for (const p of pieces) {
    const words = p.text.trim() ? p.text.trim().split(/\s+/).length : 0;
    if (p.kind === "ins") ins += words;
    if (p.kind === "del") del += words;
  }
  return { ins, del };
}
