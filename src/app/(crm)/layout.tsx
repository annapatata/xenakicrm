import { logout } from "@/app/actions/auth";
import { requireUser } from "@/lib/dal";
import { db } from "@/lib/db";
import { AWAITING_REPLY } from "@/lib/mail/labels";
import { countOpenTasks } from "@/lib/tasks";
import { NavLinks } from "./nav-links";

export default async function CrmLayout({ children }: LayoutProps<"/">) {
  // Used for display only; every page also calls requireUser() itself
  const user = await requireUser();
  const [waiting, openTasks, notContacted] = await Promise.all([
    db.message.count({ where: AWAITING_REPLY }),
    countOpenTasks(),
    db.student.count({ where: { status: "INTERESTED", contactedAt: null } }),
  ]);

  return (
    <div className="flex flex-1">
      <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-stone-200 bg-stone-100 p-4">
        <div>
          <div className="mb-6 px-3">
            <p className="font-semibold">Xenaki Studio</p>
            <p className="text-xs text-stone-500">CRM</p>
          </div>
          <NavLinks
            badges={{ "/inbox": waiting, "/todo": openTasks, "/students": notContacted }}
            admin={user.role === "ADMIN"}
          />
        </div>
        <div className="border-t border-stone-200 px-3 pt-4 text-sm">
          <p className="font-medium">{user.name}</p>
          <p className="mb-2 text-xs text-stone-500">
            {user.role === "ADMIN" ? "Διαχειριστής" : "Προσωπικό"}
          </p>
          <form action={logout}>
            <button type="submit" className="text-stone-600 underline hover:text-stone-900">
              Αποσύνδεση
            </button>
          </form>
        </div>
      </aside>
      <main className="flex-1 overflow-auto p-8">{children}</main>
    </div>
  );
}
