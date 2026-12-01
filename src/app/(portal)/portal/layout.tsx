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
        <a href="#conteudo-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-primary">Pular para o conteúdo</a>
        <PortalSidebar
          companyName={company.name}
          canManageUsers={profile?.isCompanyAdmin ?? false}
          brand={brand}
        />
        <NotificationPopups
          enabled={profile?.notifyPopup ?? false}
          initialIds={recentUnread.map((n) => n.id)}
        />

        <div className="flex min-h-screen min-w-0 flex-col lg:pl-60">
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
            className="glass sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-border px-3 sm:px-5 lg:px-7"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              minHeight: "calc(4rem + env(safe-area-inset-top))",
            }}
          >
            <MobileMenuButton />
            <span className="truncate text-sm font-semibold">{company.name}</span>
            <div className="ml-auto flex min-w-0 items-center gap-1.5">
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

          <main id="conteudo-principal" tabIndex={-1} className="min-w-0 flex-1 p-4 sm:p-5 lg:p-7">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
