import { escapeHtml } from "./render";

export interface lotusSitePage {
  path: string;
  href: string;
  title: string;
}

export interface lotusSiteShell {
  site: string;
  icon?: string | null;
  siteIcon?: string | null;
  head?: string;
  classes?: readonly string[];
  stylesheets?: readonly string[];
  page: lotusSitePage;
  pages: readonly lotusSitePage[];
  backlinks: readonly lotusSitePage[];
  body: string;
  built: string;
}

export const LOTUS_SITE_CSS = `
:root{color-scheme:light dark;--fg:#1d232b;--muted:#5d6876;--bg:#fbfbfa;--panel:#ffffff;--line:#e2e5ea;--accent:#2457c5;--code:#111820;--code-fg:#e8eef7;--font:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;--heading-font:var(--font);--code-font:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--font-size:16px;--line-height:1.6;--width:880px}
html{font-family:var(--font);font-size:var(--font-size);line-height:var(--line-height);color:var(--fg);background:var(--bg)}
@media (prefers-color-scheme:dark){:root{--fg:#e3e8ef;--muted:#9aa5b3;--bg:#101317;--panel:#161a20;--line:#2a3039;--accent:#7fa7ff;--code:#0b0f14}}
*{box-sizing:border-box}
body{margin:0}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
.lotus-site{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:100vh}
.lotus-site-nav{position:sticky;top:0;height:100vh;overflow:auto;padding:24px 18px;border-right:1px solid var(--line);background:var(--panel);font-size:.9rem}
.lotus-site-brand{display:flex;align-items:center;gap:.45rem;margin:0 0 18px;font-family:var(--heading-font);font-weight:650;font-size:1.05rem;color:var(--fg)}
.lotus-site-nav ul{list-style:none;margin:0;padding:0 0 0 .8rem}
.lotus-site-nav>ul{padding:0}
.lotus-site-nav li{margin:.15rem 0}
.lotus-site-nav details>summary{cursor:pointer;color:var(--muted);margin:.35rem 0 .15rem}
.lotus-site-nav a[aria-current=page]{font-weight:650;color:var(--fg)}
.lotus-site-main{width:min(100%,var(--width));padding:40px 32px 72px}
.lotus-site-main h1:first-child{margin-top:0}
h1,h2,h3,h4,h5,h6{font-family:var(--heading-font);line-height:1.25;margin:1.6rem 0 .6rem}
p,ul,ol,blockquote,table{margin:0 0 1rem}
img{max-width:100%}
table{border-collapse:collapse}
th,td{border:1px solid var(--line);padding:.35rem .6rem}
blockquote{margin-left:0;padding:.2rem 1rem;border-left:3px solid var(--line);color:var(--muted)}
.lotus-site-callout{padding:.7rem 1rem;border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:6px;background:var(--panel);color:var(--fg)}
.lotus-site-callout>:last-child{margin-bottom:0}
.lotus-site-callout-title{font-weight:650;margin-bottom:.3rem}
.lotus-site-callout-warning,.lotus-site-callout-caution{border-left-color:#c27803}
.lotus-site-callout-danger,.lotus-site-callout-error,.lotus-site-callout-bug{border-left-color:#c2410c}
.lotus-site-callout-tip,.lotus-site-callout-success{border-left-color:#0f766e}
.lotus-site-missing{color:var(--muted);border-bottom:1px dashed var(--muted)}
pre{overflow:auto;border-radius:8px;background:var(--code);color:var(--code-fg);padding:12px 14px;font-size:.86rem;line-height:1.45}
code,pre{font-family:var(--code-font)}
:not(pre)>code{font-size:.9em}
pre code{font-size:inherit}
:not(pre)>code{padding:.1em .3em;border-radius:4px;background:var(--line)}
.lotus-export-code{margin:1.2rem 0 0}
.lotus-export-code pre{margin:0;border-radius:8px 8px 0 0}
.lotus-export-code+.lotus-export-output{margin-top:0;border-top:0;border-radius:0 0 8px 8px}
.lotus-export-code:not(:has(+.lotus-export-output)) pre{border-radius:8px}
.lotus-export-output{margin:1rem 0 1.5rem;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel)}
.lotus-export-output pre{margin:.3rem 0 0;background:transparent;color:var(--fg);padding:0}
.lotus-export-output-meta,.lotus-export-label{color:var(--muted);font-size:.75rem}
.lotus-export-label{text-transform:uppercase;letter-spacing:.04em;margin:.4rem 0 .2rem}
.lotus-export-code>.lotus-export-label{margin:0;padding:4px 14px;border-radius:8px 8px 0 0;background:var(--code);color:#8b98a9}
.lotus-export-code>.lotus-export-label+pre{border-radius:0}
.lotus-export-html{width:100%;border:1px solid var(--line);border-radius:6px;background:#fff}
.lotus-export-inline-graph{width:100%;min-height:0!important;padding:8px;border:1px solid var(--line);border-radius:6px;background:#fff;overflow:hidden}
.lotus-export-image{max-width:100%;height:auto;background:#fff}
.lotus-export-artifact{display:flex;justify-content:space-between;gap:1rem;padding:.4rem .6rem;border:1px solid var(--line);border-radius:6px}
.lotus-site-backlinks{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);font-size:.9rem}
.lotus-site-backlinks h2{font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:0 0 .5rem}
.lotus-site-footer{margin-top:2rem;color:var(--muted);font-size:.8rem}
@media (max-width:820px){.lotus-site{grid-template-columns:1fr}.lotus-site-nav{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}.lotus-site-main{padding:24px 18px 56px}}
`.trim();

