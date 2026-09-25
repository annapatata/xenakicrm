// Imports products, buyers and orders from the studio's Excel
// (sheets ΠΡΟΙΟΝΤΑ, ΠΕΛΑΤΕΣ, ΠΑΡΑΓΓΕΛΙΕΣ_ΠΕΛΑΤΩΝ, ΠΑΡΑΓΓΕΛΙΕΣ_ΠΡΟΙΟΝΤΩΝ).
//
//   npx tsx prisma/import-sales.ts            dry run: prints what would happen + data problems
//   npx tsx prisma/import-sales.ts --apply    writes to the database
//   --file <path>                              another workbook (default: excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm)
//
// Safe to re-run: products (by code), buyers (by name) and orders (by number) that already
// exist are skipped, so edits made in the CRM are never overwritten.
// Order totals are recomputed from the order lines (the header sheet has a few typos) and the
// differences are reported. Stock is not imported: the sheet has no real counts yet.
import "dotenv/config";
import type ExcelJS from "exceljs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import type { OrderStatus, SaleType } from "../src/generated/prisma/enums";
import { dateKey } from "../src/lib/dates";
import { DEFAULT_VAT_RATE, depositCents, orderTotalsCents, toCents } from "../src/lib/orders";
import {
  date as excelDate,
  emails,
  fold,
  multiline,
  number as excelNumber,
  openWorkbook,
  readSheet,
  text,
  type Row,
} from "./excel";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const FILE = args.includes("--file") ? args[args.indexOf("--file") + 1] : "excels/ΒΑΣΗ_ΔΕΔΟΜΕΝΩΝ_ΑΡΧΕΙΟ.xlsm";
const DEPOSIT_PERCENT = 40;

const problems: string[] = [];
const warnFor = (who: string) => (message: string) => problems.push(`${who}: ${message}`);

const int = (v: number | null) => (v === null ? null : Math.round(v));

// Dimensions are sometimes typed with a unit ("28 cm"); ranges like "4-6" are reported and left empty
function dimension(value: ExcelJS.CellValue, warn: (m: string) => void, column: string): number | null {
  const s = text(value)?.replace(/\s*cm$/i, "");
  return s ? excelNumber(s, warn, column) : null;
}

// ---------------------------------------------------------------------------
// Products (ΠΡΟΙΟΝΤΑ)
// ---------------------------------------------------------------------------

function planProduct(r: Row): Prisma.ProductCreateInput | null {
  const sku = text(r.get("ΠΡΟΙΟΝ"));
  if (!sku) return null;
  const warn = warnFor(`Προϊόν ${sku} (γραμμή ${r.line})`);
  const retail = excelNumber(r.get("ΛΙΑΝΙΚΗ"), warn, "ΛΙΑΝΙΚΗ");
  if (retail === null) warn("χωρίς τιμή λιανικής: μπήκε 0 και ανενεργό");
  const status = text(r.get("ΕΝΕΡΓΟΣ"));
  const pack = ["Υ_ΣΥΣΚΕΥΑΣΙΑΣ", "Μ_ΣΥΣΚΕΥΑΣΙΑΣ", "Π_ΣΥΣΚΕΥΑΣΙΑΣ"].map((c) => excelNumber(r.get(c), warn, c));
  const story = multiline(r.get("STORY_TELLING"));
  const weight = excelNumber(r.get("ΓΡΑΜΜΑΡΙΑ"), warn, "ΓΡΑΜΜΑΡΙΑ") ?? int(Number(text(r.get("ΒΑΡΟΣ"))?.replace(/\D/g, "")) || null);

  return {
    sku,
    name: sku,
    description: multiline(r.get("Περιγραφή")),
    category: text(r.get("ΚΑΤΗΓΟΡΙΑ")),
    type: text(r.get("ΕΙΔΟΣ")),
    series: text(r.get("ΣΕΙΡΑ")),
    retailPrice: retail ?? 0,
    wholesalePrice: excelNumber(r.get("ΧΟΝΔ"), warn, "ΧΟΝΔ"),
    heightCm: dimension(r.get("Y"), warn, "Y (ύψος)"),
    widthCm: dimension(r.get("Μ"), warn, "Μ (μήκος)"),
    depthCm: dimension(r.get("Π"), warn, "Π (πλάτος)"),
    weightGrams: int(weight),
    finish: text(r.get("ΓΥΑΛΩΣΗ")),
    color: text(r.get("ΧΡΩΜΑ")),
    technique: text(r.get("ΤΕΧΝΙΚΗ")),
    clay: text(r.get("ΠΗΛΟΣ")),
    firingTemp: int(excelNumber(r.get("ΨΗΣΙΜΟ"), warn, "ΨΗΣΙΜΟ")),
    catalogRef: text(r.get("ΚΑΤΑΛΟΓΟΣ")),
    packaging: pack.some((v) => v !== null) ? `${pack.map((v) => v ?? "—").join(" × ")} cm` : null,
    story: story && story !== "ΤΕΣΤ" ? story : null,
    // "ΑΝΕΝΕΡΓΟ" (not in the current catalog); a few rows hold 0/1 or order statuses by mistake
    active: retail !== null && status !== "ΑΝΕΝΕΡΓΟ" && status !== "0",
  };
}

