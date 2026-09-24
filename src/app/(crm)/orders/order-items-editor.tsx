"use client";

import { useState } from "react";
import { inputClass, secondaryButtonClass } from "@/components/ui";

export type ProductOption = { id: string; name: string; price: string };

type Row = { key: number; productId: string; description: string; quantity: string; unitPrice: string };

const money = new Intl.NumberFormat("el-GR", { style: "currency", currency: "EUR" });
const toNumber = (v: string) => Number(v.replace(",", ".")) || 0;

let nextKey = 1;
const emptyRow = (): Row => ({ key: nextKey++, productId: "", description: "", quantity: "1", unitPrice: "" });

// Order lines, serialized into the hidden "items" field; the server recomputes the total
export function OrderItemsEditor({ products }: { products: ProductOption[] }) {
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);

  const update = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickProduct = (key: number, productId: string) => {
    const p = products.find((x) => x.id === productId);
    update(key, p ? { productId, description: p.name, unitPrice: p.price } : { productId: "" });
  };

  const total = rows.reduce((sum, r) => sum + toNumber(r.quantity) * toNumber(r.unitPrice), 0);
  const payload = rows
    .filter((r) => r.description.trim())
    .map((r) => ({
      productId: r.productId || null,
      description: r.description,
      quantity: r.quantity,
      unitPrice: String(toNumber(r.unitPrice)),
    }));

  return (
    <div className="space-y-3">
      <input type="hidden" name="items" value={JSON.stringify(payload)} />
      <div className="hidden grid-cols-[2fr_2fr_5rem_7rem_2rem] gap-2 text-xs font-medium text-stone-500 md:grid">
        <span>Προϊόν</span>
        <span>Περιγραφή</span>
        <span>Ποσότητα</span>
        <span>Τιμή μονάδας</span>
        <span />
      </div>
      {rows.map((r) => (
        <div key={r.key} className="grid gap-2 md:grid-cols-[2fr_2fr_5rem_7rem_2rem]">
          <select
            aria-label="Προϊόν"
            className={inputClass}
            value={r.productId}
            onChange={(e) => pickProduct(r.key, e.target.value)}
          >
            <option value="">— Ελεύθερο είδος —</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({money.format(Number(p.price))})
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
            aria-label="Ποσότητα"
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
      <div className="flex items-center justify-between">
        <button type="button" className={secondaryButtonClass} onClick={() => setRows((rs) => [...rs, emptyRow()])}>
          + Είδος
        </button>
        <p className="text-sm">
          Σύνολο: <span className="text-lg font-semibold">{money.format(total)}</span>
        </p>
      </div>
    </div>
  );
}
