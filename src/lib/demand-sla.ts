import type { Demand } from "@/lib/db/schema";

const HOUR = 60 * 60 * 1000;
export const slaHours = {
  urgente: { response: 1, resolution: 8 },
  alta: { response: 4, resolution: 24 },
  media: { response: 8, resolution: 48 },
  baixa: { response: 24, resolution: 120 },
} satisfies Record<
  Demand["priority"],
  { response: number; resolution: number }
>;

export function isDemandClosed(status: Demand["status"]) {
  return (
    status === "concluida" || status === "recusada" || status === "encerrada"
  );
}

export function demandSla(
  demand: Pick<
    Demand,
    | "priority"
    | "status"
    | "createdAt"
    | "firstResponseAt"
    | "resolutionStartedAt"
  >,
  now: Date,
) {
  const policy = slaHours[demand.priority];
  const responseDue = new Date(
    demand.createdAt.getTime() + policy.response * HOUR,
  );
  const resolutionDue = new Date(
    demand.resolutionStartedAt.getTime() + policy.resolution * HOUR,
  );
  const open = !isDemandClosed(demand.status);
  return {
    responseDue,
    resolutionDue,
    responseOverdue: open && !demand.firstResponseAt && responseDue <= now,
    resolutionOverdue: open && resolutionDue <= now,
  };
}
