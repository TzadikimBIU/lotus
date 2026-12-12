import { isRecord } from "../utils/record";
import type { lotusCodeBlock, lotusDisplayOutput, lotusHtmlExportGraphAssetMode, lotusRunArtifact, lotusStoredOutput } from "../types";

export const LOTUS_D3_MIME = "application/vnd.lotus.d3+json";
export const LOTUS_PLOTLY_MIME = "application/vnd.lotus.plotly+json";
export const PLOTLY_MIME = "application/vnd.plotly.v1+json";

export interface lotusExportNote {
  path: string;
  basename: string;
}

export type lotusMarkdownRenderer = (source: string) => string;

export const LOTUS_HTML_EXPORT_CSS = `
:root{color-scheme:light dark;font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.55;color:#1f2933;background:#f6f7f9}
body{margin:0}
main{box-sizing:border-box;width:min(100%,960px);margin:0 auto;padding:32px 20px 56px}
.lotus-export-header{margin:0 0 28px;padding-bottom:16px;border-bottom:1px solid #d8dde5}
.lotus-export-header h1{margin:0;font-size:1.8rem;line-height:1.2}
.lotus-export-header p{margin:6px 0 0;color:#657080;font-size:.9rem}
p{margin:0 0 1rem}
h1,h2,h3,h4,h5,h6{margin:1.35rem 0 .6rem;line-height:1.2}
ul{margin:.2rem 0 1rem;padding-left:1.35rem}
hr{border:0;border-top:1px solid #d8dde5;margin:1.5rem 0}
pre{overflow:auto;border-radius:8px;background:#101820;color:#eef4ff;padding:12px 14px;font-size:.88rem;line-height:1.45}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.lotus-export-code{margin:1rem 0}
.lotus-export-output{margin:1rem 0 1.5rem;padding:12px;border:1px solid #c8d8f0;border-radius:8px;background:#fff}
.lotus-export-output-meta{margin:0 0 .7rem;color:#526070;font-size:.82rem}
.lotus-export-stream{margin:.7rem 0}
.lotus-export-label{margin:.2rem 0 .35rem;color:#526070;font-size:.75rem;text-transform:uppercase;letter-spacing:.04em}
.lotus-export-display{margin:.8rem 0}
.lotus-export-html{width:100%;height:520px;border:1px solid #d8dde5;border-radius:8px;background:#fff}
.lotus-export-inline-graph{box-sizing:border-box;width:100%;border:1px solid #d8dde5;border-radius:8px;background:#fbfcfe;overflow:hidden}
.lotus-export-image{max-width:100%;height:auto;background:#fff}
.lotus-export-artifacts{display:grid;gap:.4rem;margin:.7rem 0}
.lotus-export-artifact{display:flex;justify-content:space-between;gap:1rem;padding:.55rem .65rem;border:1px solid #d8dde5;border-radius:8px;background:#f8fafc}
.lotus-export-artifact a{color:#1c64d1;text-decoration:none}
.lotus-export-artifact small{color:#657080}
@media (prefers-color-scheme:dark){:root{color:#e6edf5;background:#111418}.lotus-export-header{border-color:#30363f}.lotus-export-output{background:#171b21;border-color:#2b4a72}.lotus-export-artifact{background:#111820;border-color:#30363f}.lotus-export-header p,.lotus-export-output-meta,.lotus-export-label,.lotus-export-artifact small{color:#aab4c0}}
`.trim();

export function renderMarkdownFragment(source: string): string {
  const lines = source.split(/\r?\n/);
  const html: string[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${paragraph.join("<br>")}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      html.push(`<ul>${list.map((item) => `<li>${item}</li>`).join("")}</ul>`);
      list = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      html.push(`<h${heading[1].length}>${renderInlineMarkdown(heading[2])}</h${heading[1].length}>`);
      continue;
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushParagraph();
      flushList();
      html.push("<hr>");
      continue;
    }
    const bullet = trimmed.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      list.push(renderInlineMarkdown(bullet[1]));
      continue;
    }
    flushList();
    paragraph.push(renderInlineMarkdown(trimmed));
  }
  flushParagraph();
  flushList();
  return html.join("\n");
}

