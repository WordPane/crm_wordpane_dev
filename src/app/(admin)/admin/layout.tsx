import { hasTeamModule } from "@/lib/access/team-modules";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";

import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { KeyboardShortcuts } from "@/components/layout/keyboard-shortcuts";
import { MobileMenuButton } from "@/components/layout/mobile-menu-button";
import { NotificationBell } from "@/components/layout/notification-bell";
import { NotificationPopups } from "@/components/layout/notification-popups";
import { SearchPalette } from "@/components/layout/search-palette";
import { SidebarProvider } from "@/components/layout/sidebar-context";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { TimerIndicator } from "@/components/time/timer-indicator";
import { UserMenu } from "@/components/layout/user-menu";
import { requireTeam, requireUser } from "@/lib/access/permissions";
import { getBranding } from "@/lib/brand/settings";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  countUnread,
  listNotifications,
  listRecentUnread,
} from "@/lib/queries/notifications";
import { getRunningTimer } from "@/lib/queries/time";
import { hasSuperAdmin } from "@/lib/setup";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Instância nova sem super admin → wizard de configuração inicial
  if (!(await hasSuperAdmin())) redirect("/setup");

  const user = await requireUser();
  requireTeam(user);

  const [unreadNotifications, notifications, brand, prefs, recentUnread, timer] =
    await Promise.all([
      countUnread(user),
      listNotifications(user, 8),
      getBranding(),
      db
        .select({
          notifyPopup: users.notifyPopup,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1)
        .then((rows) => rows[0]),
      listRecentUnread(user, 50),
      hasTeamModule(user, "tarefas") ? getRunningTimer(user) : null,
    ]);

  return (
    <SidebarProvider>
      <div className="min-h-screen">
        <a href="#conteudo-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-primary">Pular para o conteúdo</a>
        <AdminSidebar role={user.role} allowedModules={user.allowedModules} brand={brand} />
        <KeyboardShortcuts role={user.role} allowedModules={user.allowedModules} />
        <NotificationPopups
          enabled={prefs?.notifyPopup ?? false}
          initialIds={recentUnread.map((n) => n.id)}
        />

        <div className="flex min-h-screen min-w-0 flex-col lg:pl-60">
          <header
            className="glass sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-border px-3 sm:px-5 lg:px-7"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              minHeight: "calc(4rem + env(safe-area-inset-top))",
            }}
          >
            <MobileMenuButton />
            <SearchPalette />
            <div className="ml-auto flex min-w-0 items-center gap-1.5">
              {timer && (
                <div className="min-w-0">
                  <TimerIndicator
                    timer={{
                      startedAt: timer.startedAt.toISOString(),
                      taskId: timer.taskId,
                      taskTitle: timer.taskTitle,
                      projectId: timer.projectId,
                      projectName: timer.projectName,
                    }}
                  />
                </div>
              )}
              <ThemeToggle />
              <NotificationBell
                key={unreadNotifications}
                initialUnread={unreadNotifications}
                items={notifications}
                viewAllHref="/admin/notificacoes"
              />
              <UserMenu
                name={user.name}
                email={user.email}
                image={prefs?.avatarUrl ? `/api/avatar/${user.id}` : null}
                profileHref="/admin/perfil"
              />
            </div>
          </header>

          <main id="conteudo-principal" tabIndex={-1} className="min-w-0 flex-1 p-4 sm:p-5 lg:p-7">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}
