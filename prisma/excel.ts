// Cell cleaning shared by the Excel importers (prisma/import-*.ts).
// The studio's sheets use "x"/"Χ" for "nothing", mix Excel dates with "dd/mm/yyyy" text,
// write numbers as "170,00 €" and keep Windows line breaks as "_x000D_".
import ExcelJS from "exceljs";
import { dateKey } from "../src/lib/dates";

export type Warn = (message: string) => void;

const EMPTY_MARKERS = new Set(["x", "χ", "-", "—", "#ref!", "#n/a", "#αναφ!"]);

function raw(value: ExcelJS.CellValue): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return dateKey(value);
  if (typeof value === "object") {
    if ("text" in value) return String(value.text);
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("result" in value) return raw(value.result as ExcelJS.CellValue);
    if ("error" in value) return null;
    return null;
  }
  return String(value);
}

// Single-line text: whitespace collapsed, placeholders become null
export function text(value: ExcelJS.CellValue): string | null {
  const s = raw(value)?.replace(/_x000D_/g, " ").replace(/\s+/g, " ").trim();
  return !s || EMPTY_MARKERS.has(s.toLowerCase()) ? null : s;
}

// Multi-line text (notes, descriptions): keeps paragraphs
export function multiline(value: ExcelJS.CellValue): string | null {
  const s = raw(value)
    ?.replace(/_x000D_/g, "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return !s || EMPTY_MARKERS.has(s.toLowerCase()) ? null : s;
}

// Lowercase without accents and with final sigma folded, for matching names and answers
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/ς/g, "σ").replace(/\s+/g, " ").trim();
}

export function date(value: ExcelJS.CellValue, warn: Warn, column: string): Date | null {
  if (value instanceof Date) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const s = text(value);
  if (!s) return null;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Excel serial number stored as text
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
  warn(`μη αναγνωρίσιμη ημερομηνία στο ${column}: «${s}»`);
  return null;
}

// "170,00 €", "0,8", 12.5 -> number
export function number(value: ExcelJS.CellValue, warn: Warn, column: string): number | null {
  if (typeof value === "number") return value;
  const s = text(value);
  if (!s) return null;
  const cleaned = s.replace(/[€\s]/g, "").replace(/\.(?=\d{3}(,|$))/g, "").replace(",", ".");
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  warn(`μη αριθμητική τιμή στο ${column}: «${s}»`);
  return null;
}

const EMAIL_PATTERN = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;

// Cells sometimes hold stray spaces ("x@gmail .com") or two addresses ("a@x.gr;b@y.gr"): all valid ones are returned
export function emails(value: ExcelJS.CellValue, warn: Warn): string[] {
  const s = text(value)?.toLowerCase().replace(/mailto:/g, "").replace(/['"<>]/g, " ");
  if (!s) return [];
  const candidates = [...new Set(s.replace(/\s*([@.])\s*/g, "$1").split(/[;,\s]+/).filter(Boolean))];
  const valid = candidates.filter((c) => EMAIL_PATTERN.test(c));
  if (valid.length === 0) warn(`μη έγκυρο email «${s}»`);
  return valid;
}

export type Row = { line: number; get: (column: string) => ExcelJS.CellValue };

// Reads a sheet into rows whose cells are looked up by header name, so reordering columns in Excel is harmless
export async function readSheet(workbook: ExcelJS.Workbook, sheet: string, required: string[]): Promise<Row[]> {
  const ws = workbook.getWorksheet(sheet);
  if (!ws) throw new Error(`Sheet ${sheet} not found`);
  const columns = new Map<string, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const name = text(cell.value);
    if (name && !columns.has(name)) columns.set(name, col);
  });
  const missing = required.filter((c) => !columns.has(c));
  if (missing.length) throw new Error(`Missing columns in ${sheet}: ${missing.join(", ")}`);

  const rows: Row[] = [];
  ws.eachRow((row, line) => {
    if (line === 1) return;
    const get = (column: string) => {
      const col = columns.get(column);
      return col ? row.getCell(col).value : null;
    };
    if (required.some((c) => text(get(c)))) rows.push({ line, get });
  });
  return rows;
}

export async function openWorkbook(file: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb;
}
