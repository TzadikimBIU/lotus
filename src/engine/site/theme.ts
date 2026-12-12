import { isRecord } from "../utils/record";
import { escapeHtml } from "./render";

export interface lotusSiteFont {
  family: string;
  src: string;
  weight?: string;
  style?: string;
}

export interface lotusSiteTheme {
  font?: string;
  headingFont?: string;
  codeFont?: string;
  fontSize?: string;
  lineHeight?: string;
  width?: string;
  accent?: string;
  background?: string;
  text?: string;
  muted?: string;
  panel?: string;
  line?: string;
  codeBackground?: string;
  codeText?: string;
  fonts?: lotusSiteFont[];
}

export interface lotusSiteConfig {
  title?: string;
  icon?: string;
  css?: string;
  theme: lotusSiteTheme;
}

export interface lotusNoteStyle {
  title?: string;
  icon?: string;
  classes: string[];
  theme: lotusSiteTheme;
}

export const FONT_PRESETS: Record<string, string> = {
  sans: "ui-sans-serif,system-ui,-apple-system,\"Segoe UI\",sans-serif",
  serif: "\"Iowan Old Style\",\"Palatino Linotype\",Palatino,\"Book Antiqua\",Georgia,serif",
  latex: "\"Latin Modern Roman\",\"CMU Serif\",\"Computer Modern Serif\",\"Computer Modern\",\"Times New Roman\",serif",
  times: "Times-Roman,\"Times New Roman\",Times,\"Nimbus Roman\",serif",
  humanist: "Seravek,\"Gill Sans Nova\",Ubuntu,Calibri,\"DejaVu Sans\",source-sans-pro,sans-serif",
  geometric: "Avenir,Montserrat,Corbel,\"URW Gothic\",source-sans-pro,sans-serif",
  rounded: "ui-rounded,\"Hiragino Maru Gothic ProN\",Quicksand,Comfortaa,Manjari,\"Arial Rounded MT\",sans-serif",
  slab: "Rockwell,\"Rockwell Nova\",\"Roboto Slab\",\"DejaVu Serif\",\"Sitka Small\",serif",
  mono: "ui-monospace,SFMono-Regular,\"Cascadia Code\",\"JetBrains Mono\",Menlo,Consolas,monospace",
  "latex-mono": "\"Latin Modern Mono\",\"CMU Typewriter Text\",\"Courier New\",monospace",
};

const THEME_VARIABLES: Array<[keyof lotusSiteTheme, string]> = [
  ["font", "--font"],
  ["headingFont", "--heading-font"],
  ["codeFont", "--code-font"],
  ["fontSize", "--font-size"],
  ["lineHeight", "--line-height"],
  ["width", "--width"],
  ["accent", "--accent"],
  ["background", "--bg"],
  ["text", "--fg"],
  ["muted", "--muted"],
  ["panel", "--panel"],
  ["line", "--line"],
  ["codeBackground", "--code"],
  ["codeText", "--code-fg"],
];

function cleanValue(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const cleaned = value.replace(/[<>{};\\\n\r]/g, "").trim();
  return cleaned || undefined;
}

