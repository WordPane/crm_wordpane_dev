import { and, asc, desc, gte, inArray, isNull, lt, not, sql } from "drizzle-orm";

import { SQL_TODAY } from "@/lib/db/business-date";
import { charges, demands, taskDependencies, tasks, taskStatuses } from "@/lib/db/schema";
import { slaHours } from "@/lib/demand-sla";
import type { DemandQueueFilter } from "@/lib/validations/demand";
import type { ChargePortfolioFilter } from "@/lib/validations/finance";

const responseHours = Object.entries(slaHours).map(
  ([priority, policy]) => sql`WHEN ${priority} THEN ${policy.response}::int`,
);
export const firstResponseDeadline = sql`${demands.createdAt} + (CASE ${demands.priority}
  ${sql.join(responseHours, sql` `)} END) * interval '1 hour'`;
export const firstResponseOrder = [asc(firstResponseDeadline), desc(demands.priority), asc(demands.id)];

// Com LEFT JOIN em taskStatuses, tarefas sem status e sem data continuam abertas.
export const completedTaskCondition = sql<boolean>`(${tasks.completedAt} is not null or ${taskStatuses.isFinal} is true)`;
export const openTaskCondition = not(completedTaskCondition);

export const blockedTaskDependencyCount = sql<number>`(
  select count(*)::int from ${taskDependencies}
  where ${taskDependencies.taskId} = ${tasks.id}
    and ${taskDependencies.dependsOnTaskId} in (
      select ${tasks.id} from ${tasks}
      left join ${taskStatuses} on ${taskStatuses.id} = ${tasks.statusId}
      where ${openTaskCondition}
    )
)`;

/** Mesmas filas na home, nas listagens e nos arquivos exportados. */
export function demandQueueCondition(queue: DemandQueueFilter) {
  const open = inArray(demands.status, ["aberta", "em_analise", "em_andamento"]);
  return queue === "primeira-resposta" ? and(open, isNull(demands.firstResponseAt))! : open;
}

export function chargePortfolioCondition(portfolio: ChargePortfolioFilter) {
  const open = inArray(charges.status, ["pending", "overdue"]);
  if (portfolio === "vencidas") return and(open, lt(charges.dueDate, SQL_TODAY))!;
  if (portfolio === "a-vencer") return and(open, gte(charges.dueDate, SQL_TODAY))!;
  return open;
}
