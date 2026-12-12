import assert from "node:assert/strict";
import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join, relative } from "path";
import { load as parseYaml } from "js-yaml";
import { setFrontmatterYamlParser } from "../src/engine/reproducibility";
import { buildSite } from "../src/engine/site/build";
import { faviconHref } from "../src/engine/site/theme";

setFrontmatterYamlParser((input) => parseYaml(input));

const python = process.env.LOTUS_SMOKE_PYTHON ?? "python3";

async function snapshot(root: string): Promise<string> {
  const hash = createHash("sha256");
  const visit = async (dir: string) => {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(full);
      } else {
        hash.update(relative(root, full)).update(await readFile(full));
      }
    }
  };
  await visit(root);
  return hash.digest("hex");
}

const root = await mkdtemp(join(tmpdir(), "lotus-site-test-"));
const vault = join(root, "vault");
const out = join(root, "site");
try {
  await mkdir(join(vault, "notes"), { recursive: true });
  await mkdir(join(vault, ".obsidian"), { recursive: true });
  await writeFile(join(vault, "index.md"), [
    "---",
    "tags: [demo]",
    "---",
    "# Research log",
    "",
    "See [[primes|the prime sieve]] and [[nowhere]].",
    "",
    "> [!warning] Heads up",
    "> outputs are baked at build time",
    "",
    "![[dot.svg]]",
  ].join("\n"));
  await mkdir(join(vault, ".lotus"), { recursive: true });
  await mkdir(join(vault, "theme"), { recursive: true });
  await writeFile(join(vault, ".lotus", "site.json"), JSON.stringify({
    title: "Lab notes",
    icon: "🌸",
    css: "theme/custom.css",
    theme: { font: "latex", codeFont: "latex-mono", accent: "#8b0000", fontSize: 18, fonts: [{ family: "Demo Serif", src: "theme/demo.woff2" }] },
  }));
  await writeFile(join(vault, "theme", "custom.css"), ".wide .lotus-site-main{letter-spacing:.01em}");
  await writeFile(join(vault, "theme", "demo.woff2"), "not really a font");
  await writeFile(join(vault, "notes", "primes.md"), [
    "---",
    "title: Prime sieve",
    "icon: \"🔢\"",
    "font: Fira Sans, sans",
    "heading-font: \"x</style><script>alert(1)</script>\"",
    "width: 1100",
    "cssclasses: [wide, 'bad<class']",
    "---",
    "# Primes",
    "",
    "```python",
    "print([n for n in range(2, 30) if all(n % d for d in range(2, n))])",
    "```",
    "",
    "<!-- lotus:output:start id=stale -->",
    "stale output that must not be published",
    "<!-- lotus:output:end -->",
    "",
    "## Chart",
    "",
    "```python",
    "import json, os",
    "rows = [{'label': str(n), 'value': n * n} for n in range(1, 6)]",
    "with open(os.environ['LOTUS_DISPLAY_JSONL'], 'a') as f:",
    "    f.write(json.dumps({'title': 'squares', 'data': {'application/vnd.lotus.d3+json': {'kind': 'bar', 'data': rows}}}) + '\\n')",
    "```",
    "",
    "```python",
    "raise SystemExit('deliberate failure')",
    "```",
    "",
    "Back to [[index]].",
  ].join("\n"));
  await writeFile(join(vault, "dot.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\"><circle cx=\"4\" cy=\"4\" r=\"4\"/></svg>");
  await writeFile(join(vault, "secret.txt"), "not linked from any note");
  const before = await snapshot(vault);
  const settings = { pythonExecutable: python };

  const dry = await buildSite({ vault, out, run: false, settings });
  assert.equal(dry.pages, 2);
  assert.equal(dry.blocks, 3);
  assert.equal(dry.skipped, 3);
  assert.ok(!(await readFile(join(out, "notes", "primes.html"), "utf8")).includes("lotus-export-output\""), "dry build has no outputs");

  const first = await buildSite({ vault, out, run: true, settings });
  assert.deepEqual([first.ran, first.cached, first.failed], [3, 0, 1], JSON.stringify(first));
  assert.match(first.failures[0], /primes\.md#3/);

  const primes = await readFile(join(out, "notes", "primes.html"), "utf8");
  assert.ok(primes.includes("[2, 3, 5, 7, 11, 13, 17, 19, 23, 29]"), "stdout is baked into the page");
  assert.ok(primes.includes("<svg") && primes.includes("squares"), "d3 display is rendered as inline svg");
  assert.ok(primes.includes("deliberate failure"), "stderr of the failing block is shown");
  assert.ok(!primes.includes("stale output"), "managed output sections are stripped");
  assert.ok(primes.includes("<h2 id=\"chart\">"), "headings get anchors");
  assert.ok(primes.includes("href=\"../index.html\""), "wikilink resolves relative to the page");
  assert.match(primes, /lotus-site-backlinks[\s\S]*Research log/);
  assert.ok(primes.includes("<title>Prime sieve · Lab notes</title>"), "frontmatter title and site title in the tab");
  assert.ok(primes.includes(`<link rel="icon" href="data:image/svg+xml,${encodeURIComponent("<svg").slice(0, 6)}`) && primes.includes(encodeURIComponent("🔢")), "note icon becomes the favicon");
  assert.ok(primes.includes("--font:\"Fira Sans\",sans") && primes.includes("--width:1100px"), "per-note font and width");
  assert.ok(!/<script>alert/.test(primes) && !primes.includes("</style><"), "frontmatter cannot break out of the style element");
  assert.ok(primes.includes("<body class=\"wide badclass\">"), "cssclasses are applied and sanitised");
  assert.ok(primes.includes("href=\"../theme/custom.css\""), "site stylesheet is linked relative to the page");

  const index = await readFile(join(out, "index.html"), "utf8");
  assert.ok(index.includes("href=\"notes/primes.html\">the prime sieve</a>"), "aliased wikilink");
  assert.ok(index.includes("lotus-site-missing"), "missing note is marked");
  assert.ok(index.includes("lotus-site-callout-warning") && index.includes("Heads up"), "callout");
  assert.ok(index.includes("<img src=\"dot.svg\""), "image embed");
  assert.ok(!index.includes("tags: [demo]"), "frontmatter hidden");
  assert.ok(existsSync(join(out, "dot.svg")) && existsSync(join(out, "lotus.css")));
  assert.ok(!existsSync(join(out, "secret.txt")), "unlinked files are not published");
  const css = await readFile(join(out, "lotus.css"), "utf8");
  assert.ok(css.includes("--font:\"Latin Modern Roman\"") && css.includes("--accent:#8b0000") && css.includes("--font-size:18px"), "site theme variables");
  assert.ok(css.includes("@font-face{font-family:\"Demo Serif\";src:url(\"theme/demo.woff2\") format(\"woff2\")"), "vault font file is bundled");
  assert.ok(existsSync(join(out, "theme", "demo.woff2")) && existsSync(join(out, "theme", "custom.css")), "theme assets are copied");
  assert.ok(index.includes("<title>Research log · Lab notes</title>") && index.includes(encodeURIComponent("🌸")), "site icon is the default favicon");

  const second = await buildSite({ vault, out, run: true, settings });
  assert.deepEqual([second.ran, second.cached, second.failed], [1, 2, 1], "successful outputs are cached, failures rerun");

  await writeFile(join(vault, "notes", "primes.md"), (await readFile(join(vault, "notes", "primes.md"), "utf8")).replace("range(2, 30)", "range(2, 12)"));
  const edited = await buildSite({ vault, out, run: true, settings });
  assert.equal(edited.cached, 1, "only the untouched block stays cached");
  assert.ok((await readFile(join(out, "notes", "primes.html"), "utf8")).includes("[2, 3, 5, 7, 11]"));
  await writeFile(join(vault, "notes", "primes.md"), (await readFile(join(vault, "notes", "primes.md"), "utf8")).replace("range(2, 12)", "range(2, 30)"));

  assert.equal(await snapshot(vault), before, "building never writes into the vault");
  for (const icon of [undefined, "lotus"]) {
    assert.ok(decodeURIComponent(faviconHref(icon, () => null) ?? "").includes("#8a5cf5"), "the default icon is the purple lotus");
  }
  console.log("site tests passed");
} finally {
  await rm(root, { recursive: true, force: true });
}
