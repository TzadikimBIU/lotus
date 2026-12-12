import { existsSync } from "fs";
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "fs/promises";
import { dirname, join, relative, resolve, sep } from "path";
import { DEFAULT_SETTINGS } from "../defaultSettings";
import { lotusEventLog } from "../eventLog";
import { lotusContainerRunner } from "../execution/containerRunner";
import { lotusLogger } from "../logging";
import { parseMarkdownCodeBlocks } from "../parser";
import { readNoteFrontmatter } from "../reproducibility";
import { lotusReproducibilityService } from "../reproducibilityService";
import { lotusRunCoordinator } from "../runCoordinator";
import { createBuiltInRunners } from "../runners/builtIn";
import { CustomLanguageRunner } from "../runners/custom";
import { lotusRunnerRegistry } from "../runners/registry";
import { normalizeSettings, readStoredSettings } from "../settingsNormalize";
import type { lotusCodeBlock, lotusHtmlExportGraphAssetMode, lotusPluginSettings, lotusStoredOutput } from "../types";
import type { lotusNoteInfo } from "../vaultHost";
import { createDiskVaultHost, noteInfo } from "./disk";
import { LOTUS_SITE_CSS, relativeHref, renderSitePage, type lotusSitePage } from "./layout";
import { blankFrontmatter, blankManagedOutput, createSiteMarkdown, readWikilinks } from "./markdown";
import { escapeHtml, renderLotusNoteBody } from "./render";
import { faviconHref, readNoteStyle, readSiteConfig, renderThemeCss, type lotusNoteStyle, type lotusSiteConfig } from "./theme";

export interface lotusSiteOptions {
  vault: string;
  out: string;
  title?: string;
  run: boolean;
  force?: boolean;
  graphAssetMode?: lotusHtmlExportGraphAssetMode;
  settings?: Partial<lotusPluginSettings>;
  config?: string;
  log?: (message: string) => void;
}

export interface lotusSiteReport {
  pages: number;
  assets: number;
  blocks: number;
  ran: number;
  cached: number;
  failed: number;
  skipped: number;
  failures: string[];
}

interface note {
  info: lotusNoteInfo;
  source: string;
  blocks: lotusCodeBlock[];
  page: lotusSitePage;
  style: lotusNoteStyle;
}

const CACHE_VERSION = 1;
const SKIP = new Set([".obsidian", ".git", ".trash", ".lotus", "node_modules"]);

async function walk(root: string, skip: string): Promise<string[]> {
  const found: string[] = [];
  const visit = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.name.startsWith(".") || SKIP.has(entry.name) || resolve(full) === skip) {
        continue;
      }
      if (entry.isDirectory()) {
        await visit(full);
      } else if (entry.isFile()) {
        found.push(relative(root, full).split(sep).join("/"));
      }
    }
  };
  await visit(root);
  return found.sort();
}

function pageHref(path: string): string {
  return path.replace(/\.md$/i, "").split("/").map((part) => part.trim().replace(/\s+/g, "-")).join("/") + ".html";
}

function loadSettings(vault: string, overrides: Partial<lotusPluginSettings>): Promise<lotusPluginSettings> {
  const stored = join(vault, ".obsidian", "plugins", "lotus", "data.json");
  return (existsSync(stored) ? readFile(stored, "utf8").then((text) => JSON.parse(text) as unknown) : Promise.resolve({}))
    .then((data) => {
      const settings: lotusPluginSettings = { ...DEFAULT_SETTINGS, ...readStoredSettings(data), ...overrides };
      normalizeSettings(settings);
      return settings;
    });
}

async function readCache(path: string): Promise<Map<string, lotusStoredOutput>> {
  if (!existsSync(path)) {
    return new Map();
  }
  try {
    const parsed = JSON.parse(await readFile(path, "utf8")) as { version?: number; outputs?: Record<string, lotusStoredOutput> };
    return parsed.version === CACHE_VERSION && parsed.outputs ? new Map(Object.entries(parsed.outputs)) : new Map();
  } catch {
    return new Map();
  }
}

async function loadSiteConfig(vault: string, path: string | undefined): Promise<lotusSiteConfig> {
  const target = path ? resolve(path) : join(vault, ".lotus", "site.json");
  if (!existsSync(target)) {
    if (path) {
      throw new Error(`Site config not found: ${path}`);
    }
    return readSiteConfig({});
  }
  return readSiteConfig(JSON.parse(await readFile(target, "utf8")) as unknown);
}