function fontStack(value: string): string {
  const preset = FONT_PRESETS[value.toLowerCase()];
  if (preset) {
    return preset;
  }
  return value.split(",").map((part) => {
    const name = part.trim();
    return /^["']/.test(name) || /^[\w-]+$/.test(name) ? name : `"${name.replace(/["']/g, "")}"`;
  }).filter(Boolean).join(",");
}

function themeValue(key: keyof lotusSiteTheme, raw: unknown): string | undefined {
  const value = cleanValue(raw);
  if (!value) {
    return undefined;
  }
  if (key === "font" || key === "headingFont" || key === "codeFont") {
    return fontStack(value);
  }
  if ((key === "fontSize" || key === "width") && /^\d+(\.\d+)?$/.test(value)) {
    return `${value}px`;
  }
  return value;
}

function readFonts(value: unknown): lotusSiteFont[] {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return list.filter(isRecord).flatMap((entry) => {
    const family = cleanValue(entry.family)?.replace(/["']/g, "");
    const src = cleanValue(entry.src);
    return family && src ? [{ family, src, weight: cleanValue(entry.weight), style: cleanValue(entry.style) }] : [];
  });
}

export function readTheme(record: Record<string, unknown>): lotusSiteTheme {
  const theme: lotusSiteTheme = {};
  for (const [key] of THEME_VARIABLES) {
    const kebab = key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
    const value = themeValue(key, record[key] ?? record[kebab]);
    if (value) {
      (theme as Record<string, string>)[key] = value;
    }
  }
  const fonts = readFonts(record.fonts ?? record["font-files"]);
  if (fonts.length) {
    theme.fonts = fonts;
  }
  return theme;
}

export function readSiteConfig(value: unknown): lotusSiteConfig {
  const record = isRecord(value) ? value : {};
  return {
    title: cleanValue(record.title),
    icon: cleanValue(record.icon),
    css: cleanValue(record.css),
    theme: readTheme(isRecord(record.theme) ? record.theme : {}),
  };
}

export function readNoteStyle(frontmatter: Record<string, unknown>): lotusNoteStyle {
  const classes = (Array.isArray(frontmatter.cssclasses) ? frontmatter.cssclasses : [frontmatter.cssclasses ?? frontmatter.cssclass])
    .flatMap((entry) => typeof entry === "string" ? entry.split(/[\s,]+/) : [])
    .map((entry) => entry.replace(/[^\w-]/g, ""))
    .filter(Boolean);
  const nested = isRecord(frontmatter["lotus-theme"]) ? readTheme(frontmatter["lotus-theme"]) : {};
  return {
    title: cleanValue(frontmatter.title),
    icon: cleanValue(frontmatter.icon),
    classes,
    theme: { ...readTheme(frontmatter), ...nested },
  };
}

export function renderThemeCss(theme: lotusSiteTheme, resolve: (path: string) => string | null): string {
  const faces = (theme.fonts ?? []).flatMap((font) => {
    const href = resolve(font.src);
    if (!href) {
      return [];
    }
    const format = font.src.match(/\.(woff2?|ttf|otf)$/i)?.[1].toLowerCase();
    const formatName = format === "ttf" ? "truetype" : format === "otf" ? "opentype" : format;
    return [`@font-face{font-family:"${font.family}";src:url("${encodeURI(href)}")${formatName ? ` format("${formatName}")` : ""};font-weight:${font.weight ?? "normal"};font-style:${font.style ?? "normal"};font-display:swap}`];
  });
  const variables = THEME_VARIABLES
    .map(([key, variable]) => {
      const value = theme[key];
      return typeof value === "string" ? `${variable}:${value}` : "";
    })
    .filter(Boolean);
  const root = variables.length ? [`:root{${variables.join(";")}}`] : [];
  return [...faces, ...root].join("\n");
}

export const LOTUS_ICON_SVG = [
  "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"2 0 60 60\">",
  "<g stroke=\"#fff\" stroke-width=\"1.6\" stroke-linejoin=\"round\">",
  "<path fill=\"#b9a2fb\" d=\"M32 50C21 52 9 48 3 39c11-3 23 1 29 11z\"/>",
  "<path fill=\"#b9a2fb\" d=\"M32 50c11 2 23-2 29-11-11-3-23 1-29 11z\"/>",
  "<path fill=\"#7048e8\" d=\"M32 48C19 46 9 37 7 23c12 0 23 9 25 25z\"/>",
  "<path fill=\"#7048e8\" d=\"M32 48c13-2 23-11 25-25-12 0-23 9-25 25z\"/>",
  "<path fill=\"#8a5cf5\" d=\"M32 7c9 10 12 24 0 41C20 31 23 17 32 7z\"/>",
  "</g>",
  "</svg>",
].join("");

export function faviconHref(icon: string | undefined, resolve: (path: string) => string | null): string | null {
  if (!icon || icon.toLowerCase() === "lotus") {
    return `data:image/svg+xml,${encodeURIComponent(LOTUS_ICON_SVG)}`;
  }
  if (/\.(png|svg|ico|jpe?g|gif|webp)$/i.test(icon)) {
    return resolve(icon);
  }
  const glyph = [...icon].slice(0, 2).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${escapeHtml(glyph)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
