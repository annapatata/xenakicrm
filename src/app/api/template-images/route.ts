import { randomUUID } from "node:crypto";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";

// Hosting platforms cap request bodies at about 4.5MB
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

// A new image for a designed template, uploaded from the editor. It is added next to the old
// ones (older versions of the template still point to those); only images the html uses are sent.
export async function POST(req: Request) {
  await requireUser();
  const form = await req.formData();
  const templateKey = form.get("templateKey");
  const file = form.get("file");
  if (typeof templateKey !== "string" || !(file instanceof File)) {
    return Response.json({ error: "Λείπει το αρχείο." }, { status: 400 });
  }
  if (!TYPES.includes(file.type)) {
    return Response.json({ error: "Επιτρέπονται εικόνες PNG, JPG, GIF ή WebP." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "Η εικόνα είναι πάνω από 4MB. Μικρύνετέ τη και δοκιμάστε ξανά." }, { status: 400 });
  }
  if (!(await db.replyTemplate.findUnique({ where: { key: templateKey }, select: { key: true } }))) {
    return Response.json({ error: "Το πρότυπο δεν βρέθηκε." }, { status: 404 });
  }
  const image = await db.templateImage.create({
    data: {
      templateKey,
      cid: `crm-${randomUUID()}`,
      fileName: file.name || "image",
      contentType: file.type,
      data: new Uint8Array(await file.arrayBuffer()),
    },
    select: { id: true },
  });
  return Response.json({ id: image.id });
}