// ---------------------------------------------------------------------------
// Buyers (ΠΕΛΑΤΕΣ)
// ---------------------------------------------------------------------------

// Word order and accents don't matter: "ΜΑΡΙΑ ΠΟΛΥΜΗΛΗ" = "Πολυμήλη Μαρία"
export function buyerKey(name: string): string {
  return fold(name).split(" ").sort().join(" ");
}

const SALE_TYPES: Record<string, SaleType> = { ΧΟΝΔΡΙΚΗ: "WHOLESALE", ΛΙΑΝΙΚΗ: "RETAIL", "ΧΟΝΔΡΙΚΗ ΛΙΑΝΙΚΗ": "WHOLESALE" };
const COUNTRIES: Record<string, string> = { GREECE: "ΕΛΛΑΔΑ", "ΕΛΛΑΔΑ (GR)": "ΕΛΛΑΔΑ", ΚΥΠΡΟΣ: "CYPRUS" };
// Placeholder values seen in name/contact columns
const JUNK = new Set(["xenakiceramic art&design studio", "αποστολη καταλογου - εμαιl", "αποστολη καταλογου - email"]);

function clean(value: string | null): string | null {
  return value && !JUNK.has(fold(value)) ? value : null;
}

function planBuyer(r: Row): Prisma.BuyerCreateInput | null {
  const name = text(r.get("LOGO/ONOMA"));
  if (!name) return null;
  const warn = warnFor(`Πελάτης «${name}» (γραμμή ${r.line})`);
  const notes: string[] = [];

  const kind = text(r.get("ΕΙΔΟΣ ΥΠΗΡΕΣΙΑΣ"));
  if (kind === "ΧΟΝΔΡΙΚΗ ΛΙΑΝΙΚΗ") notes.push("Χονδρική και λιανική.");
  let businessType = text(r.get("ΕΙΔΟΣ ΠΕΛΑΤΗ"));
  if (kind === "ΔΗΜΟΣΙΟ") businessType ??= "ΔΗΜΟΣΙΟ";

  const mails = [...emails(r.get("MAIL"), warn), ...emails(r.get("MAIL 2"), warn)];
  const uniqueMails = [...new Set(mails)];

  // A catalog note was typed into the phone column on some rows
  let phone = text(r.get("ΤΗΛΕΦΩΝΟ"));
  if (phone && !/\d{5}/.test(phone)) {
    notes.push(phone);
    phone = null;
  }
  let zip = text(r.get("Τ.Κ."));
  let country = text(r.get("ΧΩΡΑ"));
  if (country && /^\d{5}$/.test(country)) {
    zip ??= country;
    country = null;
  }
  country = country ? (COUNTRIES[country] ?? country) : null;
  let vatNumber = text(r.get("ΑΦΜ"));
  if (vatNumber && /^\d{8}$/.test(vatNumber)) vatNumber = `0${vatNumber}`;

  const eInvoice = multiline(r.get("Ε_ΤΙΜΟΛΟΓΙΟ"));
  if (eInvoice && eInvoice.length > 20) notes.push(`Στοιχεία e-τιμολογίου:\n${eInvoice}`);
  const remarks = multiline(r.get("ΣΗΜΕΙΩΣΕΙΣ"));
  if (remarks) notes.push(remarks);

  return {
    name,
    legacyKey: buyerKey(name),
    companyName: clean(text(r.get("ΕΠΩΝΥΜΙΑ ΕΠΙΧΕΙΡΗΣΗΣ"))),
    contactPerson: clean(text(r.get("ΥΠΕΥΘΥΝΟΣ ΕΠΙΚΟΙΝΩΝΙΑΣ"))),
    saleType: kind ? (SALE_TYPES[kind] ?? null) : null,
    businessType,
    category: text(r.get("ΚΑΤΗΓΟΡΙΑ")),
    purpose: text(r.get("ΣΚΟΠΟΣ ΔΙΑΚΙΝΗΣΗΣ")),
    occupation: text(r.get("ΙΔΙΟΤΗΤΑ")),
    source: text(r.get("ΠΗΓΗ ΓΝΩΡΙΜΙΑΣ")),
    email: uniqueMails[0] ?? null,
    email2: uniqueMails[1] ?? null,
    phone,
    phone2: text(r.get("ΤΗΛΕΦΩΝΟ 2")),
    address: text(r.get("ΔΙΕΥΘΥΝΣΗ")),
    city: text(r.get("ΠΟΛΗ")),
    zipCode: zip,
    country,
    vatNumber,
    taxOffice: text(r.get("Δ.Ο.Υ.")),
    vatRate: text(r.get("ΦΠΑ")) === "0" ? 0 : DEFAULT_VAT_RATE,
    shippingInfo: multiline(r.get("ΣΤΟΙΧΕΙΑ ΜΕΤΑΦΟΡΙΚΗΣ")),
    notes: notes.length ? notes.join("\n\n") : null,
  };
}

