"use client";

import { useState } from "react";
import { inputClass, secondaryButtonClass } from "@/components/ui";
import { depositCents, lineTotalCents, orderTotalsCents } from "@/lib/orders";

export type ProductOption = { id: string; name: string; retail: string; wholesale: string | null; finish: string | null };
type SaleType = "WHOLESALE" | "RETAIL";

export type ItemRow = {
  productId: string;
  description: string;
  color: string;
  finish: string;
  quantity: string;
  unitPrice: string;
  discount: string;
};
type Row = ItemRow & { key: number };

const money = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });
const toNumber = (v: string) => Number(v.replace(",", ".")) || 0;
const priceFor = (p: ProductOption, saleType: SaleType) => (saleType === "WHOLESALE" && p.wholesale ? p.wholesale : p.retail);

let nextKey = 1;
const emptyRow = (): Row => ({
  key: nextKey++,
  productId: "",
  description: "",
  color: "",
  finish: "",
  quantity: "1",
  unitPrice: "",
  discount: "0",
});

// Order lines, sale type and VAT, serialized into hidden fields; the server recomputes all totals
export function OrderItemsEditor({
  products,
  colors,
  defaultSaleType,
  defaultVatRate,
  depositPercent,
  initialItems,
}: {
  products: ProductOption[];
  colors: string[];
  defaultSaleType: SaleType;
  defaultVatRate: string;
  depositPercent: number;
  // The lines of an order being edited
  initialItems?: ItemRow[];
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    initialItems?.length ? initialItems.map((i) => ({ ...i, key: nextKey++ })) : [emptyRow()],
  );
  const [saleType, setSaleType] = useState<SaleType>(defaultSaleType);
  const [vatRate, setVatRate] = useState(defaultVatRate);

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickProduct = (key: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    update(
      key,
      p ? { productId, description: p.name, unitPrice: priceFor(p, saleType), finish: p.finish ?? "" } : { productId: "" },
    );
  };

  // Switching wholesale/retail reprices the lines that come from a product
  const changeSaleType = (next: SaleType) => {
    setSaleType(next);
    setRows((rs) =>
      rs.map((r) => {
        const p = products.find((x) => x.id === r.productId);
        return p ? { ...r, unitPrice: priceFor(p, next) } : r;
      }),
    );
  };

  const lineCents = (r: Row) => lineTotalCents(toNumber(r.quantity), toNumber(r.unitPrice), toNumber(r.discount) / 100);
  const totals = orderTotalsCents(rows.map(lineCents), Number(vatRate));
  const payload = rows
    .filter((r) => r.description.trim())
    .map((r) => ({
      productId: r.productId || null,
      description: r.description,
      color: r.color,
      finish: r.finish,
      quantity: r.quantity,
      unitPrice: String(toNumber(r.unitPrice)),
      discount: String(toNumber(r.discount)),
    }));

  return (
    <div className="space-y-3">
      <input type="hidden" name="items" value={JSON.stringify(payload)} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className="block text-sm font-medium">Είδος πώλησης</span>
          <select
            name="saleType"
            className={inputClass}
            value={saleType}
            onChange={(e) => changeSaleType(e.target.value as SaleType)}
          >
            <option value="WHOLESALE">Χονδρική</option>
            <option value="RETAIL">Λιανική</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="block text-sm font-medium">ΦΠΑ</span>
          <select name="vatRate" className={inputClass} value={vatRate} onChange={(e) => setVatRate(e.target.value)}>
            <option value="0.24">24%</option>
            <option value="0">0%</option>
          </select>
        </label>
      </div>

      <datalist id="order-colors">
        {colors.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="hidden grid-cols-[2fr_2fr_1fr_1fr_4rem_6rem_4rem_6rem_2rem] gap-2 text-xs font-medium text-stone-500 lg:grid">
        <span>Προϊόν</span>
        <span>Περιγραφή</span>
        <span>Χρώμα</span>
        <span>Υφή</span>
        <span>Τεμ.</span>
        <span>Τιμή μον.</span>
        <span>Έκπτ. %</span>
        <span className="text-right">Σύνολο</span>
        <span />
      </div>
      {rows.map((r) => (
        <div key={r.key} className="grid gap-2 lg:grid-cols-[2fr_2fr_1fr_1fr_4rem_6rem_4rem_6rem_2rem]">
          <select
            aria-label="Προϊόν"
            className={inputClass}
            value={r.productId}
            onChange={(e) => pickProduct(r.key, e.target.value)}
          >
            <option value="">— Ελεύθερο είδος —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({money.format(Number(priceFor(p, saleType)))})
              </option>
            ))}
          </select>
          <input
            aria-label="Περιγραφή"
            className={inputClass}
            value={r.description}
            placeholder="Περιγραφή"
            onChange={(e) => update(r.key, { description: e.target.value })}
          />
          <input
            aria-label="Χρώμα"
            className={inputClass}
            list="order-colors"
            value={r.color}
            onChange={(e) => update(r.key, { color: e.target.value })}
          />
          <input
            aria-label="Υφή"
            className={inputClass}
            value={r.finish}
            onChange={(e) => update(r.key, { finish: e.target.value })}
          />
          <input
            aria-label="Τεμάχια"
            className={inputClass}
            type="number"
            min={1}
            step={1}
            value={r.quantity}
            onChange={(e) => update(r.key, { quantity: e.target.value })}
          />
          <input
            aria-label="Τιμή μονάδας"
            className={inputClass}
            inputMode="decimal"
            value={r.unitPrice}
            placeholder="0,00"
            onChange={(e) => update(r.key, { unitPrice: e.target.value })}
          />
          <input
            aria-label="Έκπτωση %"
            className={inputClass}
            inputMode="decimal"
            value={r.discount}
            onChange={(e) => update(r.key, { discount: e.target.value })}
          />
          <span className="self-center text-right text-sm">{money.format(lineCents(r) / 100)}</span>
          <button
            type="button"
            aria-label="Αφαίρεση"
            className="text-stone-400 hover:text-red-700 disabled:opacity-30"
            disabled={rows.length === 1}
            onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <button type="button" className={secondaryButtonClass} onClick={() => setRows((rs) => [...rs, emptyRow()])}>
          + Είδος
        </button>
        <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 text-sm">
          <dt className="text-stone-500">Καθαρό</dt>
          <dd className="text-right">{money.format(totals.net / 100)}</dd>
          <dt className="text-stone-500">ΦΠΑ</dt>
          <dd className="text-right">{money.format(totals.vat / 100)}</dd>
          <dt className="font-medium">Σύνολο</dt>
          <dd className="text-right text-lg font-semibold">{money.format(totals.total / 100)}</dd>
          <dt className="text-stone-500">Προκαταβολή {depositPercent}%</dt>
          <dd className="text-right">{money.format(depositCents(totals.total, depositPercent) / 100)}</dd>
        </dl>
      </div>
    </div>
  );
}
