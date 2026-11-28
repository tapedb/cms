/**
 * Branding for the studio. Without a brand the studio wears tapedb's
 * identity; with one it carries the app's name, logo, colours and type.
 *
 *   withStudio(handler, {
 *     types: content.types,
 *     brand: {
 *       name: "Northwind Newsroom",
 *       logo: "<svg viewBox='0 0 32 32'>…</svg>",
 *       accent: { light: "#0b5fff", dark: "#6ea0ff" },
 *       fonts: { display: "'Fraunces', serif" },
 *       css: "@font-face { font-family: 'Fraunces'; src: url(/fonts/fraunces.woff2) }",
 *     },
 *   });
 */

/** Colour tokens a brand may set, per scheme. */
export const TOKENS = {
  ground: "--ground",
  surface: "--surface",
  card: "--card",
  raised: "--raised",
  line: "--line",
  lineStrong: "--line-strong",
  text: "--text",
  text2: "--text-2",
  text3: "--text-3",
  accent: "--accent",
  accentSoft: "--accent-soft",
  onAccent: "--on-accent",
  ok: "--ok",
  danger: "--danger",
} as const;

export type Token = keyof typeof TOKENS;
export type Palette = Partial<Record<Token, string>>;

export interface StudioBrand {
  /** The product name: the sidebar, the sign-in page and the browser tab. */
  name?: string;
  /** The mark: SVG markup, a same-origin path ("/logo.svg") or an https URL. */
  logo?: string;
  /** The tab icon, in the same forms. Defaults to the logo. */
  favicon?: string;
  /** The accent for primary actions, focus and change marks; one colour or one per scheme. */
  accent?: string | { light?: string; dark?: string };
  /** Any colour token, per scheme. */
  palette?: { light?: Palette; dark?: Palette };
  /** Font-family stacks. Load the faces with `css`. */
  fonts?: { display?: string; ui?: string; reading?: string; mono?: string };
  /** Corner radii in px: controls (default 4) and panels (default 6). */
  radius?: { control?: number; panel?: number };
  /** "system" (default) follows the device; "light" or "dark" fixes it. */
  scheme?: "system" | "light" | "dark";
  /** A stylesheet added after the studio's own, for anything else. */
  css?: string;
  /** A small "Built on tapedb" line under the sidebar. Default true. */
  poweredBy?: boolean;
}

/** What the browser needs to draw the brand. */
export interface BrandClient {
  name: string | null;
  logo: string | null;
  scheme: "system" | "light" | "dark";
  poweredBy: boolean;
}

const COLOR = /^(#[0-9a-f]{3,8}|(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([0-9a-z\s.,%/+-]*\)|[a-z]+)$/i;
const FONT_STACK = /^[\w\s"',.-]+$/;

function color(where: string, value: string) {
  if (typeof value !== "string" || !COLOR.test(value.trim())) throw new TypeError(`brand: ${where} is not a CSS colour: ${JSON.stringify(value)}`);
  return value.trim();
}

/** A logo or favicon value as markup or a URL the page may load. */
export type Asset = { svg: string } | { url: string };

export function asset(where: string, value: string | undefined): Asset | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new TypeError(`brand: ${where} must be a string`);
  const v = value.trim();
  if (v.startsWith("<svg") || v.startsWith("<?xml")) return { svg: v };
  if (v.startsWith("/") && !v.startsWith("//")) return { url: v };
  if (v.startsWith("data:image/")) return { url: v };
  try {
    if (new URL(v).protocol === "https:") return { url: v };
  } catch {}
  throw new TypeError(`brand: ${where} must be SVG markup, a path starting with "/", a data:image URL or an https URL`);
}

/** Origins the page must allow for the brand's images and fonts. */
export function origins(brand: StudioBrand | undefined) {
  const out = { img: new Set<string>(), font: new Set<string>() };
  if (!brand) return out;
  for (const v of [brand.logo, brand.favicon]) {
    const a = asset("logo", v);
    if (a && "url" in a && a.url.startsWith("https:")) out.img.add(new URL(a.url).origin);
  }
  for (const m of (brand.css ?? "").matchAll(/url\(\s*['"]?(https:\/\/[^'")\s]+)/g)) {
    const origin = new URL(m[1]!).origin;
    out.font.add(origin);
    out.img.add(origin);
  }
  return out;
}

/** The stylesheet that applies a brand over the studio's defaults. */
export function brandCss(brand: StudioBrand | undefined): string {
  if (!brand) return "";
  const light: string[] = [];
  const dark: string[] = [];
  const both: string[] = [];
  const set = (into: string[], token: Token, value: string, where: string) => {
    if (!(token in TOKENS)) throw new TypeError(`brand: unknown colour token "${token}" (one of ${Object.keys(TOKENS).join(", ")})`);
    into.push(`${TOKENS[token]}: ${color(where, value)};`);
  };
  if (brand.accent) {
    const a = typeof brand.accent === "string" ? { light: brand.accent, dark: brand.accent } : brand.accent;
    if (a.light) set(light, "accent", a.light, "accent.light");
    if (a.dark) set(dark, "accent", a.dark, "accent.dark");
  }
  for (const [scheme, into] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    for (const [token, value] of Object.entries(brand.palette?.[scheme] ?? {})) set(into, token as Token, value!, `palette.${scheme}.${token}`);
  }
  for (const [key, value] of Object.entries(brand.fonts ?? {})) {
    if (!["display", "ui", "reading", "mono"].includes(key)) throw new TypeError(`brand: unknown font "${key}" (display, ui, reading or mono)`);
    if (typeof value !== "string" || !FONT_STACK.test(value)) throw new TypeError(`brand: fonts.${key} is not a font-family list: ${JSON.stringify(value)}`);
    both.push(`--${key}: ${value};`);
  }
  for (const [key, value] of Object.entries(brand.radius ?? {})) {
    if (!["control", "panel"].includes(key) || typeof value !== "number" || !(value >= 0 && value <= 32)) throw new TypeError(`brand: radius.${key} must be a number of px from 0 to 32`);
    both.push(`--${key}: ${value}px;`);
  }
  let css = "";
  if (both.length || light.length) css += `:root { ${[...both, ...light].join(" ")} }\n`;
  if (dark.length) css += `@media (prefers-color-scheme: dark) { :root:not([data-scheme="light"]) { ${dark.join(" ")} } }\n:root[data-scheme="dark"] { ${dark.join(" ")} }\n`;
  if (brand.css) css += `${brand.css}\n`;
  // The sheet sits inside <style>; it must not be able to close it.
  return css.replace(/<\/(style)/gi, "<\\/$1");
}

/** Checks a brand once, when the Worker starts, so a mistake fails loudly. */
export function checkBrand(brand: StudioBrand | undefined) {
  if (!brand) return;
  if (brand.name != null && (typeof brand.name !== "string" || brand.name.length > 80)) throw new TypeError("brand: name must be a string of at most 80 characters");
  if (brand.scheme && !["system", "light", "dark"].includes(brand.scheme)) throw new TypeError('brand: scheme must be "system", "light" or "dark"');
  asset("logo", brand.logo);
  asset("favicon", brand.favicon);
  brandCss(brand);
}