// ---------------------------------------------------------------------------
// Orders (ΠΑΡΑΓΓΕΛΙΕΣ_ΠΕΛΑΤΩΝ = headers, ΠΑΡΑΓΓΕΛΙΕΣ_ΠΡΟΙΟΝΤΩΝ = lines)
// ---------------------------------------------------------------------------

// The sheet mixes progress and payment in one status column; "saved as" tells quotes apart
function orderStatus(state: string | null, savedAs: string | null): OrderStatus {
  const s = state ?? "";
  if (savedAs === "ΑΚΥΡΟ" || /ΑΚΥΡ|ΑΚΘΡ/.test(s)) return "CANCELLED";
  if (s.startsWith("ΕΣΤΑΛΗ")) return "SHIPPED";
  if (s.startsWith("ΕΤΟΙΜΗ")) return "READY";
  if (savedAs === "ΠΡΟΣΦΟΡΑ" || s.startsWith("ΠΡΟΣΦΟΡΑ")) return "QUOTE";
  return "CONFIRMED";
}

type OrderPlan = {
  number: string;
  buyerName: string;
  data: Omit<Prisma.OrderUncheckedCreateInput, "buyerId" | "items" | "payments">;
  items: Omit<Prisma.OrderItemUncheckedCreateInput, "orderId">[];
  payments: Omit<Prisma.OrderPaymentUncheckedCreateInput, "orderId">[];
};

