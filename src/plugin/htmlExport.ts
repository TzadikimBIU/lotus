import { Modal, Setting } from "obsidian";
import type { lotusCodeBlock, lotusHtmlExportGraphAssetMode, lotusStoredOutput } from "../engine/types";
import type lotusPlugin from "./main";

export { renderLotusHtmlExport } from "../engine/site/render";

export interface lotusHtmlExportSummary {
  path: string;
  resourceUrl: string;
  bytes: number;
  blocks: number;
  outputs: number;
  displays: number;
  artifacts: number;
  graphAssetMode: lotusHtmlExportGraphAssetMode;
}

export class lotusHtmlExportSummaryModal extends Modal {
  constructor(
    private readonly lotusPlugin: lotusPlugin,
    private readonly summary: lotusHtmlExportSummary,
  ) {
    super(lotusPlugin.app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Lotus HTML Export" });
    contentEl.createEl("p", { text: this.summary.path });

    const stats = contentEl.createEl("ul");
    stats.createEl("li", { text: `Size: ${formatByteSize(this.summary.bytes)}` });
    stats.createEl("li", { text: `Blocks: ${this.summary.blocks}` });
    stats.createEl("li", { text: `Outputs: ${this.summary.outputs}` });
    stats.createEl("li", { text: `Displays: ${this.summary.displays}` });
    stats.createEl("li", { text: `Artifacts: ${this.summary.artifacts}` });
    stats.createEl("li", { text: `Graph assets: ${formatHtmlExportGraphAssetMode(this.summary.graphAssetMode)}` });

    new Setting(contentEl)
      .addButton((button) =>
        button
          .setButtonText("Open")
          .setCta()
          .onClick(() => this.lotusPlugin.openHtmlExport(this.summary)),
      )
      .addButton((button) =>
        button
          .setButtonText("Copy Path")
          .onClick(() => {
            void this.lotusPlugin.copyHtmlExportPath(this.summary);
          }),
      )
      .addButton((button) =>
        button
          .setButtonText("Close")
          .onClick(() => this.close()),
      );
  }
}

function formatHtmlExportGraphAssetMode(mode: lotusHtmlExportGraphAssetMode): string {
  return mode === "self-contained" ? "Self-contained SVG" : "CDN libraries";
}

export function formatByteSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function createHtmlExportSummary(storedOutputs: ReadonlyMap<string, lotusStoredOutput>, resourceUrl: string, graphAssetMode: lotusHtmlExportGraphAssetMode, targetPath: string, html: string, blocks: lotusCodeBlock[]): lotusHtmlExportSummary {
  const outputs = blocks
    .map((block) => storedOutputs.get(block.id))
    .filter((output): output is lotusStoredOutput => Boolean(output));
  return {
    path: targetPath,
    resourceUrl: resourceUrl,
    bytes: new TextEncoder().encode(html).byteLength,
    blocks: blocks.length,
    outputs: outputs.length,
    displays: outputs.reduce((count, output) => count + (output.result.displays?.length ?? 0), 0),
    artifacts: outputs.reduce((count, output) => count + (output.result.artifacts?.length ?? 0), 0),
    graphAssetMode: graphAssetMode,
  };
}
