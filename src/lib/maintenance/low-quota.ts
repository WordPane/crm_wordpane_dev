import type { ProjectPlanBalance } from "@/lib/queries/maintenance";
import type { UsageKind } from "@/lib/validations/maintenance";

export function lowQuotaKinds(balance: ProjectPlanBalance, threshold: number): UsageKind[] {
  if (balance.status !== "active" || !balance.coveredProjects.length) return [];
  return (["adjustment", "page"] as const).filter(kind => {
    if (balance.available[kind] > threshold) return false;
    const included = balance.monthly[kind].limit > 0 || balance.packages.some(pkg =>
      pkg.status === "active" && (kind === "adjustment" ? pkg.adjustmentsTotal : pkg.pagesTotal) > 0);
    return included;
  });
}

export function lowQuotaLabel(kind: UsageKind, remaining: number) {
  if (remaining === 0) return kind === "adjustment" ? "Saldo de ajustes esgotado" : "Saldo de páginas esgotado";
  const unit = kind === "adjustment" ? (remaining === 1 ? "ajuste" : "ajustes") : (remaining === 1 ? "página" : "páginas");
  return `${remaining === 1 ? "Resta" : "Restam"} ${remaining} ${unit}`;
}