function planOrder(
  number: string,
  header: Row | undefined,
  lines: Row[],
  productIds: Map<string, string>,
): OrderPlan | null {
  const warn = warnFor(`Παραγγελία ${number}`);
  const h = (column: string) => (header ? header.get(column) : null);
  const buyerName = text(h("ΟΝΟΜΑ_ΠΕΛΑΤΗ")) ?? text(lines[0]?.get("ΠΕΛΑΤΗΣ"));
  if (!buyerName) {
    warn("χωρίς πελάτη, παραλείφθηκε");
    return null;
  }
  if (!header) warn("υπάρχουν μόνο γραμμές προϊόντων, χωρίς κεφαλίδα: ελέγξτε ημερομηνία και κατάσταση");
  if (lines.length === 0) {
    warn("χωρίς γραμμές προϊόντων, παραλείφθηκε");
    return null;
  }

  const lineCents: number[] = [];
  const items = lines.map((l) => {
    const sku = text(l.get("ΠΡΟΙΟΝ")) ?? "Είδος";
    const quantity = int(excelNumber(l.get("ΤΕΜΑΧΙΑ"), warn, "ΤΕΜΑΧΙΑ")) ?? 1;
    const unitPrice = excelNumber(l.get("ΜΟΝΑΔΟΣ"), warn, "ΜΟΝΑΔΟΣ") ?? 0;
    const gross = toCents(quantity * unitPrice);
    // The line total is what the customer was charged; the discount is derived from it
    const cents = toCents(excelNumber(l.get("ΤΕΛΙΚΟ ΠΟΣΟ ΕΚΠΤΩΣΗ"), warn, "ΤΕΛΙΚΟ ΠΟΣΟ ΕΚΠΤΩΣΗ") ?? gross / 100);
    const discount = gross > 0 ? Math.min(Math.max(1 - cents / gross, 0), 1) : 0;
    const productId = productIds.get(fold(sku));
    if (!productId) warn(`άγνωστο προϊόν «${sku}»`);
    lineCents.push(cents);
    return {
      productId: productId ?? null,
      description: sku,
      color: text(l.get("ΧΡΩΜΑ")),
      finish: text(l.get("ΥΦΗ")),
      quantity,
      unitPrice,
      discountPercent: Math.round(discount * 10000) / 10000,
      lineTotal: cents / 100,
    };
  });

  const headerVat = excelNumber(h("ΦΠΑ"), warn, "ΦΠΑ");
  const vatRate = headerVat === 0 ? 0 : DEFAULT_VAT_RATE;
  const totals = orderTotalsCents(lineCents, vatRate);
  const headerTotal = excelNumber(h("ΤΕΛΙΚΗ"), warn, "ΤΕΛΙΚΗ");
  if (headerTotal !== null && Math.abs(toCents(headerTotal) - totals.total) > 5) {
    warn(`σύνολο στο Excel ${headerTotal.toFixed(2)}€, από τις γραμμές ${(totals.total / 100).toFixed(2)}€ (κρατήθηκε των γραμμών)`);
  }

  // Header-less orders: the earliest line update is the best guess for the order date
  const lineDates = lines
    .map((l) => excelDate(l.get("ΤΕΛΕΥΤΑΙΑ ΕΝΗΜΕΡΩΣΗ"), warn, "ΤΕΛΕΥΤΑΙΑ ΕΝΗΜΕΡΩΣΗ"))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  const orderDate = excelDate(h("ΗΜΕΡΟΜΗΝΙΑ"), warn, "ΗΜΕΡΟΜΗΝΙΑ") ?? lineDates[0] ?? new Date();

  const savedAs = text(h("ΑΠΟΘΗΚΕΥΣΗ_ΩΣ"))?.replace(/^\|\s*/, "") ?? null;
  const state = text(h("ΕΝΕΡΓΗ")) ?? text(lines[0].get("ΚΑΤΑΣΤΑΣΗ"));
  const status = orderStatus(state, savedAs);
  if (state && /ΑΚΘΡ|ΝΑ ΑΚΥΡ/.test(state)) warn(`«${state}»: περάστηκε ως ακυρωμένη, ελέγξτε αν χρειάζεται πιστωτικό`);

  const markInSavedAs = savedAs?.match(/Mark:\s*(\d+)/)?.[1] ?? null;
  const invoiceDateText = text(h("ΗΜΕΡΟΜΗΝΙΑ_ΤΙΜΟΛΟΓΗΣΗΣ"));
  const invoiceDate = invoiceDateText ? parseDateTime(invoiceDateText) : null;
  const paymentTerms = text(h("ΤΡΟΠΟΣ_ΠΛΗΡΩΜΗΣ"));

  const deposit = excelNumber(h("ΑΞΙΑ_ΠΡΟΚ."), warn, "ΑΞΙΑ_ΠΡΟΚ.");
  const payments = (["ΠΛΗΡΩΜΗ_Α", "ΠΛΗΡΩΜΗ_Β"] as const)
    .map((column, i) => ({ column, amount: excelNumber(h(column), warn, column), i }))
    .filter((p) => p.amount !== null && p.amount > 0)
    .map((p) => ({
      amount: Math.round(p.amount! * 100) / 100,
      date: invoiceDate ?? orderDate,
      method: "BANK" as const,
      notes: `Από Excel (${p.i === 0 ? "1η" : "2η"} πληρωμή, χωρίς ημερομηνία πληρωμής)`,
    }));

  const paid = payments.reduce((sum, p) => sum + toCents(p.amount), 0);
  const excelDebt = excelNumber(h("ΧΡΕΟΣ"), warn, "ΧΡΕΟΣ");
  if (excelDebt !== null && status !== "QUOTE" && status !== "CANCELLED" && Math.abs(toCents(excelDebt) - (totals.total - paid)) > 5) {
    warn(`οφειλή στο Excel ${excelDebt.toFixed(2)}€, από σύνολο − πληρωμές ${((totals.total - paid) / 100).toFixed(2)}€`);
  }

  const notes = [
    text(h("ΣΗΜΕΙΩΣΗ_ΠΕΛΑΤΗ")),
    multiline(h("ΣΗΜΕΙΩΣΗ")),
    paymentTerms && paymentTerms !== "ΤΡΑΠΕΖΑ" ? `Τρόπος πληρωμής: ${paymentTerms}` : null,
    `Excel: «${state ?? "—"}»${savedAs ? `, αποθήκευση ως «${savedAs}»` : ""}`,
  ].filter(Boolean);

  const saleText = text(h("ΕΙΔΟΣ_ΠΩΛΗΣΗΣ")) ?? text(lines[0].get("ΕΙΔΟΣ ΠΩΛΗΣΗΣ"));
  return {
    number,
    buyerName,
    data: {
      number,
      orderDate,
      status,
      saleType: saleText === "ΛΙΑΝΙΚΗ" ? "RETAIL" : "WHOLESALE",
      netTotal: totals.net / 100,
      vatRate,
      vatAmount: totals.vat / 100,
      total: totals.total / 100,
      depositAmount: deposit !== null ? Math.round(deposit * 100) / 100 : depositCents(totals.total, DEPOSIT_PERCENT) / 100,
      productionDays: int(excelNumber(h("ΜΕΡ._ΠΑΡΑΓΩΓΗΣ"), warn, "ΜΕΡ._ΠΑΡΑΓΩΓΗΣ")),
      deliveryDate:
        excelDate(h("ΠΑΡΑΔΟΣΗ"), warn, "ΠΑΡΑΔΟΣΗ") ?? excelDate(lines[0].get("ΠΑΡΑΔΟΣΗ"), warn, "ΠΑΡΑΔΟΣΗ"),
      deliveryTerms: text(h("ΧΡΟΝΟΣ_ΠΑΡΑΔΩΣΗΣ")),
      invoiceNumber: text(h("ΑΡΙΘΜΟΣ_ΤΙΜΟΛΟΓΙΟΥ")),
      invoiceDate,
      myDataMark: text(h("MARK_MYDATA")) ?? markInSavedAs,
      notes: notes.join("\n"),
    },
    items,
    payments,
  };
}

