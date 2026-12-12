import esbuild from "esbuild";
import { mkdir } from "fs/promises";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entry = process.argv[2] === "test" ? "sitetest" : "site";
const outDir = path.join(os.tmpdir(), "lotus-site");
const outfile = path.join(outDir, `${entry}.mjs`);

await mkdir(outDir, { recursive: true });
await esbuild.build({
  entryPoints: [path.join(rootDir, "scripts", `${entry}.ts`)],
  bundle: true,
  outfile,
  format: "esm",
  platform: "node",
  target: "es2022",
  legalComments: "none",
  logLevel: "silent",
  banner: { js: "import { createRequire as __lotusRequire } from 'module'; const require = __lotusRequire(import.meta.url);" },
});

await import(`file://${outfile}?${Date.now()}`);