function renderInlineMarkdown(value: string): string {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function renderExportCodeBlock(block: lotusCodeBlock): string {
  const label = escapeHtml(block.sourceLanguage || block.language);
  return `<section class="lotus-export-code"><div class="lotus-export-label">${label}</div><pre><code>${escapeHtml(block.content)}</code></pre></section>`;
}

function renderExportOutput(output: lotusStoredOutput, graphAssetMode: lotusHtmlExportGraphAssetMode): string {
  const result = output.result;
  const parts = [
    `<div class="lotus-export-output-meta">${escapeHtml(result.runnerName)} · exit ${escapeHtml(String(result.exitCode ?? "?"))} · ${result.durationMs} ms · ${escapeHtml(result.finishedAt)}</div>`,
    result.stdout.trim() ? renderExportStream("stdout", result.stdout) : "",
    result.warning?.trim() ? renderExportStream("warning", result.warning) : "",
    result.stderr.trim() ? renderExportStream("stderr", result.stderr) : "",
    ...(result.displays ?? []).map((display) => renderExportDisplay(display, graphAssetMode)),
    result.artifacts?.length ? renderExportArtifacts(result.artifacts) : "",
  ].filter(Boolean);
  return `<section class="lotus-export-output">${parts.join("\n")}</section>`;
}

function renderExportStream(label: string, content: string): string {
  return `<div class="lotus-export-stream"><div class="lotus-export-label">${escapeHtml(label)}</div><pre><code>${escapeHtml(content)}</code></pre></div>`;
}

function renderExportHtmlFrame(label: string, html: string, height: number): string {
  return `<div class="lotus-export-display"><div class="lotus-export-label">${label}</div><iframe class="lotus-export-html" sandbox="allow-forms allow-popups allow-scripts" referrerpolicy="no-referrer" style="height:${Math.round(height)}px" srcdoc="${escapeAttribute(html)}"></iframe></div>`;
}

function renderPlotlyExportHtml(value: unknown, display: lotusDisplayOutput): string {
  const payload = serializeExportJson(value);
  const title = escapeHtml(display.title?.trim() || "Lotus Plotly display");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<script src="https://cdn.plot.ly/plotly-2.35.2.min.js"></script>
<style>
html,body{margin:0;width:100%;height:100%;background:#fbfcfe;color:#1f2937;font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#chart{box-sizing:border-box;width:100%;height:100%;min-height:320px;padding:8px 10px 6px 6px}
.fallback{display:none;margin:16px;padding:12px;border:1px solid #d8dde5;border-radius:6px;background:#f8fafc;color:#475569;font-size:14px}
</style>
</head>
<body>
<div id="chart" role="img" aria-label="${title}"></div>
<p id="fallback" class="fallback">Plotly could not load. The display data is still available in the exported HTML source.</p>
<script>
const figure = ${payload};
const data = Array.isArray(figure?.data) ? figure.data : Array.isArray(figure) ? figure : [];
const colorway = ["#344054", "#667085", "#0f766e", "#9a3412", "#7c3aed", "#475569"];
const styledData = data.map((trace, index) => {
  if (!trace || typeof trace !== "object") return trace;
  const color = colorway[index % colorway.length];
  return {
    ...trace,
    marker: { color, size: 6, ...(trace.marker || {}) },
    line: { color, width: 2, ...(trace.line || {}) }
  };
});
const figureLayout = figure && typeof figure === "object" && !Array.isArray(figure) ? figure.layout || {} : {};
const baseAxis = {
  automargin: true,
  showline: true,
  linecolor: "#d0d5dd",
  tickcolor: "#d0d5dd",
  tickfont: { color: "#667085", size: 11 },
  zeroline: false
};
const baseLayout = {
  paper_bgcolor: "#fbfcfe",
  plot_bgcolor: "#fbfcfe",
  colorway,
  margin: { l: 56, r: 28, t: 44, b: 52 },
  font: { family: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif", color: "#344054", size: 12 },
  title: { font: { size: 15, color: "#1f2937" }, x: 0.02, xanchor: "left" },
  xaxis: { ...baseAxis, showgrid: false },
  yaxis: { ...baseAxis, gridcolor: "#e5e7eb", gridwidth: 1 },
  hovermode: "x unified",
  hoverlabel: { bgcolor: "#111827", bordercolor: "#111827", font: { color: "#ffffff", size: 12 } },
  legend: { orientation: "h", y: 1.1, x: 0, font: { size: 11, color: "#475569" } }
};
const layout = {
  ...baseLayout,
  ...figureLayout,
  margin: { ...baseLayout.margin, ...(figureLayout.margin || {}) },
  font: { ...baseLayout.font, ...(figureLayout.font || {}) },
  title: { ...baseLayout.title, ...(figureLayout.title || {}) },
  xaxis: { ...baseLayout.xaxis, ...(figureLayout.xaxis || {}) },
  yaxis: { ...baseLayout.yaxis, ...(figureLayout.yaxis || {}) },
  legend: { ...baseLayout.legend, ...(figureLayout.legend || {}) }
};
const config = {
  responsive: true,
  displaylogo: false,
  modeBarButtonsToRemove: ["lasso2d", "select2d"],
  ...(figure && typeof figure === "object" && !Array.isArray(figure) ? figure.config || {} : {})
};
if (window.Plotly && data.length) {
  window.Plotly.newPlot("chart", styledData, layout, config);
} else {
  document.getElementById("chart").style.display = "none";
  document.getElementById("fallback").style.display = "block";
}
</script>
</body>
</html>`;
}

function renderD3ExportHtml(value: unknown, display: lotusDisplayOutput): string {
  const payload = serializeExportJson(value);
  const title = escapeHtml(display.title?.trim() || "Lotus D3 display");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<script src="https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"></script>
<style>
html,body{margin:0;width:100%;height:100%;background:#fbfcfe;color:#1f2937;font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#chart{box-sizing:border-box;width:100%;height:100%;min-height:320px;padding:14px 16px 10px}
.axis text{fill:#667085;font-size:11px}.axis path,.axis line{stroke:#d0d5dd}.axis .domain{stroke:#d0d5dd}.grid line{stroke:#e5e7eb}.grid .domain{display:none}.series{fill:none;stroke:#475569;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.dot{fill:#475569;stroke:#fbfcfe;stroke-width:2}.bar{fill:#475569}.fallback{display:none;margin:16px;padding:12px;border:1px solid #d8dde5;border-radius:6px;background:#f8fafc;color:#475569;font-size:14px}
</style>
</head>
<body>
<div id="chart" role="img" aria-label="${title}"></div>
<p id="fallback" class="fallback">D3 could not load. The display data is still available in the exported HTML source.</p>
<script>
const spec = ${payload};
function readNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
function readRows(spec) {
  return Array.isArray(spec?.data) ? spec.data : [];
}
function render() {
  if (!window.d3) {
    document.getElementById("fallback").style.display = "block";
    return;
  }
  const rows = readRows(spec);
  const kind = spec?.kind || "line";
  const xKey = spec?.xKey || "x";
  const yKey = spec?.yKey || "y";
  const labelKey = spec?.labelKey || "label";
  const valueKey = spec?.valueKey || "value";
  const color = spec?.color || "#475569";
  const root = d3.select("#chart");
  const rect = root.node().getBoundingClientRect();
  const width = Math.max(360, rect.width || 760);
  const height = Math.max(300, rect.height || 420);
  const margin = { top: 18, right: 24, bottom: 42, left: 54 };
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const svg = root.append("svg").attr("viewBox", [0, 0, width, height]).attr("width", "100%").attr("height", height);
  const plot = svg.append("g").attr("transform", "translate(" + margin.left + "," + margin.top + ")");
  if (kind === "bar") {
    const data = rows.map((row, index) => ({ label: String(row[labelKey] ?? row[xKey] ?? index + 1), value: readNumber(row[valueKey] ?? row[yKey], 0) }));
    const x = d3.scaleBand().domain(data.map((row) => row.label)).range([0, innerWidth]).padding(0.25);
    const y = d3.scaleLinear().domain([0, d3.max(data, (row) => row.value) || 1]).nice().range([innerHeight, 0]);
    plot.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-innerWidth).tickFormat(""));
    plot.append("g").attr("class", "axis").attr("transform", "translate(0," + innerHeight + ")").call(d3.axisBottom(x));
    plot.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5));
    plot.selectAll("rect").data(data).join("rect").attr("class", "bar").attr("x", (row) => x(row.label) || 0).attr("y", (row) => y(row.value)).attr("width", x.bandwidth()).attr("height", (row) => innerHeight - y(row.value)).attr("rx", 3).attr("fill", (row) => row.color || color);
    return;
  }
  const data = rows.map((row, index) => ({ x: readNumber(row[xKey], index), y: readNumber(row[yKey] ?? row[valueKey], 0) }));
  const x = d3.scaleLinear().domain(d3.extent(data, (row) => row.x)).nice().range([0, innerWidth]);
  const y = d3.scaleLinear().domain(d3.extent(data, (row) => row.y)).nice().range([innerHeight, 0]);
  plot.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-innerWidth).tickFormat(""));
  plot.append("g").attr("class", "axis").attr("transform", "translate(0," + innerHeight + ")").call(d3.axisBottom(x).ticks(6));
  plot.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5));
  if (kind !== "scatter") {
    plot.append("path").datum(data).attr("class", "series").attr("stroke", color).attr("d", d3.line().x((row) => x(row.x)).y((row) => y(row.y)));
  }
  plot.selectAll("circle").data(data).join("circle").attr("class", "dot").attr("fill", color).attr("cx", (row) => x(row.x)).attr("cy", (row) => y(row.y)).attr("r", 3.8);
}
render();
</script>
</body>
</html>`;
}

function renderExportInlineGraph(label: string, svg: string, height: number): string {
  return `<div class="lotus-export-display"><div class="lotus-export-label">${label}</div><div class="lotus-export-inline-graph" style="min-height:${Math.round(height)}px">${svg}</div></div>`;
}

function renderPlotlyExportSvg(value: unknown, display: lotusDisplayOutput): string {
  const figure = isRecord(value) ? value : {};
  const traces = Array.isArray(figure.data) ? figure.data.filter(isRecord) : Array.isArray(value) ? value.filter(isRecord) : [];
  if (!traces.length) {
    return renderExportGraphNoticeSvg(display.title ?? "Plotly Display", "No plottable traces were found.");
  }

  const series = traces
    .map((trace, index) => {
      const y = readNumberArray(trace.y);
      if (!y.length) {
        return null;
      }
      const xValues = readLabelArray(trace.x, y.length);
      return {
        name: readStringValue(trace.name) || `Series ${index + 1}`,
        xLabels: xValues,
        y,
        color: readTraceColor(trace, index),
      };
    })
    .filter((trace): trace is { name: string; xLabels: string[]; y: number[]; color: string } => Boolean(trace));

  if (!series.length) {
    return renderExportGraphNoticeSvg(display.title ?? "Plotly Display", "No numeric Y values were found.");
  }

  const labels = series[0].xLabels;
  return renderExportLineSvg({
    title: readPlotTitle(figure) || display.title || "Plotly Display",
    labels,
    series,
    yTitle: readAxisTitle(figure, "yaxis"),
  });
}

function renderD3ExportSvg(value: unknown, display: lotusDisplayOutput): string {
  if (!isRecord(value)) {
    return renderExportGraphNoticeSvg(display.title ?? "D3 Display", "The D3 payload was not an object.");
  }
  const rows = Array.isArray(value.data) ? value.data.filter(isRecord) : [];
  if (!rows.length) {
    return renderExportGraphNoticeSvg(display.title ?? "D3 Display", "No rows were found.");
  }
  const kind = readStringValue(value.kind) || "line";
  const xKey = readStringValue(value.xKey) || "x";
  const yKey = readStringValue(value.yKey) || "y";
  const labelKey = readStringValue(value.labelKey) || "label";
  const valueKey = readStringValue(value.valueKey) || "value";
  const color = readStringValue(value.color) || "#475569";

  if (kind === "bar") {
    return renderExportBarSvg({
      title: display.title || "D3 Display",
      bars: rows.map((row, index) => ({
        label: readLabelValue(row[labelKey]) || readLabelValue(row[xKey]) || String(index + 1),
        value: readExportNumber(row[valueKey] ?? row[yKey], 0),
        color: readStringValue(row.color) || color,
      })),
    });
  }

  const points = rows.map((row, index) => ({
    label: readLabelValue(row[labelKey]) || String(readExportNumber(row[xKey], index)),
    y: readExportNumber(row[yKey] ?? row[valueKey], 0),
  }));
  return renderExportLineSvg({
    title: display.title || "D3 Display",
    labels: points.map((point) => point.label),
    series: [{ name: display.title || "Value", xLabels: points.map((point) => point.label), y: points.map((point) => point.y), color }],
  });
}

const GV_FONT = "Times-Roman,'Times New Roman',Times,'Nimbus Roman',serif";
const GV_DASHES = ["", "7 4", "2 3", "9 3 2 3", "4 2", "1 2"];
const GV_SHAPES = ["ellipse", "box", "diamond", "triangle", "invtriangle", "doublecircle"];

function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const normalized = raw / magnitude;
  return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
}

function niceScale(values: number[], count: number): { min: number; max: number; ticks: number[]; decimals: number } {
  const low = Math.min(0, ...values);
  const high = Math.max(...values, low + 1);
  const step = niceStep(high - low, count);
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks: number[] = [];
  for (let tick = min; tick <= max + step / 2; tick += step) {
    ticks.push(Math.abs(tick) < step / 1e6 ? 0 : tick);
  }
  return { min, max, ticks, decimals: Math.max(0, -Math.floor(Math.log10(step))) };
}

function gvText(x: number, y: number, text: string, size: number, anchor = "middle", extra = ""): string {
  return `<text x="${roundSvg(x)}" y="${roundSvg(y)}" text-anchor="${anchor}" font-family="${GV_FONT}" font-size="${size}" fill="#000"${extra}>${escapeHtml(text)}</text>`;
}

function gvArrow(x: number, y: number, direction: "right" | "up"): string {
  const points = direction === "right"
    ? [[x, y], [x - 10, y - 3.5], [x - 10, y + 3.5]]
    : [[x, y], [x - 3.5, y + 10], [x + 3.5, y + 10]];
  return `<polygon points="${points.map(([px, py]) => `${roundSvg(px)},${roundSvg(py)}`).join(" ")}" fill="#000" stroke="#000"/>`;
}

function gvShape(shape: string, x: number, y: number, size: number): string {
  const s = size;
  const style = `fill="#fff" stroke="#000" stroke-width="1"`;
  switch (shape) {
    case "box":
      return `<rect x="${roundSvg(x - s)}" y="${roundSvg(y - s)}" width="${roundSvg(2 * s)}" height="${roundSvg(2 * s)}" ${style}/>`;
    case "diamond":
      return `<polygon points="${roundSvg(x)},${roundSvg(y - s * 1.3)} ${roundSvg(x + s * 1.3)},${roundSvg(y)} ${roundSvg(x)},${roundSvg(y + s * 1.3)} ${roundSvg(x - s * 1.3)},${roundSvg(y)}" ${style}/>`;
    case "triangle":
      return `<polygon points="${roundSvg(x)},${roundSvg(y - s * 1.3)} ${roundSvg(x + s * 1.2)},${roundSvg(y + s * 0.8)} ${roundSvg(x - s * 1.2)},${roundSvg(y + s * 0.8)}" ${style}/>`;
    case "invtriangle":
      return `<polygon points="${roundSvg(x)},${roundSvg(y + s * 1.3)} ${roundSvg(x + s * 1.2)},${roundSvg(y - s * 0.8)} ${roundSvg(x - s * 1.2)},${roundSvg(y - s * 0.8)}" ${style}/>`;
    case "doublecircle":
      return `<circle cx="${roundSvg(x)}" cy="${roundSvg(y)}" r="${roundSvg(s * 1.2)}" ${style}/><circle cx="${roundSvg(x)}" cy="${roundSvg(y)}" r="${roundSvg(s * 0.6)}" ${style}/>`;
    default:
      return `<ellipse cx="${roundSvg(x)}" cy="${roundSvg(y)}" rx="${roundSvg(s * 1.25)}" ry="${roundSvg(s)}" ${style}/>`;
  }
}

function gvFrame(width: number, height: number, title: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttribute(title)}" style="display:block;width:100%;height:auto;background:#fff">
<rect width="${width}" height="${height}" fill="#fff"/>
${gvText(width / 2, 30, title, 18)}
${body}
</svg>`;
}

function gvAxes(left: number, top: number, right: number, bottom: number, scale: { min: number; max: number; ticks: number[]; decimals: number }, yFor: (value: number) => number): string {
  const ticks = scale.ticks.map((tick) => {
    const y = yFor(tick);
    return `<line x1="${left - 6}" y1="${roundSvg(y)}" x2="${left}" y2="${roundSvg(y)}" stroke="#000"/>${tick !== scale.min ? `<line x1="${left}" y1="${roundSvg(y)}" x2="${right}" y2="${roundSvg(y)}" stroke="#000" stroke-opacity=".12" stroke-dasharray="1 4"/>` : ""}${gvText(left - 10, y + 4.5, tick.toFixed(scale.decimals), 13, "end")}`;
  }).join("");
  return `<g>${ticks}<line x1="${left}" y1="${bottom}" x2="${right + 14}" y2="${bottom}" stroke="#000"/>${gvArrow(right + 18, bottom, "right")}<line x1="${left}" y1="${bottom}" x2="${left}" y2="${top - 14}" stroke="#000"/>${gvArrow(left, top - 18, "up")}</g>`;
}

function renderExportLineSvg(spec: { title: string; labels: string[]; series: Array<{ name: string; xLabels: string[]; y: number[]; color: string }>; yTitle?: string }): string {
  const width = 920;
  const height = 416;
  const margin = { top: 70, right: spec.series.length > 1 ? 190 : 48, bottom: 40, left: 80 };
  const right = width - margin.right;
  const bottom = height - margin.bottom;
  const innerWidth = right - margin.left;
  const scale = niceScale(spec.series.flatMap((series) => series.y), 5);
  const yFor = (value: number) => bottom - ((value - scale.min) / (scale.max - scale.min || 1)) * (bottom - margin.top);
  const xFor = (index: number, count: number) => margin.left + 16 + (count <= 1 ? (innerWidth - 32) / 2 : (index / (count - 1)) * (innerWidth - 32));
  const longest = spec.series.reduce((count, series) => Math.max(count, series.y.length), 0);
  const labels = spec.labels.length ? spec.labels : Array.from({ length: longest }, (_, index) => String(index + 1));
  const labelStep = Math.max(1, Math.ceil(labels.length / 8));
  const xTicks = labels.map((label, index) => {
    if (index % labelStep !== 0 && index !== labels.length - 1) {
      return "";
    }
    const x = xFor(index, labels.length);
    return `<line x1="${roundSvg(x)}" y1="${bottom}" x2="${roundSvg(x)}" y2="${bottom + 6}" stroke="#000"/>${gvText(x, bottom + 22, label, 13)}`;
  }).join("");
  const paths = spec.series.map((series, index) => {
    const dash = GV_DASHES[index % GV_DASHES.length];
    const shape = GV_SHAPES[index % GV_SHAPES.length];
    const points = series.y.map((value, at) => [xFor(at, series.y.length), yFor(value)] as const);
    const path = points.map(([x, y], at) => `${at === 0 ? "M" : "L"}${roundSvg(x)},${roundSvg(y)}`).join(" ");
    return `<path d="${path}" fill="none" stroke="#000" stroke-width="1.3"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${points.map(([x, y]) => gvShape(shape, x, y, 4)).join("")}`;
  }).join("");
  const legend = spec.series.length > 1 ? (() => {
    const x = right + 40;
    const y = margin.top;
    const rows = spec.series.map((series, index) => {
      const dash = GV_DASHES[index % GV_DASHES.length];
      const rowY = y + 24 + index * 24;
      return `<line x1="${x + 12}" y1="${rowY}" x2="${x + 44}" y2="${rowY}" stroke="#000" stroke-width="1.3"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${gvShape(GV_SHAPES[index % GV_SHAPES.length], x + 28, rowY, 4)}${gvText(x + 54, rowY + 4.5, series.name, 13, "start")}`;
    }).join("");
    return `<rect x="${x}" y="${y}" width="140" height="${24 * spec.series.length + 12}" fill="#fff" stroke="#000"/>${rows}`;
  })() : "";
  const yTitle = spec.yTitle ? gvText(22, margin.top + (bottom - margin.top) / 2, spec.yTitle, 14, "middle", ` transform="rotate(-90 22 ${roundSvg(margin.top + (bottom - margin.top) / 2)})"`) : "";
  return gvFrame(width, height, spec.title, `${gvAxes(margin.left, margin.top, right, bottom, scale, yFor)}${xTicks}${yTitle}${paths}${legend}`);
}

function renderExportBarSvg(spec: { title: string; bars: Array<{ label: string; value: number; color: string }> }): string {
  const width = 920;
  const height = 416;
  const margin = { top: 70, right: 48, bottom: 40, left: 80 };
  const right = width - margin.right;
  const bottom = height - margin.bottom;
  const scale = niceScale(spec.bars.map((bar) => bar.value), 5);
  const yFor = (value: number) => bottom - ((value - scale.min) / (scale.max - scale.min || 1)) * (bottom - margin.top);
  const band = (right - margin.left - 16) / Math.max(1, spec.bars.length);
  const barWidth = Math.min(96, Math.max(14, band * 0.58));
  const bars = spec.bars.map((bar, index) => {
    const x = margin.left + 16 + index * band + (band - barWidth) / 2;
    const top = yFor(Math.max(bar.value, 0));
    const base = yFor(Math.min(bar.value, 0));
    return `<rect x="${roundSvg(x)}" y="${roundSvg(top)}" width="${roundSvg(barWidth)}" height="${roundSvg(Math.max(0.5, base - top))}" fill="#fff" stroke="#000" stroke-width="1.2"/>${gvText(x + barWidth / 2, top - 8, formatSvgTick(bar.value), 13)}<line x1="${roundSvg(x + barWidth / 2)}" y1="${bottom}" x2="${roundSvg(x + barWidth / 2)}" y2="${bottom + 6}" stroke="#000"/>${gvText(x + barWidth / 2, bottom + 22, bar.label, 13)}`;
  }).join("");
  return gvFrame(width, height, spec.title, `${gvAxes(margin.left, margin.top, right, bottom, scale, yFor)}${bars}`);
}

function renderExportGraphNoticeSvg(title: string, message: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 200" role="img" aria-label="${escapeAttribute(title)}" style="display:block;width:100%;height:auto;background:#fff">
<rect width="760" height="200" fill="#fff"/>
<ellipse cx="380" cy="100" rx="300" ry="62" fill="#fff" stroke="#000"/>
${gvText(380, 94, title, 18)}
${gvText(380, 120, message, 13)}
</svg>`;
}

function readNumberArray(value: unknown): number[] {
  return Array.isArray(value)
    ? value.map((item) => Number(item)).filter((item) => Number.isFinite(item))
    : [];
}

function readLabelArray(value: unknown, fallbackLength: number): string[] {
  if (Array.isArray(value) && value.length) {
    return value.map((item) => String(item));
  }
  return Array.from({ length: fallbackLength }, (_, index) => String(index + 1));
}

function readExportNumber(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function readStringValue(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function readLabelValue(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : readStringValue(value);
}

function readTraceColor(trace: Record<string, unknown>, index: number): string {
  const colorway = ["#344054", "#667085", "#0f766e", "#9a3412", "#7c3aed", "#475569"];
  const line = isRecord(trace.line) ? readStringValue(trace.line.color) : "";
  const marker = isRecord(trace.marker) ? readStringValue(trace.marker.color) : "";
  return line || marker || colorway[index % colorway.length];
}

function readPlotTitle(figure: Record<string, unknown>): string {
  const layout = isRecord(figure.layout) ? figure.layout : {};
  const title = layout.title;
  if (typeof title === "string") {
    return title;
  }
  return isRecord(title) ? readStringValue(title.text) : "";
}

function readAxisTitle(figure: Record<string, unknown>, axis: string): string {
  const layout = isRecord(figure.layout) ? figure.layout : {};
  const axisConfig = isRecord(layout[axis]) ? layout[axis] : {};
  const title = axisConfig.title;
  if (typeof title === "string") {
    return title;
  }
  return isRecord(title) ? readStringValue(title.text) : "";
}

function roundSvg(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2).replace(/\.?0+$/, "") : "0";
}

function formatSvgTick(value: number): string {
  if (Math.abs(value) >= 100) {
    return String(Math.round(value));
  }
  if (Math.abs(value) >= 10) {
    return value.toFixed(1).replace(/\.0$/, "");
  }
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function renderExportDisplay(display: lotusDisplayOutput, graphAssetMode: lotusHtmlExportGraphAssetMode): string {
  const selected = selectExportDisplayMime(display);
  if (!selected) {
    return "";
  }
  const label = escapeHtml(formatExportDisplayLabel(display, selected.mime));
  const metadata = readExportDisplayMetadata(display, selected.mime);
  const height = readExportPositiveNumber(metadata.height) ?? 520;
  if (selected.mime === LOTUS_PLOTLY_MIME || selected.mime === PLOTLY_MIME) {
    if (graphAssetMode === "self-contained") {
      return renderExportInlineGraph(label, renderPlotlyExportSvg(selected.value, display), height);
    }
    return renderExportHtmlFrame(label, renderPlotlyExportHtml(selected.value, display), height);
  }
  if (selected.mime === LOTUS_D3_MIME) {
    if (graphAssetMode === "self-contained") {
      return renderExportInlineGraph(label, renderD3ExportSvg(selected.value, display), height);
    }
    return renderExportHtmlFrame(label, renderD3ExportHtml(selected.value, display), height);
  }
  if (selected.mime === "text/html" && typeof selected.value === "string") {
    return renderExportHtmlFrame(label, selected.value, height);
  }
  if (selected.mime.startsWith("image/") && typeof selected.value === "string") {
    return `<div class="lotus-export-display"><div class="lotus-export-label">${label}</div><img class="lotus-export-image" alt="${escapeAttribute(display.title ?? "Lotus image display")}" src="${escapeAttribute(imageExportDataUrl(selected.mime, selected.value))}"></div>`;
  }
  const content = typeof selected.value === "string" ? selected.value : JSON.stringify(selected.value, null, 2);
  return `<div class="lotus-export-display"><div class="lotus-export-label">${label}</div><pre><code>${escapeHtml(content)}</code></pre></div>`;
}

function renderExportArtifacts(artifacts: readonly lotusRunArtifact[]): string {
  return `<div class="lotus-export-artifacts"><div class="lotus-export-label">artifacts</div>${artifacts.map((artifact) => {
    const href = `data:${artifact.mimeType || "application/octet-stream"};base64,${artifact.dataBase64}`;
    return `<div class="lotus-export-artifact"><a href="${escapeAttribute(href)}" download="${escapeAttribute(artifact.name)}" target="_blank" rel="noopener noreferrer">${escapeHtml(artifact.path || artifact.name)}</a><small>${escapeHtml(artifact.mimeType)} · ${artifact.size} bytes</small></div>`;
  }).join("")}</div>`;
}

function selectExportDisplayMime(display: lotusDisplayOutput): { mime: string; value: unknown } | null {
  for (const mime of [LOTUS_PLOTLY_MIME, PLOTLY_MIME, LOTUS_D3_MIME, "text/html", "image/svg+xml", "image/png", "image/jpeg", "image/gif", "text/markdown", "text/vnd.graphviz", "application/json", "text/plain"]) {
    if (display.data[mime] != null) {
      return { mime, value: display.data[mime] };
    }
  }
  const firstMime = Object.keys(display.data)[0];
  return firstMime ? { mime: firstMime, value: display.data[firstMime] } : null;
}

function formatExportDisplayLabel(display: lotusDisplayOutput, mime: string): string {
  return `${display.title?.trim() || display.role || "display"} · ${mime}`;
}

function readExportDisplayMetadata(display: lotusDisplayOutput, mime: string): Record<string, unknown> {
  const globalMetadata = isRecord(display.metadata) ? display.metadata : {};
  const mimeMetadata = isRecord(globalMetadata[mime]) ? globalMetadata[mime] : {};
  return { ...globalMetadata, ...mimeMetadata };
}

function readExportPositiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function serializeExportJson(value: unknown): string {
  return JSON.stringify(value ?? null)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function imageExportDataUrl(mime: string, value: string): string {
  if (value.startsWith("data:")) {
    return value;
  }
  if (mime === "image/svg+xml") {
    return `data:${mime};charset=utf-8,${encodeURIComponent(value)}`;
  }
  return `data:${mime};base64,${value.replace(/\s/g, "")}`;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/\n/g, "&#10;");
}

export function renderLotusNoteBody(outputs: ReadonlyMap<string, lotusStoredOutput>, graphAssetMode: lotusHtmlExportGraphAssetMode, source: string, blocks: lotusCodeBlock[], markdown: lotusMarkdownRenderer = renderMarkdownFragment): string {
  const lines = source.split(/\r?\n/);
  const pieces: string[] = [];
  let cursor = 0;
  for (const block of blocks) {
    if (block.startLine > cursor) {
      pieces.push(markdown(lines.slice(cursor, block.startLine).join("\n")));
    }
    pieces.push(renderExportCodeBlock(block));
    const output = outputs.get(block.id);
    if (output) {
      pieces.push(renderExportOutput(output, graphAssetMode));
    }
    cursor = block.endLine + 1;
  }
  if (cursor < lines.length) {
    pieces.push(markdown(lines.slice(cursor).join("\n")));
  }
  return pieces.filter((piece) => piece.trim()).join("\n");
}

export function renderLotusHtmlExport(outputs: ReadonlyMap<string, lotusStoredOutput>, graphAssetMode: lotusHtmlExportGraphAssetMode, file: lotusExportNote, source: string, blocks: lotusCodeBlock[]): string {
  return [
    "<!doctype html>",
    "<html>",
    "<head>",
    "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
    `<title>${escapeHtml(file.basename || file.path)}</title>`,
    `<style>${LOTUS_HTML_EXPORT_CSS}</style>`,
    "</head>",
    "<body>",
    "<main>",
    `<header class="lotus-export-header"><h1>${escapeHtml(file.basename || file.path)}</h1><p>${escapeHtml(file.path)}</p></header>`,
    renderLotusNoteBody(outputs, graphAssetMode, source, blocks),
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");
}
