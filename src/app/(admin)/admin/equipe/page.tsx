import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { TeamManager } from "@/components/team/team-manager";
import { requireUser } from "@/lib/access/permissions";
import {
  listAllCompaniesForSelect,
  listTeamUsers,
} from "@/lib/queries/team";

export const metadata: Metadata = { title: "Equipe" };

export default async function TeamPage() {
  const user = await requireUser();
  if (user.role !== "super_admin") redirect("/admin/dashboard");

  const [members, companies] = await Promise.all([
    listTeamUsers(user),
    listAllCompaniesForSelect(user),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Equipe"
        description="Gerencie os usuários da equipe e defina quais clientes e módulos cada pessoa pode acessar."
      />

      <TeamManager
        members={members}
        companies={companies}
        currentUserId={user.id}
      />
    </div>
  );
}
