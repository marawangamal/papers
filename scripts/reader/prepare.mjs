// Prepare the pinned upstream viewer without shipping Python or a conversion service.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { unzipSync } from "fflate";

const root = "public/reader";
const cache = ".cache/reader/assets";
const fonts =
  "https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl";
await mkdir(cache, { recursive: true });

async function download(url) {
  const path = join(cache, createHash("sha256").update(url).digest("hex"));
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(path, bytes);
  return bytes;
}

const archive = await download(
  "https://github.com/mozilla/pdf.js/releases/download/v6.5.438/pdfjs-6.5.438-dist.zip",
);
if (
  createHash("sha256").update(archive).digest("hex") !==
  "fcbe9ba21d9911843e3502adc178a7f549a524a4055f887bedc942e5490c6ba1"
) {
  throw new Error("Unexpected PDF.js archive");
}
const files = unzipSync(archive, {
  filter: ({ name }) => !/\/$|\.(map|pdf)$/.test(name),
});
function patch(file, before, after) {
  const text = Buffer.from(files[file]).toString();
  if (!text.includes(before))
    throw new Error(`PDF.js hook missing in ${file}: ${before}`);
  files[file] = Buffer.from(text.replace(before, after));
}

const web = "web/viewer.mjs";
const core = "build/pdf.mjs";
patch(
  "web/viewer.html",
  "</head>",
  '<link rel="stylesheet" href="../reader.css"><script src="../reader.js"></script></head>',
);
patch(
  web,
  "parent.document.dispatchEvent(event);",
  "document.dispatchEvent(event);",
);
patch(web, 'params.get("file") ?? AppOptions.get("defaultUrl")', '""');
// Ignore native file selection and drop events. Only reader.js opens documents.
patch(
  web,
  'eventBus.on("fileinputchange", onFileInputChange.bind(this), opts);',
  "",
);
patch(web, 'eventBus.on("openfile", onOpenFile.bind(this), opts);', "");
patch(
  web,
  "_getRenderingContext(canvas, transform, recordOperations, recordImages) {",
  `$&
    canvas.readerFamily = document.documentElement.dataset.readerFamily;`,
);
patch(
  web,
  "viewport: this.viewport,\n      annotationMode: this.#annotationMode,",
  `$&
      background: ({warm: "#f8f5ed", dim: "#282c34"})[document.documentElement.dataset.theme] ?? null,`,
);
patch(
  core,
  'this.ctx.fillStyle = background || "#ffffff";',
  `
    this.readerFamily = this.ctx.canvas.readerFamily;
    this.dimPaper = background === "#282c34";
    this.warmPaper = background === "#f8f5ed";
    $&`,
);
patch(
  core,
  "resetCtxToDefault(this.ctx);",
  `$&
    if (this.dimPaper) this.ctx.fillStyle = this.ctx.strokeStyle = "#d8dee9";`,
);
patch(
  core,
  "#transferColor(color) {",
  `$&
    if (this.dimPaper) {
      if (color === "#000000") return "#d8dee9";
      if (color === "#ffffff") return "#282c34";
      if (color === "#0000ff") return "#93bbff";
    }`,
);
patch(
  core,
  "if (current.textMatrix) {",
  `if (this.warmPaper && ctx.fillStyle === "#000000" && proseStyle(font.name)) {
      ctx.fillStyle = "#252521";
    }
    $&`,
);
patch(
  core,
  "if (font.isInvalidPDFjsFont) {",
  `if (this.readerFamily && simpleFillText && !vertical && this.contentVisible) {
      const advance = drawProse(ctx, current, glyphs, this.readerFamily, this.dependencyTracker, opIdx);
      if (advance !== null) {
        current.x += advance * textHScale;
        ctx.restore();
        this.compose();
        this.dependencyTracker?.recordShowTextOperation(opIdx);
        this.#endKnockoutElement(started);
        return;
      }
    }
    $&`,
);
files[core] = Buffer.concat([
  Buffer.from('import { drawProse, proseStyle } from "../substitute.mjs";\n'),
  files[core],
]);
for (const [name, bytes] of Object.entries(files)) {
  const target = join(root, name);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
}
const assets = {
  "AtkinsonHyperlegibleNext.ttf":
    "atkinsonhyperlegiblenext/AtkinsonHyperlegibleNext%5Bwght%5D.ttf",
  "AtkinsonHyperlegibleNext-Italic.ttf":
    "atkinsonhyperlegiblenext/AtkinsonHyperlegibleNext-Italic%5Bwght%5D.ttf",
  "OFL-next.txt": "atkinsonhyperlegiblenext/OFL.txt",
  "OFL.txt": "atkinsonhyperlegible/OFL.txt",
};
for (const face of ["Regular", "Italic", "Bold", "BoldItalic"]) {
  assets[`${face}.ttf`] =
    `atkinsonhyperlegible/AtkinsonHyperlegible-${face}.ttf`;
}
await Promise.all(
  Object.entries(assets).map(async ([name, path]) =>
    writeFile(join(root, name), await download(`${fonts}/${path}`)),
  ),
);
for (const name of ["reader.js", "reader.css", "substitute.mjs"]) {
  await copyFile(new URL(name, import.meta.url), join(root, name));
}
