// Builds printable shelf labels (3 × 3 cm, A4, 54 per page) for the products in the studio's Excel (sheet ΠΡΟΙΟΝΤΑ).
//
//   npx tsx prisma/product-labels.ts                 writes labels/product-labels.html
//   --file <path>                                    another workbook (default: excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm)
//   --out <path>                                     another output file
//   --vat                                            print the price with VAT (column ΣΥΝΟΛΟ) instead of ΛΙΑΝΙΚΗ
//   --active                                         skip products marked ΑΝΕΝΕΡΓΟ
//
// Turn the HTML into a PDF with:
//   google-chrome --headless --no-pdf-header-footer --print-to-pdf=labels/product-labels.pdf labels/product-labels.html
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { number as excelNumber, openWorkbook, readSheet, text } from "./excel";

const args = process.argv.slice(2);
const option = (name: string, fallback: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const FILE = option("--file", "excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm");
const OUT = option("--out", "labels/product-labels.html");
const WITH_VAT = args.includes("--vat");
const ACTIVE_ONLY = args.includes("--active");

const PER_PAGE = 54;

type Label = { name: string; group: string; dimensions: string; retail: number | null; wholesale: number | null };

// Rounded to one decimal: 104 -> "104", 160.56 -> "160,6"
function money(n: number): string {
  return String(Math.round(n * 10) / 10).replace(".", ",");
}

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Long product codes get a smaller font so they stay on at most two lines
function nameSize(name: string): number {
  const longestWord = Math.max(...name.split(/[\s-]+/).map((w) => w.length));
  if (longestWord > 17) return 5;
  if (longestWord > 13) return 6;
  if (name.length <= 10) return 9.5;
  if (name.length <= 13) return 8;
  if (name.length <= 24) return 7;
  return 6;
}

function labelHtml(l: Label): string {
  return `<div class="label">
  <div class="top">
    <div class="code">${l.wholesale === null ? "" : `ΞΔ20.${money(l.wholesale)}.15`}</div>
    <div class="name" style="font-size:${nameSize(l.name)}pt">${escape(l.name)}</div>
    <div class="dimensions">${escape(l.dimensions)}</div>
  </div>
  <div class="price">${l.retail === null ? "" : `${money(l.retail)} €`}</div>
</div>`;
}

async function main() {
  const wb = await openWorkbook(FILE);
  const rows = await readSheet(wb, "ΠΡΟΙΟΝΤΑ", ["ΠΡΟΙΟΝ", "ΛΙΑΝΙΚΗ"]);
  const warnings: string[] = [];

  const labels: Label[] = [];
  const skipped: string[] = [];
  for (const r of rows) {
    const name = text(r.get("ΠΡΟΙΟΝ"));
    if (!name) continue;
    if (ACTIVE_ONLY && ["ΑΝΕΝΕΡΓΟ", "0"].includes(text(r.get("ΕΝΕΡΓΟΣ")) ?? "")) continue;
    const warn = (m: string) => warnings.push(`${name} (γραμμή ${r.line}): ${m}`);
    const retail = excelNumber(r.get(WITH_VAT ? "ΣΥΝΟΛΟ" : "ΛΙΑΝΙΚΗ"), warn, "τιμή");
    const wholesale = excelNumber(r.get("ΧΟΝΔ"), warn, "ΧΟΝΔ");
    if (retail === null) warn("χωρίς τιμή λιανικής");
    if (wholesale === null) warn("χωρίς τιμή χονδρικής");
    const dims = [["Υ", "Y"], ["Μ", "Μ"], ["Π", "Π"]]
      .map(([letter, column]) => {
        const s = text(r.get(column))?.replace(/\s*cm$/i, "");
        const n = s ? excelNumber(s, warn, column) : null;
        return n === null ? null : `${letter} ${String(n).replace(".", ",")}`;
      })
      .filter(Boolean);
    // Nothing useful to print without a price or any dimension
    if (!retail || dims.length === 0) {
      skipped.push(name);
      continue;
    }
    labels.push({
      name,
      group: [text(r.get("ΚΑΤΗΓΟΡΙΑ")), text(r.get("ΕΙΔΟΣ"))].filter(Boolean).join(" · ") || "—",
      dimensions: dims.length ? `${dims.join(" × ")} cm` : "",
      retail,
      wholesale,
    });
  }

  // Same kind of object together, so a piece in hand is quick to find on the sheets
  labels.sort((a, b) => a.group.localeCompare(b.group, "el") || a.name.localeCompare(b.name, "el", { numeric: true }));

  const pages: string[] = [];
  for (let i = 0; i < labels.length; i += PER_PAGE) {
    const chunk = labels.slice(i, i + PER_PAGE);
    const groups = [...new Set(chunk.map((l) => l.group))].join("  |  ");
    pages.push(`<section class="page">
<header><span>${escape(groups)}</span><span>${i / PER_PAGE + 1} / ${Math.ceil(labels.length / PER_PAGE)}</span></header>
<div class="grid">
${chunk.map(labelHtml).join("\n")}
</div>
</section>`);
  }

  const html = `<!doctype html>
<html lang="el">
<head>
<meta charset="utf-8">
<title>Ετικέτες προϊόντων</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "DejaVu Sans", Arial, sans-serif; color: #000; }
  .page { width: 210mm; height: 297mm; padding: 8mm 15mm 0; page-break-after: always; overflow: hidden; }
  header { height: 6mm; display: flex; justify-content: space-between; gap: 6mm; font-size: 6pt; color: #666; white-space: nowrap; overflow: hidden; }
  .grid { display: grid; grid-template-columns: repeat(6, 30mm); grid-auto-rows: 30mm; }
  .label { border: 0.2mm dashed #999; margin: 0 -0.2mm -0.2mm 0; padding: 1.5mm 1.8mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
  .code { font-size: 4.5pt; white-space: nowrap; }
  .name { font-weight: bold; line-height: 1.1; text-align: right; margin-top: 1mm; overflow-wrap: anywhere; }
  .dimensions { font-size: 4.5pt; text-align: right; margin-top: 0.6mm; white-space: nowrap; }
  .price { font-weight: bold; font-size: 13pt; line-height: 1; white-space: nowrap; }
</style>
</head>
<body>
${pages.join("\n")}
</body>
</html>
`;

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, html);
  console.log(`${labels.length} ετικέτες, ${pages.length} σελίδες -> ${OUT}`);
  if (skipped.length) console.log(`\n${skipped.length} παραλείφθηκαν (χωρίς τιμή ή διαστάσεις):\n${skipped.join(", ")}`);
  if (warnings.length) console.log(`\n${warnings.length} προειδοποιήσεις:\n${warnings.join("\n")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
