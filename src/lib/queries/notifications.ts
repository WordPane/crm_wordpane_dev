import { and, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";

import type { SessionUser } from "@/lib/access/permissions";
import { visibleNotification } from "@/lib/access/notification-scope";
import { db } from "@/lib/db";
import { notifications, users, type Notification } from "@/lib/db/schema";

/** Últimas notificações do usuário, mais recentes primeiro. */
export async function listNotifications(
  user: SessionUser,
  limit = 50,
): Promise<Notification[]> {
  return db
    .select(getTableColumns(notifications))
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(and(eq(notifications.userId, user.id), visibleNotification()))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

/** Quantidade de notificações não lidas (badge do sino). */
export async function countUnread(user: SessionUser): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt), visibleNotification()));
  return row?.value ?? 0;
}

export type RecentUnreadNotification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: Date;
};

/** Não lidas mais recentes — polling do popup e semente de ids do sino. */
export async function listRecentUnread(
  user: SessionUser,
  limit = 5,
): Promise<RecentUnreadNotification[]> {
  return db
    .select({
      id: notifications.id,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      createdAt: notifications.createdAt,
    })
    .from(notifications)
    .innerJoin(users, eq(users.id, notifications.userId))
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt), visibleNotification()))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}
