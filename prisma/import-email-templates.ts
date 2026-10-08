// Loads the studio's designed emails (Outlook .msg files in emails/) into the reply templates:
// the html, its inline images (logo, photos) and a plain-text version.
//
//   npx tsx prisma/import-email-templates.ts            dry run: checks every file and edit
//   npx tsx prisma/import-email-templates.ts --apply    writes to the database
//   npx tsx prisma/import-email-templates.ts --out=DIR  also writes each email (html + images) to DIR to look at
//
// Re-run it after changing an email in Outlook. Keywords, names and settings edited in the CRM
// are kept; only html, text and images are replaced (so edits made in the CRM's email editor are lost).
import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decompressRTF } from "@kenjiuno/decompressrtf";
import MsgReaderModule from "@kenjiuno/msgreader";
import iconv from "iconv-lite";
import { deEncapsulateSync } from "rtf-stream-parser";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { escapeHtml, htmlToText, referencedCids, replaceVisibleText } from "../src/lib/mail/html";
import { buildDraft, ensureDefaultTemplates, loadTemplates } from "../src/lib/mail/reply-templates";

// The package is CommonJS with a default export
const MsgReader = ((MsgReaderModule as unknown as { default?: typeof MsgReaderModule }).default ?? MsgReaderModule) as typeof MsgReaderModule;

const EMAILS_DIR = path.join(__dirname, "..", "emails");
const apply = process.argv.includes("--apply");
const outDir = process.argv.find((a) => a.startsWith("--out="))?.slice("--out=".length);

const ph = (name: string) => `{{${name}}}`;

