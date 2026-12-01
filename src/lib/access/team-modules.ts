import type { UserRole } from "@/lib/auth/types";

export const teamModuleIds = [
  "agenda", "vendas", "orcamentos", "clientes", "contatos",
  "projetos", "tarefas", "demandas", "conhecimento", "financeiro",
] as const;

export type TeamModule = (typeof teamModuleIds)[number];

export const teamModuleLabels: Record<TeamModule, string> = {
  agenda: "Agenda e reuniões",
  vendas: "Funil de vendas",
  orcamentos: "Orçamentos",
  clientes: "Cadastro de clientes",
  contatos: "Contatos",
  projetos: "Projetos",
  tarefas: "Tarefas",
  demandas: "Demandas",
  conhecimento: "Base de conhecimento",
  financeiro: "Financeiro",
};

type ModuleAccess = { role: UserRole; allowedModules?: readonly string[] | null };

export function hasTeamModule(user: ModuleAccess, module: TeamModule): boolean {
  return user.role === "super_admin" || (
    user.role === "admin" && (user.allowedModules == null || user.allowedModules.includes(module))
  );
}

export function teamModuleForPath(path: string): TeamModule | null {
  const segment = /^\/admin\/([^/?#]+)/.exec(path)?.[1];
  return teamModuleIds.find((module) => module === segment) ?? null;
}

export function attachmentModule(owner: { taskId?: string | null; projectId?: string | null; demandId?: string | null }): TeamModule {
  if (owner.taskId) return "tarefas";
  if (owner.projectId) return "projetos";
  if (owner.demandId) return "demandas";
  return "orcamentos";
}