function firstHeading(source: string): string | undefined {
  return source.match(/^#\s+(.+)$/m)?.[1].trim();
}

export async function buildSite(options: lotusSiteOptions): Promise<lotusSiteReport> {
  const vault = resolve(options.vault);
  const out = resolve(options.out);
  const state = join(out, ".lotus");
  const work = join(state, "work");
  const cachePath = join(state, "cache.json");
  const log = options.log ?? (() => undefined);
  const graphAssetMode = options.graphAssetMode ?? "self-contained";
  const report: lotusSiteReport = { pages: 0, assets: 0, blocks: 0, ran: 0, cached: 0, failed: 0, skipped: 0, failures: [] };

  const settings = await loadSettings(vault, {
    ...options.settings,
    enableLocalExecution: options.run,
    hasAcknowledgedExecutionRisk: options.run,
    writeOutputToNote: false,
    loggingEnabled: false,
    hashCodeBlocks: false,
  });

  const files = await walk(vault, out);
  const notePaths = files.filter((path) => /\.md$/i.test(path));
  const assetPaths = files.filter((path) => !/\.md$/i.test(path));
  const infos = await Promise.all(notePaths.map(async (path) => noteInfo(path, (await stat(join(vault, path))).mtimeMs)));

  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  const host = createDiskVaultHost(vault, work, infos);
  const runtime = {
    vault: host,
    getSettings: () => settings,
    notify: () => undefined,
    ensureExecutionEnabled: async () => options.run,
    onOutputChanged: () => undefined,
    onRunStateChanged: () => undefined,
    currentNotePath: () => null,
  };
  const events = new lotusEventLog(new lotusLogger({
    vaultName: "lotus-site",
    configDir: ".obsidian",
    vaultBasePath: vault,
    exists: (path) => host.exists(path),
    read: (path) => host.read(path),
    append: async (path, content) => host.write(path, ((await host.exists(path)) ? await host.read(path) : "") + content),
    write: (path, content) => host.write(path, content),
    mkdir: (path) => host.mkdir(path),
    postJson: async () => undefined,
  }, () => settings), host);
  const registry = new lotusRunnerRegistry([...createBuiltInRunners(), new CustomLanguageRunner()]);
  const containers = new lotusContainerRunner({ containersPath: join(work, "containers") });
  const runs = new lotusRunCoordinator(runtime, registry, containers, events, new lotusReproducibilityService(runtime, events));

  const notes: note[] = [];
  for (const info of infos) {
    const source = await readFile(join(vault, info.path), "utf8");
    const blocks = parseMarkdownCodeBlocks(info.path, source, settings);
    const style = readNoteStyle(readNoteFrontmatter(source));
    const title = style.title ?? firstHeading(blankFrontmatter(source)) ?? info.basename;
    notes.push({ info, source, blocks, style, page: { path: info.path, href: pageHref(info.path), title } });
  }
  const index = notes.find((entry) => /^(index|readme|home)\.md$/i.test(entry.info.path));
  if (index) {
    index.page.href = "index.html";
  }

  const byName = new Map<string, note>();
  for (const entry of notes) {
    const keys = [entry.info.basename, entry.info.path, entry.info.path.replace(/\.md$/i, "")];
    for (const key of keys) {
      if (!byName.has(key.toLowerCase())) {
        byName.set(key.toLowerCase(), entry);
      }
    }
  }
  const assetByName = new Map<string, string>();
  for (const path of assetPaths) {
    for (const key of [path, path.split("/").pop() ?? path]) {
      if (!assetByName.has(key.toLowerCase())) {
        assetByName.set(key.toLowerCase(), path);
      }
    }
  }
  const backlinks = new Map<note, Set<note>>();
  for (const entry of notes) {
    for (const target of readWikilinks(entry.source)) {
      const linked = byName.get(target.toLowerCase());
      if (linked && linked !== entry) {
        backlinks.set(linked, (backlinks.get(linked) ?? new Set()).add(entry));
      }
    }
  }

  const cache = options.force ? new Map<string, lotusStoredOutput>() : await readCache(cachePath);
  const outputs = new Map<string, lotusStoredOutput>();
  for (const entry of notes) {
    for (const block of entry.blocks) {
      report.blocks += 1;
      const label = `${entry.info.path}#${block.ordinal} (${block.sourceLanguage || block.language})`;
      const hit = cache.get(block.id);
      if (hit && (hit.result.success || !options.run)) {
        outputs.set(block.id, hit);
        report.cached += 1;
        continue;
      }
      if (!options.run) {
        report.skipped += 1;
        continue;
      }
      log(`run ${label}`);
      const output = await runs.runBlock(entry.info, block).catch((error: unknown) => {
        report.failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      });
      if (!output) {
        report.skipped += 1;
        continue;
      }
      outputs.set(block.id, output);
      report.ran += 1;
      if (!output.result.success) {
        report.failed += 1;
        report.failures.push(`${label}: ${output.result.stderr.trim().split("\n")[0] ?? "failed"}`);
      }
    }
  }

  await mkdir(out, { recursive: true });
  const pages = notes.map((entry) => entry.page);
  const used = new Set<string>();
  const built = new Date().toISOString().slice(0, 10);
  const config = await loadSiteConfig(vault, options.config);
  const site = options.title ?? config.title ?? (vault.split(sep).pop() || "lotus");
  const vaultFile = (path: string): string | null => {
    const clean = path.replace(/^\.\//, "");
    if (!clean || clean.startsWith("/") || clean.split("/").includes("..") || !existsSync(join(vault, clean))) {
      return null;
    }
    used.add(clean);
    return clean;
  };
  const from = (href: string) => (path: string) => {
    const found = vaultFile(path);
    return found ? relativeHref(href, found) : null;
  };
  const stylesheets = config.css && vaultFile(config.css) ? [config.css.replace(/^\.\//, "")] : [];
  for (const entry of notes) {
    const markdown = createSiteMarkdown({
      page: (target) => {
        const linked = byName.get(target.toLowerCase());
        return linked ? relativeHref(entry.page.href, linked.page.href) : null;
      },
      asset: (target) => {
        const path = assetByName.get(target.toLowerCase());
        if (!path) {
          return null;
        }
        used.add(path);
        return relativeHref(entry.page.href, path);
      },
    });
    const source = blankManagedOutput(blankFrontmatter(entry.source));
    const heading = firstHeading(source) ? "" : `<h1>${escapeHtml(entry.page.title)}</h1>\n`;
    const body = heading + renderLotusNoteBody(outputs, graphAssetMode, source, entry.blocks, markdown);
    const linkedFrom = [...(backlinks.get(entry) ?? [])].map((other) => other.page).sort((a, b) => a.title.localeCompare(b.title));
    const target = join(out, entry.page.href);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, renderSitePage({
      site,
      page: entry.page,
      pages,
      backlinks: linkedFrom,
      body,
      built,
      stylesheets,
      icon: faviconHref(entry.style.icon ?? config.icon, from(entry.page.href)),
      siteIcon: faviconHref(config.icon, from(entry.page.href)),
      head: renderThemeCss(entry.style.theme, from(entry.page.href)),
      classes: entry.style.classes,
    }), "utf8");
    report.pages += 1;
  }
  if (!index) {
    const page = { path: "index.md", href: "index.html", title: site };
    const list = [...pages].sort((a, b) => a.path.localeCompare(b.path))
      .map((entry) => `<li><a href="${escapeHtml(entry.href)}">${escapeHtml(entry.title)}</a> <small>${escapeHtml(entry.path)}</small></li>`).join("");
    const icon = faviconHref(config.icon, from("index.html"));
    await writeFile(join(out, "index.html"), renderSitePage({ site, page, pages, backlinks: [], body: `<h1>${escapeHtml(site)}</h1><ul>${list}</ul>`, built, stylesheets, icon, siteIcon: icon }), "utf8");
    report.pages += 1;
  }
  await writeFile(join(out, "lotus.css"), `${[LOTUS_SITE_CSS, renderThemeCss(config.theme, from("lotus.css"))].filter(Boolean).join("\n")}\n`, "utf8");
  for (const path of [...used].sort()) {
    await mkdir(dirname(join(out, path)), { recursive: true });
    await copyFile(join(vault, path), join(out, path));
    report.assets += 1;
  }
  await mkdir(state, { recursive: true });
  await writeFile(cachePath, JSON.stringify({ version: CACHE_VERSION, outputs: Object.fromEntries(outputs) }), "utf8");
  await rm(work, { recursive: true, force: true });
  return report;
}
