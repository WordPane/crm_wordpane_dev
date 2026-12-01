import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { listNotifications } from "@/lib/queries/notifications";

export const metadata: Metadata = { title: "Notificações" };

export default async function AdminNotificationsPage() {
  const user = await requireUser();
  requireTeam(user);

  const items = await listNotifications(user, 50);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificações"
        description={
          <>
            As {items.length === 50 ? "50 " : ""}notificações mais recentes da sua
            conta.
          </>
        }
      />

      <NotificationsList items={items} />
    </div>
  );
}
