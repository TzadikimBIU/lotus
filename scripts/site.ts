import { load as parseYaml } from "js-yaml";
import { setFrontmatterYamlParser } from "../src/engine/reproducibility";
import { buildSite } from "../src/engine/site/build";
import type { lotusHtmlExportGraphAssetMode } from "../src/engine/types";

setFrontmatterYamlParser((input) => parseYaml(input));

const usage = "usage: npm run site -- build <vault> [-o <out>] [--run] [--force] [--strict] [--quiet] [--title <name>] [--config <site.json>] [--cdn]";

const args = process.argv.slice(2);
const [command, vault] = args;
if (command !== "build" || !vault || vault.startsWith("-")) {
  console.error(usage);
  process.exit(2);
}
const flag = (name: string) => args.includes(name);
const value = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const out = value("-o") ?? value("--out") ?? "site";
const graphAssetMode: lotusHtmlExportGraphAssetMode = flag("--cdn") ? "cdn" : "self-contained";
const started = Date.now();
const report = await buildSite({
  vault,
  out,
  title: value("--title"),
  run: flag("--run"),
  force: flag("--force"),
  graphAssetMode,
  config: value("--config"),
  log: flag("--quiet") ? undefined : (message) => console.log(message),
});
console.log(`${report.pages} pages, ${report.assets} assets, ${report.blocks} blocks: ${report.ran} ran, ${report.cached} cached, ${report.skipped} skipped, ${report.failed} failed in ${Date.now() - started} ms -> ${out}`);
for (const failure of report.failures) {
  console.log(`  failed ${failure}`);
}
if (!flag("--run") && report.skipped) {
  console.log("blocks were not executed, pass --run to execute them");
}
process.exitCode = report.failures.length && flag("--strict") ? 1 : 0;
