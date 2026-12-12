import { existsSync } from "fs";
import { mkdir, readFile, writeFile } from "fs/promises";
import { dirname, join } from "path";
import type { lotusNoteInfo, lotusVaultHost } from "../vaultHost";

export function noteInfo(path: string, mtime: number): lotusNoteInfo {
  const name = path.split("/").pop() ?? path;
  return {
    path,
    name,
    basename: name.replace(/\.md$/i, ""),
    extension: "md",
    stat: { mtime },
  };
}

export function createDiskVaultHost(root: string, work: string, notes: readonly lotusNoteInfo[]): lotusVaultHost {
  const known = new Set(notes.map((note) => note.path));
  const source = (path: string) => join(root, path);
  const scratch = (path: string) => join(work, path);
  const locate = (path: string) => existsSync(scratch(path)) ? scratch(path) : source(path);
  return {
    configDir: ".obsidian",
    vaultBasePath: root,
    listNotes: () => [...notes],
    noteExists: (path) => known.has(path),
    readNote: async (path) => known.has(path) ? readFile(source(path), "utf8") : null,
    processNote: async () => undefined,
    writeNote: async () => undefined,
    readFrontmatter: () => undefined,
    processFrontmatter: async () => undefined,
    exists: async (path) => existsSync(scratch(path)) || existsSync(source(path)),
    read: async (path) => readFile(locate(path), "utf8"),
    write: async (path, content) => {
      await mkdir(dirname(scratch(path)), { recursive: true });
      await writeFile(scratch(path), content, "utf8");
    },
    mkdir: async (path) => {
      await mkdir(scratch(path), { recursive: true });
    },
  };
}
