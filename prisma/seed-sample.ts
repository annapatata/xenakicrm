// Development-only sample data (fake students, buyers, products, orders).
// Run after `npm run db:seed`. Refuses to run if any students already exist,
// so it can never mix with real data imported from the studio's Excel files.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { buildMonthlyCharges } from "../src/lib/billing";
import { DEFAULT_VAT_RATE, depositCents, lineTotalCents, orderTotalsCents } from "../src/lib/orders";
import { DAY_NAMES, formatMinutes, toMinutes } from "../src/lib/schedule";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const STUDENTS = [
  { firstName: "Μαρία", lastName: "Παπαδοπούλου", phone: "6944000001", email: "maria.p@example.gr" },
  { firstName: "Γιώργος", lastName: "Νικολάου", phone: "6944000002", email: "g.nikolaou@example.gr" },
  { firstName: "Ελένη", lastName: "Κωνσταντίνου", phone: "6944000003", email: "eleni.k@example.gr" },
  { firstName: "Δημήτρης", lastName: "Αλεξίου", phone: "6944000004", email: null },
  { firstName: "Κατερίνα", lastName: "Βασιλείου", phone: "6944000005", email: "katerina.v@example.gr" },
  { firstName: "Νίκος", lastName: "Γεωργίου", phone: "6944000006", email: "nikos.g@example.gr" },
  { firstName: "Σοφία", lastName: "Δημητρίου", phone: "6944000007", email: "sofia.d@example.gr" },
  { firstName: "Αναστασία", lastName: "Ιωάννου", phone: "6944000008", email: "anastasia.i@example.gr" },
  { firstName: "Πέτρος", lastName: "Μαυρίδης", phone: null, email: null, isChild: true, parentName: "Χριστίνα Μαυρίδη", parentPhone: "6944000009" },
  { firstName: "Ιφιγένεια", lastName: "Σταύρου", phone: null, email: null, isChild: true, parentName: "Άγγελος Σταύρου", parentPhone: "6944000010" },
];

// [student index, course code, ISO day, start "HH:MM", billing]
const ENROLLMENTS: [number, string, number, string, "MONTHLY" | "PER_LESSON"][] = [
  [0, "POTTERY_BEG", 2, "11:30", "MONTHLY"],
  [0, "WHEEL_BEG", 2, "11:30", "MONTHLY"], // pottery + wheel: gets the 10% discount
  [1, "POTTERY_BEG", 2, "11:30", "MONTHLY"],
  [2, "POTTERY_ADV", 4, "18:30", "MONTHLY"],
  [2, "WHEEL_ADV", 4, "18:30", "MONTHLY"],
  [3, "POTTERY_ADV", 4, "10:30", "PER_LESSON"],
  [4, "POTTERY_BEG", 2, "19:00", "MONTHLY"],
  [4, "WHEEL_BEG", 2, "20:00", "MONTHLY"],
  [5, "POTTERY_ADV", 6, "13:30", "MONTHLY"],
  [6, "POTTERY_BEG", 6, "16:00", "MONTHLY"],
  [7, "POTTERY_ADV", 4, "13:00", "MONTHLY"],
  [8, "CHILDREN", 6, "12:30", "MONTHLY"],
  [9, "CHILDREN", 6, "12:30", "MONTHLY"],
];

