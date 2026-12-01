import type { ProjectPlanBalance } from "@/lib/queries/maintenance";
import type { UsageKind } from "@/lib/validations/maintenance";

export function lowQuotaKinds(balance: ProjectPlanBalance): UsageKind[] {
  if (balance.status !== "active" || !balance.coveredProjects.length) return [];
  return (["adjustment", "page"] as const).filter(kind => {
    if (balance.available[kind] > 1) return false;
    const included = balance.monthly[kind].limit > 0 || balance.packages.some(pkg =>
      pkg.status === "active" && (kind === "adjustment" ? pkg.adjustmentsTotal : pkg.pagesTotal) > 0);
    return included;
  });
}

export function lowQuotaLabel(kind: UsageKind, remaining: number) {
  if (kind === "adjustment") return remaining ? "Resta 1 ajuste" : "Saldo de ajustes esgotado";
  return remaining ? "Resta 1 página" : "Saldo de páginas esgotado";
}