// Template key -> source file and text changes (as the reader sees it -> html)
const SOURCES: { key: string; file: string; edits?: [string, string][] }[] = [
  { key: "lessons", file: "Xenaki Studio - Info Μαθημάτων 26-27.msg" },
  { key: "group_workshops", file: "Info- Ceramic Group Workshops New and Parties.msg" },
  { key: "school_groups", file: "ΕΚΠΑΙΔΕΥΤΙΚΟ ΠΡΟΓΡΑΜΜΑ ΚΕΡΑΜΙΚΗΣ ΓΙΑ ΜΕΓΑΛΕΣ ΟΜΑΔΕΣ ΠΑΙΔΙΩΝ 2026-27.msg" },
  {
    key: "wheel_seminar",
    file: "Info_Σεμινάριο Τροχού - Απρίλιος 26.msg",
    edits: [
      [
        "το προγραμμα πραγματοποιητε εντις 3 ημερων και η ημερομινιες ανακινονοντε 1)2 μηνες πριν την διεξαγωγη τοθ σεμιναριου. ΣΘΜΠΛΙΡΩΣΤΕ ΤΗΝ ΦΟΡΜΑ ΕΝΔΙΑΦΕΡΟΝΤΟΣ για ΘΑ ΣΑ΅ΣΤΑΛΟΥΝ με το που βγουν οι νεες ημερομινιες μεσω μαιλ. Με την στμπλιρωση της αυτοματα μπαινετε σε προτερεοτητα",
        "το σεμινάριο γίνεται σε 3 ημέρες και οι ημερομηνίες ανακοινώνονται 1-2 μήνες πριν. Συμπληρώστε τη φόρμα ενδιαφέροντος για να σας στείλουμε email μόλις βγουν οι νέες ημερομηνίες· με τη συμπλήρωσή της μπαίνετε σε προτεραιότητα.",
      ],
    ],
  },
  {
    key: "mold_seminar",
    file: "Info_Σεμινάριο Καλουπιου Ιούνιος '26.msg",
    edits: [["4 – 5 – 6 Ιουνίου 2026", "ανακοινώνονται 1-2 μήνες πριν από κάθε κύκλο"]],
  },
  { key: "wheel_seminar_join", file: "ΠΡΟΣ ΕΝΔΙΑΦΕΡΟΜΕΝΟΥΣ ΦΟΡΜΑ Σεμινάριο Τροχού.msg" },
  { key: "mold_seminar_join", file: "ΠΡΟΣ ΕΝΔΙΑΦΕΡΟΜΕΝΟΥΣ ΦΟΡΜΑ Σεμινάριο Καλουπιού.msg" },
  { key: "kiln", file: "times_kamini_26-27.msg" },
  { key: "space_rental", file: "Xenaki Ceramic Art Design Studio - Συνεργασία ΧΡΗΣΗΣ ΧΩΡΟΥ.msg" },
  { key: "b2b_terms", file: "Mail_B2B_ΟΡΟΙ.msg" },
  { key: "b2b_catalogs", file: "B2B ΚΑΤΑΛΟΓΟΙ 2026 ΦΩΤΙΣΜΟΣ ART DESIGN.msg" },
  { key: "retail_catalogs", file: "ΚΑΤΑΛΟΓΟΙ ΛΙΑΝΙΚΗΣ 2026 ΦΩΤΙΣΜΟΣ ART DESIGN.msg" },
  { key: "bazaar", file: "Xenaki Studio - Bazaar October.msg" },
  {
    key: "quote_retail",
    file: "Mail_ΠΡΟΣΦΟΡΑ ΠΕΛΑΤΩΝ 2026 - ΛΙΑΝΙΚΗ.msg",
    edits: [["με αριθμό 252727", `με αριθμό ${ph("αριθμός_παραγγελίας")}`]],
  },
  {
    key: "quote_wholesale",
    file: "Mail_ΠΡΟΣΦΟΡΑ ΣΥΝΕΡΓΑΣΙΑΣ_2026 - ΧΟΝΔΡΙΚΗ.msg",
    edits: [["την πρόσφορα {{ΑΑ}}", `την προσφορά ${ph("αριθμός_παραγγελίας")}`]],
  },
  {
    key: "order_confirmation",
    file: "Παραγγελία Νο.msg",
    edits: [["με αριθμό-----", `με αριθμό ${ph("αριθμός_παραγγελίας")}`]],
  },
  {
    key: "order_returning_partner",
    file: "Mail_ΠΡΟΣΦΟΡΑ ΣΥΝΕΡΓΑΣΙΑΣ - ΧΟΝΔΡΙΚΗ.msg",
    edits: [["με αριθμό {{AA}}", `με αριθμό ${ph("αριθμός_παραγγελίας")}`]],
  },
  { key: "order_progress", file: "update_time_order.msg" },
  {
    key: "order_ready_balance",
    file: "στοιχεια εξοφλησης-ολοκληρωση παραγγελιας.msg",
    edits: [
      ["ypoloipo €", ph("υπόλοιπο")],
      ["poso €", ph("σύνολο")],
      ["prok €", ph("προκαταβολή")],
    ],
  },
  { key: "order_ready_paid", file: "Xenaki Ceramic Art Design Studio - Ολοκλήρωση Παραγγελίας ΧΩΡΙΣ ΧΡΕΟΣ.msg" },
  { key: "invoice", file: "αποστολη τιμολογιου.msg" },
];

type Image = { cid: string; fileName: string; contentType: string; data: Uint8Array<ArrayBuffer> };

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif" };

