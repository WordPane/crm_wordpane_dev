import { notFound } from "next/navigation";

import { ForbiddenError, type SessionUser } from "@/lib/access/permissions";
import { hasTeamModule, type TeamModule } from "@/lib/access/team-modules";

export function requireTeamModule(user: SessionUser, module: TeamModule) {
  if (!hasTeamModule(user, module)) throw new ForbiddenError();
}

export function assertModulePage(user: SessionUser, module: TeamModule) {
  if (!hasTeamModule(user, module)) notFound();
}
