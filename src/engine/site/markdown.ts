import MarkdownIt, { type StateCore } from "markdown-it";
import { escapeHtml } from "./render";

export interface lotusLinkResolver {
  page(target: string): string | null;
  asset(target: string): string | null;
}

const CALLOUT = /^\[!([A-Za-z][\w-]*)\]([+-]?)[ \t]*([^\n]*)\n?/;
const WIKILINK = /(!?)\[\[([^\]\n|#]*)(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g;
const IMAGE = /\.(png|jpe?g|gif|svg|webp|avif)$/i;

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "section";
}

export function blankFrontmatter(source: string): string {
  const lines = source.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") {
    return source;
  }
  const end = lines.findIndex((line, index) => index > 0 && /^(---|\.\.\.)\s*$/.test(line));
  if (end < 0) {
    return source;
  }
  return lines.map((line, index) => index <= end ? "" : line).join("\n");
}

export function blankManagedOutput(source: string): string {
  let inside = false;
  return source.split(/\r?\n/).map((line) => {
    if (line.trim().startsWith("<!-- lotus:output:start")) {
      inside = true;
      return "";
    }
    if (inside) {
      if (line.trim() === "<!-- lotus:output:end -->") {
        inside = false;
      }
      return "";
    }
    return line;
  }).join("\n");
}

export function readWikilinks(source: string): string[] {
  return [...source.matchAll(WIKILINK)].filter((match) => !match[1]).map((match) => match[2].trim()).filter(Boolean);
}

function rewriteWikilinks(source: string, links: lotusLinkResolver): string {
  return source.replace(WIKILINK, (_whole, bang: string, target: string, anchor: string | undefined, alias: string | undefined) => {
    const name = target.trim();
    const label = (alias ?? (name || anchor?.slice(1) || "")).trim();
    if (bang) {
      const asset = links.asset(name);
      if (asset && IMAGE.test(name)) {
        return `![${label.replace(/[[\]]/g, "")}](${encodeURI(asset)})`;
      }
      if (asset) {
        return `[${label}](${encodeURI(asset)})`;
      }
    }
    const fragment = anchor ? `#${slugify(anchor.slice(1))}` : "";
    const href = name ? links.page(name) : "";
    if (href == null) {
      return `<span class="lotus-site-missing" title="no note named ${escapeHtml(name)}">${escapeHtml(label)}</span>`;
    }
    return `[${label.replace(/[[\]]/g, "")}](${encodeURI(href)}${fragment})`;
  });
}

function callouts(state: StateCore): void {
  const tokens = state.tokens;
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index].type !== "blockquote_open" || tokens[index + 1]?.type !== "paragraph_open") {
      continue;
    }
    const inline = tokens[index + 2];
    const match = inline?.type === "inline" ? inline.content.match(CALLOUT) : null;
    if (!match) {
      continue;
    }
    const kind = match[1].toLowerCase();
    const title = match[3].trim() || kind.charAt(0).toUpperCase() + kind.slice(1);
    tokens[index].attrJoin("class", `lotus-site-callout lotus-site-callout-${kind}`);
    tokens[index].attrSet("data-callout", kind);
    inline.content = inline.content.slice(match[0].length);
    const heading = new state.Token("html_block", "", 0);
    heading.content = `<div class="lotus-site-callout-title">${escapeHtml(title)}</div>\n`;
    tokens.splice(index + 1, 0, heading);
    if (!inline.content.trim()) {
      tokens.splice(index + 2, 3);
    }
  }
}

function anchors(seen: Map<string, number>, state: StateCore): void {
  const tokens = state.tokens;
  for (let index = 0; index < tokens.length; index += 1) {
    if (tokens[index].type !== "heading_open") {
      continue;
    }
    const base = slugify(tokens[index + 1]?.content ?? "");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    tokens[index].attrSet("id", count ? `${base}-${count}` : base);
  }
}

export function createSiteMarkdown(links: lotusLinkResolver): (source: string) => string {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: true });
  md.core.ruler.after("block", "lotus_callouts", callouts);
  const seen = new Map<string, number>();
  md.core.ruler.push("lotus_anchors", (state) => anchors(seen, state));
  return (source) => md.render(rewriteWikilinks(source, links));
}
