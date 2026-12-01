import { and, eq, isNull, sql } from "drizzle-orm";

import { db, type DB } from "@/lib/db";
import { timeEntries } from "@/lib/db/schema";

/** Encerra somente um cronômetro ainda em andamento e preserva os minutos já trabalhados. */
export async function closeRunningTimer(userId: string, connection: Pick<DB, "update"> = db) {
  const endedAt = new Date();
  const [entry] = await connection.update(timeEntries).set({
    endedAt,
    minutes: sql`greatest(1, round(extract(epoch from (${endedAt.toISOString()}::timestamptz - ${timeEntries.startedAt})) / 60))::int`,
  }).where(and(eq(timeEntries.userId, userId), isNull(timeEntries.endedAt)))
    .returning({ projectId: timeEntries.projectId, taskId: timeEntries.taskId });
  return entry;
}
