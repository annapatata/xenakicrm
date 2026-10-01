import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader, SearchBar, inputClass, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { DISPLAY_SECTIONS } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { DEFAULT_VAT_RATE } from "@/lib/orders";
import { addDisplayItem, removeDisplayItem } from "./actions";

export default async function DisplayPage(props: PageProps<"/display">) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const [items, products] = await Promise.all([
    db.displayItem.findMany({
      include: { product: { select: { id: true, name: true, type: true, retailPrice: true } } },
      orderBy: { product: { name: "asc" } },
    }),
    db.product.findMany({ select: { name: true }, distinct: ["name"], orderBy: { name: "asc" } }),
  ]);
  const matches = (name: string) => !q || name.toLowerCase().includes(q.toLowerCase());
  const shown = items.filter((i) => matches(i.product.name));
  const productCount = new Set(items.map((i) => i.productId)).size;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Έκθεση"
        subtitle={
          q
            ? `«${q}»: ${shown.length ? [...new Set(shown.map((i) => i.section))].join(", ") : "δεν εκτίθεται"}`
            : `${productCount} προϊόντα σε ${DISPLAY_SECTIONS.length} ενότητες`
        }
      />
      <SearchBar placeholder="Πού είναι το προϊόν..." q={q} />

      <datalist id="display-products">
        {products.map((p) => (
          <option key={p.name} value={p.name} />
        ))}
      </datalist>

      <div className="grid gap-6 md:grid-cols-2">
        {DISPLAY_SECTIONS.map((section) => {
          const all = items.filter((i) => i.section === section);
          const list = all.filter((i) => matches(i.product.name));
          return (
            <Card key={section} title={`${section} (${all.length})`}>
              {list.length === 0 ? (
                <p className="mb-3 text-sm text-stone-500">{all.length === 0 ? "Κενό." : "Κανένα αποτέλεσμα εδώ."}</p>
              ) : (
                <ul className="mb-3 divide-y divide-stone-100 text-sm">
                  {list.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span>
                        <Link href={`/products/${i.product.id}`} className={linkClass}>
                          {i.product.name}
                        </Link>{" "}
                        <span className="text-xs text-stone-500">
                          {[i.product.type, `${formatMoney(Number(i.product.retailPrice) * (1 + DEFAULT_VAT_RATE))} με ΦΠΑ`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <form action={removeDisplayItem.bind(null, i.id)}>
                        <button type="submit" className="text-xs text-stone-500 underline hover:text-red-700">
                          Αφαίρεση
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              <ActionForm action={addDisplayItem.bind(null, section)} submitLabel="+" pendingLabel="..." secondary className="space-y-2">
                <input
                  name="product"
                  list="display-products"
                  required
                  autoComplete="off"
                  placeholder="Προσθήκη προϊόντος..."
                  aria-label={`Προσθήκη προϊόντος στο ${section}`}
                  className={inputClass}
                />
              </ActionForm>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