function readMsg(file: string): { html: string; images: Image[] } {
  const buf = readFileSync(path.join(EMAILS_DIR, file));
  const reader = new MsgReader(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  const data = reader.getFileData();
  if (!data.compressedRtf) throw new Error("no formatted body");
  const rtf = Buffer.from(decompressRTF(Array.from(data.compressedRtf)));
  const result = deEncapsulateSync(rtf, { decode: iconv.decode, mode: "html" });
  // Word's own links (file list, edit data) mean nothing to mail apps
  const html = String(result.text)
    .replace(/<link\b[^>]*rel=["']?(File-List|Edit-Time-Data|themeData|colorSchemeMapping)[^>]*>/gi, "")
    // Floating pictures (the signature logo) are placed absolutely behind the text by Outlook;
    // Gmail drops that and shows them in line, browsers and other apps hide them. Put them in line.
    .replace(/<span style='[^']*position:absolute[^']*'>(?=\s*(<span[^>]*>\s*)*<img)/gi, "<span>");

  const used = referencedCids(html);
  const images: Image[] = [];
  for (const att of data.attachments ?? []) {
    if (!att.pidContentId || !used.has(att.pidContentId)) continue;
    const content = reader.getAttachment(att).content;
    const ext = (att.fileName ?? "").split(".").pop()?.toLowerCase() ?? "";
    images.push({
      cid: att.pidContentId,
      fileName: att.fileName ?? att.pidContentId,
      contentType: CONTENT_TYPES[ext] ?? "application/octet-stream",
      data: new Uint8Array(content),
    });
  }
  return { html, images };
}

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  let problems = 0;
  try {
    if (apply) await ensureDefaultTemplates(db);
    for (const source of SOURCES) {
      let html: string;
      let images: Image[];
      try {
        ({ html, images } = readMsg(source.file));
      } catch (err) {
        console.log(`✗ ${source.key}: ${source.file}: ${(err as Error).message}`);
        problems++;
        continue;
      }
      for (const [from, to] of source.edits ?? []) {
        const next = replaceVisibleText(html, from, escapeHtml(to));
        if (next === null) {
          console.log(`✗ ${source.key}: δεν βρέθηκε το κείμενο «${from.slice(0, 60)}»`);
          problems++;
        } else html = next;
      }
      const missingImages = [...referencedCids(html)].filter((cid) => !images.some((i) => i.cid === cid));
      const size = images.reduce((sum, i) => sum + i.data.length, 0);
      console.log(
        `✓ ${source.key.padEnd(24)} html ${(html.length / 1024).toFixed(0)}KB, ${images.length} εικόνες ${(size / 1024).toFixed(0)}KB` +
          (missingImages.length ? `, λείπουν: ${missingImages.join(", ")}` : ""),
      );

      if (outDir) {
        mkdirSync(path.join(outDir, source.key), { recursive: true });
        let preview = html;
        for (const i of images) {
          writeFileSync(path.join(outDir, source.key, i.fileName), i.data);
          preview = preview.split(`cid:${i.cid}`).join(`${source.key}/${i.fileName}`);
        }
        writeFileSync(path.join(outDir, `${source.key}.html`), preview);
        writeFileSync(path.join(outDir, `${source.key}.txt`), htmlToText(html));
      }
      const crmEdits = await db.replyTemplateVersion.count({ where: { templateKey: source.key } });
      if (crmEdits) console.log(`  ⚠ ${source.key}: έχει αλλαγές από το CRM (${crmEdits} εκδόσεις)· το --apply τις αντικαθιστά`);
      if (!apply) continue;
      await db.$transaction([
        db.replyTemplate.update({ where: { key: source.key }, data: { html, body: htmlToText(html) } }),
        db.templateImage.deleteMany({ where: { templateKey: source.key } }),
        db.templateImage.createMany({
          data: images.map((i) => ({ templateKey: source.key, cid: i.cid, fileName: i.fileName, contentType: i.contentType, data: i.data })),
        }),
      ]);
    }
    // Replies still waiting in the inbox were drafted as plain text: redo them with the design.
    // "info" is the old built-in lessons reply.
    const waiting = await db.replyDraft.findMany({
      where: { status: "DRAFT", html: null, template: { not: null } },
      include: { message: true },
    });
    console.log(`\n${waiting.length} απαντήσεις σε αναμονή θα ξαναφτιαχτούν με το σχέδιο.`);
    if (apply && waiting.length) {
      const templates = await loadTemplates(db, { activeOnly: false });
      for (const draft of waiting) {
        const template = templates.find((t) => t.key === (draft.template === "info" ? "lessons" : draft.template));
        if (!template?.hasHtml) continue;
        const reply = await buildDraft(db, template, draft.message);
        await db.replyDraft.update({
          where: { id: draft.id },
          data: { template: template.key, subject: reply.subject, body: reply.body, html: reply.html },
        });
      }
    }
  } finally {
    await db.$disconnect();
  }
  console.log(apply ? "\nΑποθηκεύτηκαν." : "\nΔοκιμαστική εκτέλεση: τίποτα δεν αποθηκεύτηκε. Τρέξτε με --apply για αποθήκευση.");
  if (problems) process.exitCode = 1;
}

main();
