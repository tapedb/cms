/** The mark in the sidebar and on the sign-in page: tapedb's, or the app's own. */
import { useEffect, useState } from "react";
import type { BrandClient } from "../brand.ts";

export const DEFAULT_BRAND: BrandClient = { name: null, logo: null, scheme: "system", poweredBy: true };

/** The tapedb cassette. Its hubs turn while a write is on its way. */
export function Cassette({ size = 28 }: { size?: number }) {
  const hub = (cx: number) => (
    <>
      <circle cx={cx} cy="28" r="5" fill="currentColor" />
      {[0, 120, 240].map((deg) => (
        <rect key={deg} x={cx - 1} y="20.5" width="2" height="3.5" fill="currentColor" transform={deg ? `rotate(${deg} ${cx} 28)` : undefined} />
      ))}
    </>
  );
  return (
    <svg className="cassette" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M10 12H54A6 6 0 0 1 60 18V46A6 6 0 0 1 54 52H10A6 6 0 0 1 4 46V18A6 6 0 0 1 10 12ZM22 18H42A10 10 0 0 1 42 38H22A10 10 0 0 1 22 18Z" />
      <g className="hub left">{hub(22)}</g>
      <g className="hub right">{hub(42)}</g>
      <rect x="24" y="43" width="16" height="4" rx="1" fill="var(--accent)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark" translate="no">
      tapedb<i>.</i>
    </span>
  );
}

export function BrandMark({ brand }: { brand: BrandClient }) {
  const writing = useWriting();
  const custom = brand.name || brand.logo;
  return (
    <div className={writing ? "brand writing" : "brand"} data-tip={writing ? "Saving" : undefined}>
      {custom ? (
        <>
          {brand.logo ? <img className="brand-logo" src={brand.logo} alt={brand.name ? "" : "Logo"} /> : null}
          {brand.name && <span className="brand-name">{brand.name}</span>}
        </>
      ) : (
        <>
          <Cassette />
          <Wordmark />
          <span className="brand-tag">CMS</span>
        </>
      )}
    </div>
  );
}

/** "Built on tapedb", under a custom brand. */
export function PoweredBy({ brand }: { brand: BrandClient }) {
  if (!brand.poweredBy || !(brand.name || brand.logo)) return null;
  return (
    <a className="powered" href="https://tapedb.dev" target="_blank" rel="noreferrer">
      <Cassette size={14} />
      Built on tapedb
    </a>
  );
}

// Writes in flight, counted by the client wrapper in main.tsx.
let inFlight = 0;
const listeners = new Set<(n: number) => void>();
export function trackWrite<T>(p: Promise<T>): Promise<T> {
  inFlight++;
  listeners.forEach((l) => l(inFlight));
  const done = () => {
    inFlight--;
    listeners.forEach((l) => l(inFlight));
  };
  p.then(done, done);
  return p;
}

/** True while writes are in flight, held for at least 600 ms so the hubs visibly turn. */
export function useWriting() {
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let since = 0;
    const on = (n: number) => {
      if (n > 0) {
        clearTimeout(timer);
        if (!since) since = Date.now();
        setWriting(true);
      } else {
        timer = setTimeout(() => {
          since = 0;
          setWriting(false);
        }, Math.max(0, 600 - (Date.now() - since)));
      }
    };
    listeners.add(on);
    return () => {
      listeners.delete(on);
      clearTimeout(timer);
    };
  }, []);
  return writing;
}
