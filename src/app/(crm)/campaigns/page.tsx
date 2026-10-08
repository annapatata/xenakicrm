import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, Field, PageHeader, Select, Table, Td, linkClass } from "@/components/ui";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { dailyQuota } from "@/lib/mail/campaigns";
import { TEMPLATE_GROUP_LABELS } from "@/lib/mail/labels";
import { loadTemplates } from "@/lib/mail/reply-templates";
import { createCampaign } from "./actions";

export default async function CampaignsPage() {
  await requireUser();
  const [campaigns, counts, templates, quota] = await Promise.all([
    db.campaign.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, createdAt: true, createdBy: true } }),
    db.campaignRecipient.groupBy({ by: ["campaignId", "status"], _count: true }),
    loadTemplates(db),
    dailyQuota(),
  ]);
  const count = (campaignId: string, ...statuses: string[]) =>
    counts.filter((c) => c.campaignId === campaignId && statuses.includes(c.status)).reduce((sum, c) => sum + c._count, 0);
  // Order emails are filled from one buyer's order: they make no sense for a list
  const listTemplates = templates.filter((t) => t.group !== "ORDERS");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Μαζικά email"
        subtitle={`Τελευταίες 24 ώρες: ${quota.used} από ${quota.limit} email (μένουν ${quota.remaining})`}
      />

      <Table
        head={["Λίστα", "Δημιουργία", "Στάλθηκαν", "Σε αναμονή", "Απέτυχαν"]}
        empty={campaigns.length === 0 && <EmptyState>Δεν υπάρχουν λίστες ακόμα.</EmptyState>}
      >
        {campaigns.map((c) => {
          const total = count(c.id, "PENDING", "SENDING", "SENT", "FAILED", "SKIPPED");
          const sent = count(c.id, "SENT");
          return (
            <tr key={c.id} className="hover:bg-stone-50">
              <Td>
                <Link href={`/campaigns/${c.id}`} className={linkClass}>
                  {c.name}
                </Link>
              </Td>
              <Td className="whitespace-nowrap">
                {formatDate(c.createdAt)} · {c.createdBy}
              </Td>
              <Td>
                {sent} / {total}
              </Td>
              <Td>{count(c.id, "PENDING")}</Td>
              <Td>{count(c.id, "FAILED") || "—"}</Td>
            </tr>
          );
        })}
      </Table>

      <Card title="Νέα λίστα">
        <ActionForm action={createCampaign} submitLabel="Δημιουργία" className="max-w-xl space-y-4">
          <Select label="Email" name="template" defaultValue="">
            <option value="">Δικό σας κείμενο</option>
            {(["STUDIO", "SALES"] as const).map((group) => (
              <optgroup key={group} label={TEMPLATE_GROUP_LABELS[group]}>
                {listTemplates
                  .filter((t) => t.group === group)
                  .map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
          <Field label="Όνομα λίστας" name="name" placeholder="π.χ. Bazaar Οκτωβρίου – καταστήματα" hint="Κενό = το όνομα του προτύπου." />
        </ActionForm>
      </Card>
    </div>
  );
}