interface tree {
  pages: lotusSitePage[];
  folders: Map<string, tree>;
}

function buildTree(pages: readonly lotusSitePage[]): tree {
  const root: tree = { pages: [], folders: new Map() };
  for (const page of pages) {
    const parts = page.path.split("/");
    let node = root;
    for (const folder of parts.slice(0, -1)) {
      if (!node.folders.has(folder)) {
        node.folders.set(folder, { pages: [], folders: new Map() });
      }
      node = node.folders.get(folder)!;
    }
    node.pages.push(page);
  }
  return root;
}

export function relativeHref(from: string, to: string): string {
  const source = from.split("/").slice(0, -1);
  const target = to.split("/");
  let shared = 0;
  while (shared < source.length && shared < target.length - 1 && source[shared] === target[shared]) {
    shared += 1;
  }
  return [...source.slice(shared).map(() => ".."), ...target.slice(shared)].join("/");
}

function renderTree(node: tree, current: lotusSitePage, prefix: string): string {
  const folders = [...node.folders.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => {
    const open = current.path.startsWith(`${prefix}${name}/`) ? " open" : "";
    return `<li><details${open}><summary>${escapeHtml(name)}</summary>${renderTree(child, current, `${prefix}${name}/`)}</details></li>`;
  });
  const pages = [...node.pages].sort((a, b) => a.title.localeCompare(b.title)).map((page) => {
    const mark = page.href === current.href ? " aria-current=\"page\"" : "";
    return `<li><a href="${escapeHtml(relativeHref(current.href, page.href))}"${mark}>${escapeHtml(page.title)}</a></li>`;
  });
  return `<ul>${[...pages, ...folders].join("")}</ul>`;
}

export function renderSitePage(shell: lotusSiteShell): string {
  const { page } = shell;
  const home = relativeHref(page.href, "index.html");
  const style = relativeHref(page.href, "lotus.css");
  const backlinks = shell.backlinks.length
    ? `<aside class="lotus-site-backlinks"><h2>Linked from</h2><ul>${shell.backlinks.map((link) => `<li><a href="${escapeHtml(relativeHref(page.href, link.href))}">${escapeHtml(link.title)}</a></li>`).join("")}</ul></aside>`
    : "";
  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
    `<title>${escapeHtml(page.title)} · ${escapeHtml(shell.site)}</title>`,
    `<link rel="stylesheet" href="${escapeHtml(style)}">`,
    ...(shell.stylesheets ?? []).map((sheet) => `<link rel="stylesheet" href="${escapeHtml(relativeHref(page.href, sheet))}">`),
    shell.icon ? `<link rel="icon" href="${escapeHtml(shell.icon)}">` : "",
    shell.head ? `<style>${shell.head}</style>` : "",
    "</head>",
    shell.classes?.length ? `<body class="${escapeHtml(shell.classes.join(" "))}">` : "<body>",
    "<div class=\"lotus-site\">",
    `<nav class="lotus-site-nav"><a class="lotus-site-brand" href="${escapeHtml(home)}">${shell.siteIcon ? `<img src="${escapeHtml(shell.siteIcon)}" alt="" width="20" height="20">` : ""}${escapeHtml(shell.site)}</a>${renderTree(buildTree(shell.pages), page, "")}</nav>`,
    "<main class=\"lotus-site-main\">",
    shell.body,
    backlinks,
    `<footer class="lotus-site-footer">built with lotus · ${escapeHtml(shell.built)}</footer>`,
    "</main>",
    "</div>",
    "</body>",
    "</html>",
  ].filter(Boolean).join("\n");
}
