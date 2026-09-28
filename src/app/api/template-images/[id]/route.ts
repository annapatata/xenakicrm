import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";

// Images of the designed email templates, for the preview in the CRM (emails carry them inline)
export async function GET(_req: Request, ctx: RouteContext<"/api/template-images/[id]">) {
  await requireUser();
  const { id } = await ctx.params;
  const image = await db.templateImage.findUnique({ where: { id } });
  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image.data), {
    headers: { "Content-Type": image.contentType, "Cache-Control": "private, max-age=86400" },
  });
}
