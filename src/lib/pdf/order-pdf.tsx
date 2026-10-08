import "server-only";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { OrderStatus } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/format";

// The studio's offer / order sheet (was an Excel file printed to PDF: pdf_templates/offer-order.pdf).
// Same layout and wording; only the order's details change, and the title: ΠΡΟΣΦΟΡΑ while the
// order is a quote, ΠΑΡΑΓΓΕΛΙΑ once confirmed.

const ASSETS = path.join(process.cwd(), "src/lib/pdf/assets");
const asset = (file: string) => path.join(ASSETS, file);

// Calibri (the Excel's font) -> Carlito, same metrics; Century Gothic -> Didact Gothic; Verdana Bold -> DejaVu Sans Bold
Font.register({
  family: "Carlito",
  fonts: [
    { src: asset("Carlito-Regular.ttf") },
    { src: asset("Carlito-Bold.ttf"), fontWeight: 700 },
    { src: asset("Carlito-Italic.ttf"), fontStyle: "italic" },
    { src: asset("Carlito-BoldItalic.ttf"), fontWeight: 700, fontStyle: "italic" },
  ],
});
Font.register({ family: "Gothic", src: asset("DidactGothic-Regular.ttf") });
Font.register({ family: "Verdana", src: asset("DejaVuSans-Bold.ttf"), fontWeight: 700 });
// Greek words must not be split with English hyphenation rules
Font.registerHyphenationCallback((word) => [word]);