// "20/08/2026 17:51:59" (Greek local time) -> Date
function parseDateTime(s: string): Date | null {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [, d, mo, y, h = "12", mi = "0", sec = "0"] = m;
  // Athens is UTC+3 in summer, UTC+2 in winter; close enough for an invoice timestamp
  const offset = Number(mo) >= 4 && Number(mo) <= 10 ? 3 : 2;
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h) - offset, Number(mi), Number(sec)));
}

// ---------------------------------------------------------------------------

async function main() {
  const wb = await openWorkbook(FILE);
  const [productRows, buyerRows, headerRows, lineRows] = await Promise.all([
    readSheet(wb, "ΠΡΟΙΟΝΤΑ", ["ΠΡΟΙΟΝ", "ΛΙΑΝΙΚΗ"]),
    readSheet(wb, "ΠΕΛΑΤΕΣ", ["LOGO/ONOMA", "MAIL"]),
    readSheet(wb, "ΠΑΡΑΓΓΕΛΙΕΣ_ΠΕΛΑΤΩΝ", ["ΑΑ", "ΟΝΟΜΑ_ΠΕΛΑΤΗ"]),
    readSheet(wb, "ΠΑΡΑΓΓΕΛΙΕΣ_ΠΡΟΙΟΝΤΩΝ", ["ΑΑ", "ΠΡΟΙΟΝ"]),
  ]);

  // Products
  const productPlans = productRows.map(planProduct).filter((p): p is Prisma.ProductCreateInput => p !== null);
  const existingProducts = await db.product.findMany({ select: { id: true, sku: true } });
  const knownSkus = new Set(existingProducts.map((p) => p.sku && fold(p.sku)));
  const newProducts = productPlans.filter((p) => !knownSkus.has(fold(p.sku!)));

  // Buyers (duplicate names in the sheet are merged: first row wins)
  const buyerPlans = new Map<string, Prisma.BuyerCreateInput>();
  for (const r of buyerRows) {
    const plan = planBuyer(r);
    if (!plan) continue;
    if (buyerPlans.has(plan.legacyKey!)) warnFor(`Πελάτης «${plan.name}»`)("διπλή εγγραφή στο Excel, κρατήθηκε η πρώτη");
    else buyerPlans.set(plan.legacyKey!, plan);
  }
  const existingBuyers = await db.buyer.findMany({ select: { legacyKey: true, name: true } });
  const knownBuyers = new Set(existingBuyers.map((b) => b.legacyKey ?? buyerKey(b.name)));

  // Orders
  const headers = new Map<string, Row>();
  for (const r of headerRows) headers.set(text(r.get("ΑΑ"))!, r);
  const linesByOrder = new Map<string, Row[]>();
  for (const r of lineRows) {
    const n = text(r.get("ΑΑ"))!;
    linesByOrder.set(n, [...(linesByOrder.get(n) ?? []), r]);
  }
  const numbers = [...new Set([...headers.keys(), ...linesByOrder.keys()])].sort();
  const existingOrders = new Set((await db.order.findMany({ select: { number: true } })).map((o) => o.number));

  // Product ids are only known after products are created, so plans use placeholder ids in dry runs
  const productIds = new Map<string, string>();
  for (const p of existingProducts) if (p.sku) productIds.set(fold(p.sku), p.id);
  for (const p of newProducts) productIds.set(fold(p.sku!), `new:${p.sku}`);
  const orderPlans = numbers
    .filter((n) => !existingOrders.has(n))
    .map((n) => planOrder(n, headers.get(n), linesByOrder.get(n) ?? [], productIds))
    .filter((o): o is OrderPlan => o !== null);

  // Order customers missing from ΠΕΛΑΤΕΣ get a minimal buyer record
  const extraBuyers = new Map<string, Prisma.BuyerCreateInput>();
  for (const o of orderPlans) {
    const key = buyerKey(o.buyerName);
    if (!buyerPlans.has(key) && !knownBuyers.has(key) && !extraBuyers.has(key)) {
      warnFor(`Πελάτης «${o.buyerName}»`)("δεν υπάρχει στο ΠΕΛΑΤΕΣ, δημιουργήθηκε από την παραγγελία");
      extraBuyers.set(key, { name: o.buyerName, legacyKey: key, notes: "Δημιουργήθηκε από παραγγελία του Excel." });
    }
  }
  const newBuyers = [...buyerPlans.values(), ...extraBuyers.values()].filter((b) => !knownBuyers.has(b.legacyKey!));

  const count = (status: OrderStatus) => orderPlans.filter((o) => o.data.status === status).length;
  console.log(`\n${APPLY ? "ΕΙΣΑΓΩΓΗ" : "ΔΟΚΙΜΗ (χωρίς αλλαγές, τρέξτε με --apply)"} από ${FILE}\n`);
  console.log(`Προϊόντα:     ${newProducts.length} νέα (${newProducts.filter((p) => p.active).length} ενεργά), ${productPlans.length - newProducts.length} υπάρχουν ήδη`);
  console.log(`Αγοραστές:    ${newBuyers.length} νέοι, ${buyerPlans.size + extraBuyers.size - newBuyers.length} υπάρχουν ήδη`);
  console.log(`Παραγγελίες:  ${orderPlans.length} νέες, ${numbers.length - orderPlans.length} υπάρχουν ήδη ή παραλείφθηκαν`);
  console.log(
    `  προσφορές ${count("QUOTE")}, σε παραγωγή ${count("CONFIRMED")}, έτοιμες ${count("READY")}, απεσταλμένες ${count("SHIPPED")}, ακυρωμένες ${count("CANCELLED")}`,
  );
  console.log(`  γραμμές ${orderPlans.reduce((s, o) => s + o.items.length, 0)}, πληρωμές ${orderPlans.reduce((s, o) => s + o.payments.length, 0)}`);
  console.log(`\nΘέματα προς έλεγχο (${problems.length}):`);
  for (const p of problems) console.log(`  - ${p}`);

  if (!APPLY) return;

  await db.$transaction(
    async (tx) => {
      await tx.product.createMany({ data: newProducts });
      await tx.buyer.createMany({ data: newBuyers });

      const products = await tx.product.findMany({ select: { id: true, sku: true } });
      const productBySku = new Map(products.map((p) => [fold(p.sku ?? ""), p.id]));
      const buyers = await tx.buyer.findMany({ select: { id: true, name: true, legacyKey: true } });
      const buyerByKey = new Map(buyers.map((b) => [b.legacyKey ?? buyerKey(b.name), b.id]));

      for (const o of orderPlans) {
        await tx.order.create({
          data: {
            ...o.data,
            buyerId: buyerByKey.get(buyerKey(o.buyerName))!,
            items: {
              create: o.items.map((i) => ({
                ...i,
                productId: i.description ? (productBySku.get(fold(i.description)) ?? null) : null,
              })),
            },
            payments: { create: o.payments },
          },
        });
      }
    },
    { timeout: 120_000 },
  );
  console.log(`\nΈτοιμο. (${dateKey(new Date())})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