// Prices exclude VAT; wholesale is half of retail, as in the studio's catalog
const PRODUCTS = [
  { sku: "MUG-01", name: "Κούπα με γυάλωμα θαλασσί", category: "Κούπες", retailPrice: 28 },
  { sku: "MUG-02", name: "Κούπα λευκή ματ", category: "Κούπες", retailPrice: 25 },
  { sku: "BOWL-01", name: "Μπολ σερβιρίσματος", category: "Μπολ", retailPrice: 45 },
  { sku: "BOWL-02", name: "Σετ 3 μπολάκια τσιμπητά", category: "Μπολ", retailPrice: 38 },
  { sku: "VASE-01", name: "Βάζο κυλινδρικό με οξείδια", category: "Βάζα", retailPrice: 65 },
  { sku: "VASE-02", name: "Βάζο μικρό raku", category: "Βάζα", retailPrice: 55 },
  { sku: "PLATE-01", name: "Πιάτο ρηχό χειροποίητο", category: "Πιάτα", retailPrice: 32 },
  { sku: "PLATE-02", name: "Πιατέλα οβάλ", category: "Πιάτα", retailPrice: 70 },
  { sku: "DEC-01", name: "Διακοσμητικό κεραμικό πλακίδιο", category: "Διακοσμητικά", retailPrice: 18 },
  { sku: "GIFT-01", name: "Δωροκάρτα 50€", category: "Δωροκάρτες", retailPrice: 50 },
].map((p) => ({ ...p, wholesalePrice: p.retailPrice / 2 }));

const BUYERS = [
  { name: "Άννα Λαμπροπούλου", saleType: "RETAIL", email: "anna.l@example.gr", phone: "6977000001", address: "Σοφοκλή Βενιζέλου 12", city: "Ηλιούπολη", zipCode: "16341" },
  { name: "Κώστας Μιχαηλίδης", saleType: "RETAIL", email: "kostas.m@example.gr", phone: "6977000002" },
  { name: "Βασιλική Τσολάκη", saleType: "RETAIL", email: "vtsolaki@example.gr", address: "Λεωφ. Βουλιαγμένης 200", city: "Αθήνα", zipCode: "17343" },
  { name: "Θοδωρής Καραγιάννης", saleType: "RETAIL", email: "thodoris.k@example.gr", phone: "6977000004" },
  { name: "Ευαγγελία Πετροπούλου", saleType: "RETAIL", email: "eva.p@example.gr", phone: "6977000005", city: "Ηλιούπολη" },
  { name: "Studio Kafenio", saleType: "WHOLESALE", businessType: "ΕΣΤΙΑΤΟΡΙΟ ΚΑΦΕ", email: "orders@kafenio.example.gr", phone: "2109000000" },
] as const;

type SampleStatus = "QUOTE" | "CONFIRMED" | "READY" | "SHIPPED" | "CANCELLED";

// [buyer index, date, status, paid in full, [sku, qty][]]
const ORDERS: [number, string, SampleStatus, boolean, [string, number][]][] = [
  [0, "2026-03-14", "SHIPPED", true, [["MUG-01", 2]]],
  [0, "2026-06-02", "SHIPPED", true, [["BOWL-01", 1], ["PLATE-01", 4]]],
  [0, "2026-09-10", "READY", true, [["VASE-01", 1]]],
  [1, "2026-05-20", "SHIPPED", true, [["GIFT-01", 1]]],
  [2, "2026-07-08", "SHIPPED", false, [["BOWL-02", 2], ["MUG-02", 2]]],
  [3, "2026-08-30", "CANCELLED", false, [["PLATE-02", 1]]],
  [4, "2026-09-18", "QUOTE", false, [["VASE-02", 1], ["DEC-01", 3]]],
  [5, "2026-04-01", "SHIPPED", true, [["MUG-02", 24]]],
  [5, "2026-09-01", "CONFIRMED", false, [["MUG-01", 12], ["PLATE-01", 12]]],
];