export function documentTitle(status: OrderStatus): "ΠΡΟΣΦΟΡΑ" | "ΠΑΡΑΓΓΕΛΙΑ" {
  return status === "QUOTE" ? "ΠΡΟΣΦΟΡΑ" : "ΠΑΡΑΓΓΕΛΙΑ";
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

async function loadOrder(id: string) {
  return db.order.findUnique({
    where: { id },
    include: {
      buyer: true,
      items: {
        include: { product: { select: { sku: true, description: true, heightCm: true, widthCm: true, depthCm: true } } },
        orderBy: { id: "asc" },
      },
    },
  });
}
type LoadedOrder = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

const WEEKDAYS = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"];
const MONTHS = [
  "Ιανουάριος",
  "Φεβρουάριος",
  "Μάρτιος",
  "Απρίλιος",
  "Μάιος",
  "Ιούνιος",
  "Ιούλιος",
  "Αύγουστος",
  "Σεπτέμβριος",
  "Οκτώβριος",
  "Νοέμβριος",
  "Δεκέμβριος",
];

// As the Excel wrote it: "Τρίτη, 6 Μάιος 2025"
function sheetDate(d: Date): string {
  const [y, m, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(d).split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${day} ${MONTHS[m - 1]} ${y}`;
}

const cm = (v: unknown) => (v === null || v === undefined ? null : String(Number(v)).replace(".", ","));

// "Διακοσμητικό χώρου ... Y:6 | Π:15 | Μ: 15 (cm)"
function describe(item: LoadedOrder["items"][number]): string {
  const p = item.product;
  const dims = p
    ? [cm(p.heightCm) && `Y:${cm(p.heightCm)}`, cm(p.widthCm) && `Π:${cm(p.widthCm)}`, cm(p.depthCm) && `Μ: ${cm(p.depthCm)}`]
        .filter(Boolean)
        .join(" | ")
    : "";
  return [p?.description?.trim(), dims && `${dims} (cm)`].filter(Boolean).join(" ");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// Layout (A4 in points; measured on the Excel printout)
// ---------------------------------------------------------------------------

const COLS = { name: 63, qty: 22, color: 60, finish: 68, desc: 206, unit: 43, disc: 18, net: 38, vat: 40 };

const s = StyleSheet.create({
  page: { paddingTop: 0, paddingBottom: 22, paddingHorizontal: 18, fontFamily: "Carlito", fontSize: 7, color: "#000" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  logoBox: { width: 147, height: 188, backgroundColor: "#000", justifyContent: "flex-end" },
  logo: { width: 147, height: 139 },
  to: { alignItems: "flex-end", paddingBottom: 6 },
  toName: { fontFamily: "Gothic", fontSize: 13.5 },
  toContact: { fontFamily: "Gothic", fontSize: 9.5, marginTop: 2 },
  toLine: { fontFamily: "Gothic", fontSize: 7, color: "#555", marginTop: 2 },
  bar: { backgroundColor: "#000", color: "#fff", fontWeight: 700, marginTop: 3 },
  barTitle: { flexDirection: "row", alignItems: "center", height: 15, fontSize: 8, fontWeight: 700 },
  barCols: { flexDirection: "row", alignItems: "center", height: 13, fontSize: 7, fontWeight: 700 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 22.5, borderBottomWidth: 0.6, borderBottomColor: "#bbb", fontWeight: 700, fontSize: 6.4 },
  cell: { paddingHorizontal: 2 },
  right: { textAlign: "right" },
  center: { textAlign: "center" },
  sumBar: { flexDirection: "row", alignItems: "center", height: 14, backgroundColor: "#000", color: "#fff", fontWeight: 700 },
  delivery: { fontFamily: "Verdana", fontSize: 8.3 },
  lower: { flexDirection: "row", justifyContent: "space-between", marginTop: 3 },
  notes: { width: 418, minHeight: 66, borderWidth: 1, borderColor: "#000", padding: 3 },
  totals: { width: 133 },
  tRow: { flexDirection: "row", alignItems: "center", height: 10.5, marginBottom: 0.8 },
  tLabel: { width: 54, height: "100%", backgroundColor: "#000", color: "#fff", fontFamily: "Gothic", fontSize: 7, paddingLeft: 3, justifyContent: "center" },
  tValue: { flex: 1, textAlign: "right", fontWeight: 700, fontSize: 7.5, paddingRight: 2 },
  tBox: { flex: 1, borderWidth: 0.8, borderColor: "#000", fontFamily: "Gothic", fontSize: 8, lineHeight: 1, paddingLeft: 12, paddingVertical: 2 },
  policyTitle: { fontFamily: "Gothic", fontSize: 9.5, textDecoration: "underline", marginTop: 26, marginBottom: 8 },
  p: { fontSize: 6.6, lineHeight: 1.2 },
  gap: { height: 7 },
  b: { fontWeight: 700 },
  bi: { fontWeight: 700, fontStyle: "italic" },
});

function Columns({ title, number, date }: { title: string; number: string; date: string }) {
  return (
    <View style={s.bar}>
      <View style={s.barTitle}>
        <Text style={[s.b, s.center, { width: COLS.name + COLS.qty + 18 }]}>{number}</Text>
        <Text style={[s.b, s.center, { flex: 1 }]}>{title} ΠΡΟΙΟΝΤΩΝ</Text>
        <Text style={[s.b, s.center, { width: COLS.unit + COLS.disc + COLS.net + COLS.vat + 28 }]}>{date}</Text>
      </View>
      <View style={s.barCols}>
        <Text style={[s.b, s.center, { width: COLS.name }]}>ΟΝΟΜΑ</Text>
        <Text style={[s.b, s.center, { width: COLS.qty }]}>ΤΜΧ</Text>
        <Text style={[s.b, s.center, { width: COLS.color }]}>ΧΡΩΜΑ</Text>
        <Text style={[s.b, s.cell, { width: COLS.finish }]}>ΥΦΗ</Text>
        <Text style={[s.b, s.cell, { width: COLS.desc }]}>ΠΕΡΙΓΡΑΦΗ | ΔΙΑΣΤΑΣΕΙΣ</Text>
        <Text style={[s.b, s.center, { width: COLS.unit }]}>ΤΜΧ</Text>
        <Text style={[s.b, s.center, { width: COLS.disc }]}>ΕΚ%</Text>
        <Text style={[s.b, s.center, { width: COLS.net }]}>ΚΑΘΑΡΗ</Text>
        <Text style={[s.b, s.center, { width: COLS.vat }]}>ΜΕ ΦΠΑ</Text>
      </View>
    </View>
  );
}

function OrderSheet({ order }: { order: LoadedOrder }) {
  const title = documentTitle(order.status);
  const vatRate = Number(order.vatRate);
  const total = Number(order.total);
  const deposit = order.depositAmount === null ? 0 : Number(order.depositAmount);
  const depositPercent = total > 0 ? Math.round((deposit / total) * 100) : 0;
  const pieces = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const b = order.buyer;
  const contactLine = [b.phone && `T: ${b.phone}`, b.email && `E: ${b.email}`].filter(Boolean).join(" | ");
  const address = [b.address, b.city].filter(Boolean).join(", ");

  return (
    <Document title={`${title} ${order.number ?? ""} - ${b.name}`} author="Xenaki Studio">
      <Page size="A4" style={s.page}>
        {/* Repeats on every page, like the Excel's print titles */}
        <View fixed>
          <View style={s.head}>
            <View style={s.logoBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image, not an html <img> */}
              <Image src={asset("logo.jpg")} style={s.logo} />
            </View>
            <View style={s.to}>
              <Text style={s.toName}>Προς: {b.name}</Text>
              {b.contactPerson && <Text style={s.toContact}>Υπ. Επικοινωνίας: κ. {b.contactPerson}</Text>}
              {contactLine && <Text style={s.toLine}>{contactLine}</Text>}
              {(address || b.zipCode) && (
                <Text style={s.toLine}>
                  Δ/νση: {address} ΤΚ: {b.zipCode ?? ""}
                </Text>
              )}
            </View>
          </View>
          <Columns title={title} number={order.number ?? ""} date={sheetDate(order.orderDate)} />
        </View>

        {order.items.map((item, i) => {
          const name = item.product?.sku ?? item.description;
          const prev = i > 0 ? (order.items[i - 1].product?.sku ?? order.items[i - 1].description) : null;
          const discount = Number(item.discountPercent);
          return (
            <View key={item.id} style={s.row} wrap={false}>
              <Text style={[s.cell, { width: COLS.name }]}>{name === prev ? "" : name}</Text>
              <Text style={[s.cell, s.right, { width: COLS.qty }]}>{item.quantity}</Text>
              <Text style={[s.cell, { width: COLS.color }]}>{item.color ?? ""}</Text>
              <Text style={[s.cell, { width: COLS.finish }]}>{item.finish ?? ""}</Text>
              <Text style={[s.cell, { width: COLS.desc }]}>{describe(item)}</Text>
              <Text style={[s.cell, { width: COLS.unit, paddingLeft: 8 }]}>{formatMoney(item.unitPrice)}</Text>
              <Text style={[s.cell, s.center, { width: COLS.disc }]}>{discount ? `${Math.round(discount * 100)}%` : ""}</Text>
              <Text style={[s.cell, s.right, { width: COLS.net }]}>{formatMoney(item.lineTotal)}</Text>
              <Text style={[s.cell, s.right, { width: COLS.vat }]}>
                {formatMoney(round2(Number(item.lineTotal) * (1 + vatRate)))}
              </Text>
            </View>
          );
        })}

        <View wrap={false}>
          <View style={s.sumBar}>
            <Text style={[s.right, { width: COLS.name + COLS.qty - 22, fontSize: 7.5 }]}>ΤΜΧ:</Text>
            <Text style={[s.right, { width: 22, fontSize: 7.5, paddingRight: 4 }]}>{pieces}</Text>
            <Text style={[s.delivery, { flex: 1, paddingLeft: 4 }]}>ΠΑΡΑΔΟΣΗ: {order.deliveryTerms ?? ""}</Text>
            <Text style={[s.right, { width: COLS.net + 10, fontSize: 7.5 }]}>{formatMoney(order.netTotal)}</Text>
            <Text style={[s.right, { width: COLS.vat + 4, fontSize: 7.5, paddingRight: 2 }]}>{formatMoney(order.total)}</Text>
          </View>

          <View style={s.lower}>
            <View style={s.notes}>
              <Text style={[s.b, { fontSize: 8 }]}>Σημειώσεις:</Text>
              {order.customerNotes && <Text style={{ fontSize: 7.5, marginTop: 2 }}>{order.customerNotes}</Text>}
            </View>
            <View style={s.totals}>
              <View style={s.tRow}>
                <View style={s.tLabel}>
                  <Text>ΚΑΘΑΡΗ ΑΞΙΑ:</Text>
                </View>
                <Text style={s.tValue}>{formatMoney(order.netTotal)}</Text>
              </View>
              <View style={s.tRow}>
                <View style={{ width: 54, height: "100%", flexDirection: "row" }}>
                  <View style={{ flex: 1, borderWidth: 0.8, borderColor: "#000", justifyContent: "center" }}>
                    <Text style={[s.center, { fontFamily: "Gothic", fontSize: 7, lineHeight: 1 }]}>{Math.round(vatRate * 100)}%</Text>
                  </View>
                  <View style={{ width: 20, backgroundColor: "#000", justifyContent: "center" }}>
                    <Text style={[s.center, { color: "#fff", fontFamily: "Gothic", fontSize: 5.5 }]}>ΦΠΑ</Text>
                  </View>
                </View>
                <Text style={s.tValue}>{formatMoney(order.vatAmount)}</Text>
              </View>
              <View style={s.tRow}>
                <View style={s.tLabel}>
                  <Text>ΕΙΔ. ΕΚΠΤ:</Text>
                </View>
                <Text style={s.tValue}>0%</Text>
              </View>
              <View style={s.tRow}>
                <View style={s.tLabel}>
                  <Text>ΣΥΝΟΛΟ:</Text>
                </View>
                <Text style={s.tValue}>{formatMoney(order.total)}</Text>
              </View>
              <View style={[s.tRow, { backgroundColor: "#000", color: "#fff", fontFamily: "Gothic", marginBottom: 0 }]}>
                <Text style={{ flex: 1, paddingLeft: 3 }}>ΠΡΟΚ/ΛΗ {depositPercent}%</Text>
                <Text style={{ flex: 1, paddingLeft: 12 }}>ΥΠΟΛOΙΠΟ</Text>
              </View>
              <View style={{ flexDirection: "row" }}>
                <View style={s.tBox}>
                  <Text>{formatMoney(deposit)}</Text>
                </View>
                <View style={[s.tBox, { borderLeftWidth: 0 }]}>
                  <Text>{formatMoney(round2(total - deposit))}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        <Policy />
      </Page>
    </Document>
  );
}

// The studio's terms, word for word as in the Excel (spelling included)
function Policy() {
  return (
    <View>
      <Text style={s.policyTitle}>Διευκρινίσεις - Πολιτική Εργαστηρίου:</Text>
      <Text style={s.p}>* Η Προσφορά ισχύει για διάστημα 15 ημερών από την ημερομηνία έκδοσης.</Text>
      <Text style={s.p}>
        *Όλα τα αντικείμενα αποστέλλονται με έξοδα και κίνδυνο του αγοραστή. Σε περίπτωση αντικατάστασης κατεστραμμένου θα
        υπάρχει{" "}
        <Text style={s.bi}>
          ελάχιστη χρέωση ίση τουλάχιστον με το 25% της τιμής και ο χρόνος παράδοσης θα ποικίλλει αναλόγως των συνθηκών.
        </Text>
      </Text>
      <Text style={s.p}>
        *Για το στάδιο μελέτης και παράδοσης ενός προτύπου από κάθε κωδικό η προκαταβολή είναι 40% επί της καθαρής αξίας.
      </Text>
      <Text style={s.p}>
        *Τρόπος Πληρωμής<Text style={s.bi}>: Για κάθε παραγγελία η προκαταβολή είναι 40% επί της καθαρής αξίας.</Text>
      </Text>
      <Text style={s.p}>*Εξόφληση: γίνεται με την τελική έγκριση και πριν την αποστολή των προϊόντων.</Text>
      <Text style={s.p}>
        *Για ειδικές παραγγελίες ή αλλαγές στα διαθέσιμα χρώματα, τεχνικές,διαστάσεις κ.α. υπάρχει περαιτέρω χρέωση (5-10%).
      </Text>
      <Text style={s.p}>
        ALPHA BANK: IBAN: <Text style={s.b}>GR1701401350135002002026540</Text>
      </Text>
      <Text style={s.p}>
        Εθνική Τράπεζα: ΙΒΑΝ : <Text style={s.b}>GR0801100890000008903942707</Text>
      </Text>
      <Text style={s.p}>
        Τράπεζα Πειραιώς: IBAN: <Text style={s.b}>GR5101720660005066107759912</Text>
      </Text>
      <Text style={s.p}>Δικαιούχος : ΞΕΝΑΚΗ ΔΕΣΠΟΙΝΑ</Text>
      <View style={s.gap} />
      <Text style={s.p}>
        *<Text style={s.bi}>Όσα και αν κάποια αντικείμενα</Text> από τα παραπάνω{" "}
        <Text style={s.bi}>δημιουργηθούν ως αποκλειστική χρήση για τον πελάτη</Text>,{" "}
        <Text style={s.bi}>το εργαστήριο δεν έχει το δικαίωμα να τα προμηθεύσει σε κανέναν άλλο πελάτη</Text> για καμία
        απολύτως χρήση, <Text style={s.bi}>εντός Ελλάδας, για όσο χρονικό διάστημα συμφωνηθεί γραπτώς</Text>. Παράλληλα{" "}
        <Text style={s.bi}>
          το εργαστήριο διατηρεί την αποκλειστική παραγωγή τους καθώς και το δικαίωμα παρουσίασης τους
        </Text>{" "}
        ως μέρος του έργου του.
      </Text>
      <Text style={s.p}>
        *<Text style={s.bi}>Η αποκλειστικότητα των σημείων πώλησης</Text> αναφέρεται σε περιοχές{" "}
        <Text style={s.bi}>εκτός Αττικής και Θασσαλονίκης.</Text>
      </Text>
      <Text style={[s.p, s.bi]}>
        *Οσο αφορα τις περιοχες εντος Αθηνων και Θεσ/κης η αποκλειστικοττηα καθοριζεται με τους ταχυδρομικους κωδικες της
        εκαστοτε περιοχης.
      </Text>
      <View style={s.gap} />
      <Text style={s.p}>
        *Όλα τα αντικείμενα είναι χειροποίητα και έχουν πολύ μικρές διαφορές ως προς το χρώμα και τις διαστάσεις (
        <Text style={{ textDecoration: "underline" }}>+</Text> 1-10%).
      </Text>
      <Text style={s.p}>
        *Όλα τα αντικείμενα (εκτός κάποιων Κοσμημάτων ) φέρουν την υπογραφή του δημιουργού – σχεδιαστή.
      </Text>
      <Text style={s.p}>
        * Σε περιπτωση που συνεργατης επιθυμει την ενταξη και του δικου του λογοτυπου , θα πρεπει να ενημερωθουμε εγκαιρως ,
        ωστε να κοστολογηθει εκ νεου ολο το εργο.
      </Text>
      <Text style={s.p}>*Σε περίπτωση που ζητηθεί ειδική συσκευασία υπάρχει έξτρα χρέωση.</Text>
      <Text style={s.p}>
        *Σε περίπτωση συνεργασίας, σας ενημερώνουμε ότι το Xenaki Ceramic Art&Design Studio ενδέχεται να συμπεριλάβει το
        λογότυπο του εκάστοτε συνεργάτη στα μέσα κοινωνικής δικτύωσης καθώς και στην ιστοσελίδα του εργαστηρίου.
      </Text>
      <Text style={s.p}>
        Οδηγίες Καλής Χρήσης: Προσοχή στα δυνατά χτυπήματα και την πτώση. Αποφεύγετε την επαφή του κεραμικού με βαριά
        καθαριστικά (χλωρίνη κτλ.). Γενικά έχουν μεγάλη αντοχή στο χρόνο.
      </Text>
      <View style={s.gap} />
      <Text style={[s.p, s.bi]}>Περισσότερα προϊόντα και υπηρεσίες στο www.ceramicdesign.gr.</Text>
      <Text style={[s.p, s.bi]}>
        Επικοινωνηστε μαζί μας: Τ | 2109764234, Ε | info@ceramicdesign.gr | Βελισσαρίου 8A Ηλιούπολη , ΤΚ 16344: , Αθήνα -
        Ελλαδα.
      </Text>
      <Text style={s.p}>ΚΩΔΙΚΟΣ INTRASTAT : 6913.90.98</Text>
    </View>
  );
}

// The PDF for an order, or null when there is no such order
export async function renderOrderPdf(orderId: string): Promise<{ pdf: Buffer; fileName: string } | null> {
  const order = await loadOrder(orderId);
  if (!order) return null;
  const pdf = await renderToBuffer(<OrderSheet order={order} />);
  const fileName = `${documentTitle(order.status)} ${order.number ?? ""} - ${order.buyer.name}.pdf`.replace(/[\\/:*?"<>|]+/g, " ");
  return { pdf, fileName };
}

// The order's PDF as an email attachment (made now, so it shows the order as it is when sent)
export async function orderPdfAttachment(orderId: string) {
  const result = await renderOrderPdf(orderId);
  if (!result) return null;
  return { fileName: result.fileName, contentType: "application/pdf", data: new Uint8Array(result.pdf) };
}
