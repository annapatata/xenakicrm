import "server-only";
import { db } from "@/lib/db";

// Keys and defaults match prisma/seed.ts
type Settings = {
  annual_registration_fee: { adult: number; child: number };
  multi_class_discount_percent: number;
  wheel_count: number;
  registration_form_urls: { adult: string; child: string };
  studio_contact: { name: string; email: string; phone: string; area: string };
  order_deposit_percent: number;
};

const DEFAULTS: Settings = {
  annual_registration_fee: { adult: 30, child: 20 },
  multi_class_discount_percent: 10,
  wheel_count: 1,
  registration_form_urls: { adult: "", child: "" },
  studio_contact: {
    name: "XENAKI CERAMIC ART&DESIGN",
    email: "info@ceramicdesign.gr",
    phone: "210 9764234",
    area: "Ηλιούπολη",
  },
  order_deposit_percent: 40,
};

export async function getSetting<K extends keyof Settings>(key: K): Promise<Settings[K]> {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as Settings[K] | undefined) ?? DEFAULTS[key];
}
