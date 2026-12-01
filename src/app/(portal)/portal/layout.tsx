import { redirect } from "next/navigation";

import { MobileMenuButton } from "@/components/layout/mobile-menu-button";
import { PortalSidebar } from "@/components/layout/portal-sidebar";
import { NotificationBell } from "@/components/layout/notification-bell";
import { NotificationPopups } from "@/components/layout/notification-popups";
import { SidebarProvider } from "@/components/layout/sidebar-context";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/access/permissions";
import { getBranding } from "@/lib/brand/settings";
import {
  countUnread,
  listNotifications,
  listRecentUnread,
} from "@/lib/queries/notifications";
import { getPortalCompany, getPortalProfile } from "@/lib/queries/portal";
import { logout } from "@/server/actions/auth";
import { stopImpersonation } from "@/server/actions/impersonate";

export const dynamic = "force-dynamic";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  if (user.role !== "client") redirect("/admin/dashboard");

  const [company, brand] = await Promise.all([
    getPortalCompany(user),
    getBranding(),
  ]);
  if (!company) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <Card className="w-full max-w-sm">
          <CardContent className="space-y-4 py-8 text-center">
            <p className="font-medium">Conta sem empresa vinculada</p>
            <p className="text-sm text-muted-foreground">
              Sua conta ainda não está associada a uma empresa. Fale com a
              equipe {brand.appName} para concluir o cadastro.
            </p>
            <form action={logout}>
              <Button type="submit" variant="outline">
                Sair
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Avatar fresco do banco (a sessão JWT só atualiza no próximo login)
  const [profile, unreadNotifications, notifications, recentUnread] =
    await Promise.all([
      getPortalProfile(user),
      countUnread(user),
      listNotifications(user, 8),
      listRecentUnread(user, 50),
    ]);

  return (
    <SidebarProvider>
      <div className="min-h-screen">
        <PortalSidebar
          companyName={company.name}
          canManageUsers={profile?.isCompanyAdmin ?? false}
          brand={brand}
        />
        <NotificationPopups
          enabled={profile?.notifyPopup ?? false}
          initialIds={recentUnread.map((n) => n.id)}
        />

        <div className="flex min-h-screen flex-col lg:pl-60">
          {user.impersonatedBy && (
            <div className="flex flex-col items-center justify-center gap-2 bg-amber-400 px-4 py-2 text-center text-sm font-medium text-amber-950 sm:flex-row sm:gap-3">
              Você está acessando como {user.name} (impersonação do super admin).
              <form action={stopImpersonation}>
                <button
                  type="submit"
                  className="font-semibold underline underline-offset-2"
                >
                  Voltar ao meu acesso
                </button>
              </form>
            </div>
          )}

          <header
            className="glass sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-border px-4 lg:justify-end lg:px-6"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              minHeight: "calc(3.5rem + env(safe-area-inset-top))",
            }}
          >
            <MobileMenuButton />
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <NotificationBell
                key={unreadNotifications}
                initialUnread={unreadNotifications}
                items={notifications}
                viewAllHref="/portal/notificacoes"
              />
              <UserMenu
                name={user.name}
                email={user.email}
                image={profile?.avatarUrl ? `/api/avatar/${user.id}` : null}
                profileHref="/portal/perfil"
              />
            </div>
          </header>

          <main className="flex-1 p-4 lg:p-6">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
