import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { NotificationsList } from "@/components/notifications/notifications-list";
import { requireUser } from "@/lib/access/permissions";
import { getBranding } from "@/lib/brand/settings";
import { listNotifications } from "@/lib/queries/notifications";

export const metadata: Metadata = { title: "Notificações" };

export default async function PortalNotificationsPage() {
  const user = await requireUser();

  const items = await listNotifications(user, 50);
  const brand = await getBranding();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notificações"
        description={
          <>
            Novidades da equipe {brand.appName} sobre seus projetos e demandas.
          </>
        }
      />

      <NotificationsList items={items} />
    </div>
  );
}
