import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { ConfirmButton } from "@/components/confirm-button";
import {
  Badge,
  Card,
  DetailList,
  EmptyState,
  Field,
  LinkButton,
  PageHeader,
  Select,
  Stat,
  Table,
  Td,
  linkClass,
  secondaryButtonClass,
} from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { productionDims } from "@/lib/production-size";
import { getColorSuggestions } from "@/lib/products";
import { MOVEMENT_LABELS, STAGES, STAGE_LABELS } from "@/lib/stock-labels";
import { OrderStatusBadge } from "../../orders/status";
import { deleteProduct } from "../actions";
import { advanceStock, changeStock, countStockAction } from "../stock-actions";

const cm = (v: { toString(): string } | null) => (v === null ? null : `${v.toString().replace(/\.0$/, "")}`);

export default async function ProductPage(props: PageProps<"/products/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;

  const [product, colors] = await Promise.all([
    db.product.findUnique({
      where: { id },
      include: {
        stock: { where: { quantity: { gt: 0 } }, orderBy: [{ stage: "asc" }, { color: "asc" }] },
        displayItems: { select: { section: true }, orderBy: { section: "asc" } },
        stockMovements: { orderBy: { createdAt: "desc" }, take: 30 },
        orderItems: {
          include: { order: { include: { buyer: { select: { id: true, name: true } } } } },
          orderBy: { order: { orderDate: "desc" } },
          take: 20,
        },
      },
    }),
    getColorSuggestions(),
  ]);
  if (!product) notFound();

  const byStage = (stage: string) =>
    product.stock.filter((s) => s.stage === stage).reduce((sum, s) => sum + s.quantity, 0);
  const dims = [product.heightCm, product.widthCm, product.depthCm].map(cm);
  const making = productionDims(product);
  const makingText = making.some(Boolean)
    ? `${making.map((d) => (d ? d.value.toString() : "—")).join(" × ")} cm${
        making.some((d) => d?.computed) ? " (αυτόματα)" : ""
      }`
    : null;
  const slot = (stage: string | null, color: string | null) =>
    stage ? `${STAGE_LABELS[stage as keyof typeof STAGE_LABELS]}${color ? ` ${color}` : ""}` : "";

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <>
            {product.name} {!product.active && <Badge>Ανενεργό</Badge>}
          </>
        }
        subtitle={[
          product.sku,
          product.category,
          product.type,
          product.series,
          product.displayItems.length > 0 && `Έκθεση: ${product.displayItems.map((d) => d.section).join(", ")}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        back={{ href: "/products", label: "Προϊόντα" }}
        actions={
          <>
            <LinkButton href={`/products/${id}/edit`} secondary>
              Επεξεργασία
            </LinkButton>
            {user.role === "ADMIN" && (
              <ConfirmButton
                action={deleteProduct.bind(null, id)}
                confirm={`Οριστική διαγραφή του προϊόντος ${product.name} μαζί με το απόθεμά του;`}
                className={`${secondaryButtonClass} text-red-700 hover:bg-red-50`}
              >
                Διαγραφή
              </ConfirmButton>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Στοιχεία">
          <DetailList
            items={(
              [
                ["Λιανική", formatMoney(product.retailPrice)],
                ["Χονδρική", product.wholesalePrice === null ? null : formatMoney(product.wholesalePrice)],
                ["Διαστάσεις (Υ×Μ×Π)", dims.some(Boolean) ? `${dims.map((d) => d ?? "—").join(" × ")} cm` : null],
                ["Κατασκευαστικές (Υ×Μ×Π)", makingText],
                ["Λεπτομέρειες κατασκευής", product.productionNotes],
                ["Βάρος", product.weightGrams ? `${product.weightGrams} γρ.` : null],
                ["Γυάλωση", product.finish],
                ["Χρώμα", product.color],
                ["Τεχνική", product.technique],
                ["Πηλός", product.clay],
                ["Ψήσιμο", product.firingTemp ? `${product.firingTemp}°C` : null],
                ["Κατάλογος", product.catalogRef],
                ["Συσκευασία", product.packaging],
                ["Περιγραφή", product.description],
              ] as [string, string | null][]
            ).filter(([, v]) => v)}
          />
          <p className="mt-3 text-xs text-stone-500">Οι τιμές είναι χωρίς ΦΠΑ.</p>
        </Card>

        <Card title="Απόθεμα">
          <div className="mb-4 grid grid-cols-3 gap-4">
            {STAGES.map((s) => (
              <Stat key={s} label={STAGE_LABELS[s]} value={byStage(s)} />
            ))}
          </div>
          {product.stock.length === 0 ? (
            <p className="text-sm text-stone-500">Δεν έχει καταχωριστεί απόθεμα.</p>
          ) : (
            <ul className="space-y-1 border-t border-stone-100 pt-3 text-sm">
              {product.stock.map((s) => (
                <li key={s.id} className="flex justify-between">
                  <span>{slot(s.stage, s.color)}</span>
                  <span className="font-medium">{s.quantity}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Μετάβαση σταδίου">
          <ActionForm action={advanceStock.bind(null, id)} submitLabel="Μετάβαση" pendingLabel="Καταχώριση...">
            <Select label="Από" name="fromStage" defaultValue="WET">
              <option value="WET">Υγρό → Μπισκότο</option>
              <option value="BISQUE">Μπισκότο → Έτοιμο</option>
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Τεμάχια" name="quantity" type="number" min={1} required defaultValue="1" />
              <Field label="Χρώμα (για έτοιμα)" name="toColor" list="stock-colors" placeholder="π.χ. Μπλε" />
            </div>
            <Field label="Σημείωση" name="notes" />
          </ActionForm>
        </Card>
      </div>

      <datalist id="stock-colors">
        {colors.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Νέα κομμάτια, φύρα, πώληση">
          <ActionForm
            action={changeStock.bind(null, id)}
            submitLabel="Καταχώριση"
            className="grid items-end gap-3 sm:grid-cols-2"
          >
            <Select label="Κίνηση" name="type" defaultValue="PRODUCED">
              <option value="PRODUCED">+ Νέα κομμάτια</option>
              <option value="LOSS">− Φύρα / σπάσιμο</option>
              <option value="SOLD">− Πώληση</option>
            </Select>
            <Select label="Στάδιο" name="stage" defaultValue="WET">
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </Select>
            <Field label="Τεμάχια" name="quantity" type="number" min={1} required defaultValue="1" />
            <Field label="Χρώμα (μόνο για έτοιμα)" name="color" list="stock-colors" />
            <Field label="Σημείωση" name="notes" className="sm:col-span-2" />
          </ActionForm>
        </Card>

        <Card title="Απογραφή">
          <ActionForm
            action={countStockAction.bind(null, id)}
            submitLabel="Αποθήκευση μέτρησης"
            className="grid items-end gap-3 sm:grid-cols-2"
          >
            <Select label="Στάδιο" name="stage" defaultValue="FINISHED">
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {STAGE_LABELS[s]}
                </option>
              ))}
            </Select>
            <Field label="Χρώμα (μόνο για έτοιμα)" name="color" list="stock-colors" />
            <Field label="Μετρήθηκαν" name="counted" type="number" min={0} required />
            <Field label="Σημείωση" name="notes" />
          </ActionForm>
          <p className="mt-2 text-xs text-stone-500">
            Η απογραφή ορίζει την ποσότητα σε αυτό που μετρήθηκε και καταγράφει τη διαφορά στο ιστορικό.
          </p>
        </Card>
      </div>

      <Card title="Ιστορικό αποθέματος">
        <Table
          head={["Πότε", "Κίνηση", "Από", "Προς", "Τεμ.", "Ποιος", "Σημείωση"]}
          empty={product.stockMovements.length === 0 && <EmptyState>Καμία κίνηση ακόμη.</EmptyState>}
        >
          {product.stockMovements.map((m) => (
            <tr key={m.id}>
              <Td className="whitespace-nowrap">{formatDateTime(m.createdAt)}</Td>
              <Td>{MOVEMENT_LABELS[m.type]}</Td>
              <Td>{slot(m.fromStage, m.fromColor) || "—"}</Td>
              <Td>{slot(m.toStage, m.toColor) || "—"}</Td>
              <Td>{m.quantity}</Td>
              <Td>{m.userName ?? "—"}</Td>
              <Td>{m.notes ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card title="Σε παραγγελίες">
        <Table
          head={["Παραγγελία", "Αγοραστής", "Χρώμα", "Τεμ.", "Κατάσταση"]}
          empty={product.orderItems.length === 0 && <EmptyState>Δεν έχει παραγγελθεί.</EmptyState>}
        >
          {product.orderItems.map((i) => (
            <tr key={i.id}>
              <Td>
                <Link href={`/orders/${i.orderId}`} className={linkClass}>
                  {i.order.number ?? formatDate(i.order.orderDate)}
                </Link>
              </Td>
              <Td>
                <Link href={`/buyers/${i.order.buyer.id}`} className={linkClass}>
                  {i.order.buyer.name}
                </Link>
              </Td>
              <Td>{i.color ?? "—"}</Td>
              <Td>{i.quantity}</Td>
              <Td>
                <OrderStatusBadge status={i.order.status} />
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
