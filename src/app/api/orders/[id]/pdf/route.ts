import { requireUser } from "@/lib/dal";
import { renderOrderPdf } from "@/lib/pdf/order-pdf";

// The offer / order sheet as PDF (ΠΡΟΣΦΟΡΑ or ΠΑΡΑΓΓΕΛΙΑ, from the order's status).
// Opens in the browser; ?download=1 saves it instead.
export async function GET(req: Request, ctx: RouteContext<"/api/orders/[id]/pdf">) {
  await requireUser();
  const { id } = await ctx.params;
  const result = await renderOrderPdf(id);
  if (!result) return new Response(null, { status: 404 });
  const disposition = new URL(req.url).searchParams.has("download") ? "attachment" : "inline";
  return new Response(new Uint8Array(result.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="order.pdf"; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