async function main() {
  if ((await db.student.count()) > 0) {
    console.log("Students already exist, skipping sample data.");
    return;
  }

  const courses = await db.courseType.findMany();
  const courseByCode = new Map(courses.map((c) => [c.code, c]));
  const sessions = await db.classSession.findMany();
  const findSession = (code: string, day: number, start: string) => {
    const s = sessions.find(
      (x) => x.courseTypeId === courseByCode.get(code)?.id && x.dayOfWeek === day && x.startMinute === toMinutes(start),
    );
    if (!s) throw new Error(`Session not found: ${code} ${day} ${start}. Run npm run db:seed first.`);
    return s;
  };

  const students = [];
  for (const s of STUDENTS) {
    students.push(
      await db.student.create({
        data: { ...s, isChild: s.isChild ?? false, registrationDate: d("2026-09-01") },
      }),
    );
  }

  for (const [i, code, day, start, billingMode] of ENROLLMENTS) {
    await db.enrollment.create({
      data: {
        studentId: students[i].id,
        sessionId: findSession(code, day, start).id,
        billingMode,
        startDate: d("2026-09-01"),
      },
    });
  }

  // September: registration fee + monthly fees for everyone, then some payments
  const period = "2026-09";
  for (const student of students) {
    await db.balanceEntry.create({
      data: {
        studentId: student.id,
        type: "ANNUAL_REGISTRATION",
        amount: student.isChild ? 20 : 30,
        period: "2026",
        date: d("2026-09-01"),
        description: `Ετήσια εγγραφή 2026 (${student.isChild ? "παιδική" : "ενηλίκων"})`,
      },
    });
    const enrollments = await db.enrollment.findMany({
      where: { studentId: student.id, billingMode: "MONTHLY" },
      include: { session: { include: { courseType: true } } },
    });
    const charges = buildMonthlyCharges(
      enrollments.map((e) => ({
        id: e.id,
        courseName: e.session.courseType.name,
        sessionLabel: `${DAY_NAMES[e.session.dayOfWeek]} ${formatMinutes(e.session.startMinute)}`,
        monthlyPrice: Number(e.session.courseType.monthlyPrice ?? 0),
      })),
      period,
      10,
    );
    for (const c of charges) {
      await db.balanceEntry.create({
        data: { studentId: student.id, ...c, period, date: d("2026-09-01") },
      });
    }
  }

  // Per-lesson student: two lessons
  for (const date of ["2026-09-03", "2026-09-10"]) {
    await db.balanceEntry.create({
      data: { studentId: students[3].id, type: "LESSON_FEE", amount: 38, date: d(date), description: "Μάθημα πηλοπλαστικής προχωρημένων" },
    });
  }

  // Most paid in full, a few still owe
  const payments: [number, number][] = [
    [0, 192], [1, 120], [2, 219], [3, 106], [5, 150], [6, 120], [7, 150], [8, 70],
  ];
  for (const [i, amount] of payments) {
    await db.balanceEntry.create({
      data: { studentId: students[i].id, type: "PAYMENT", amount: -amount, date: d("2026-09-05"), description: "Μετρητά" },
    });
  }

  const products = new Map<string, { id: string; name: string; retail: number; wholesale: number }>();
  for (const p of PRODUCTS) {
    const row = await db.product.create({ data: p });
    products.set(p.sku, { id: row.id, name: row.name, retail: p.retailPrice, wholesale: p.wholesalePrice });
  }

  const buyers = [];
  for (const b of BUYERS) buyers.push(await db.buyer.create({ data: b }));

  let number = 900001;
  for (const [bi, date, status, paidInFull, lines] of ORDERS) {
    const saleType = buyers[bi].saleType ?? "RETAIL";
    const items = lines.map(([sku, quantity]) => {
      const p = products.get(sku)!;
      const unitPrice = saleType === "WHOLESALE" ? p.wholesale : p.retail;
      const cents = lineTotalCents(quantity, unitPrice, 0);
      return { productId: p.id, description: p.name, quantity, unitPrice, lineTotal: cents / 100 };
    });
    const totals = orderTotalsCents(items.map((i) => Math.round(i.lineTotal * 100)), DEFAULT_VAT_RATE);
    await db.order.create({
      data: {
        number: String(number++),
        buyerId: buyers[bi].id,
        orderDate: new Date(`${date}T10:00:00.000Z`),
        status,
        saleType,
        netTotal: totals.net / 100,
        vatAmount: totals.vat / 100,
        total: totals.total / 100,
        depositAmount: depositCents(totals.total, 40) / 100,
        items: { create: items },
        payments: paidInFull ? { create: { amount: totals.total / 100, date: d(date), method: "BANK" } } : undefined,
      },
    });
  }

  console.log(
    `Sample data: ${students.length} students, ${ENROLLMENTS.length} enrollments, ${products.size} products, ${buyers.length} buyers, ${ORDERS.length} orders.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
