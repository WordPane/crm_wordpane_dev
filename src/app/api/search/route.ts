import { hasTeamModule } from "@/lib/access/team-modules";
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { NextResponse, type NextRequest } from "next/server";

import {
  ForbiddenError,
  requireTeam,
  requireUser,
  inColumn,
  visibleProjectScope,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { dealScope } from "@/lib/queries/deals";
import {
  attachments,
  comments,
  companies,
  contacts,
  deals,
  demands,
  projects,
  quotes,
  tasks,
  users,
} from "@/lib/db/schema";

export type SearchResultItem = {
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
};

export type SearchResults = {
  deals: SearchResultItem[];
  companies: SearchResultItem[];
  contacts: SearchResultItem[];
  projects: SearchResultItem[];
  tasks: SearchResultItem[];
  demands: SearchResultItem[];
  users: SearchResultItem[];
  files: SearchResultItem[];
};

const EMPTY: SearchResults = {
  deals: [],
  companies: [],
  contacts: [],
  projects: [],
  tasks: [],
  demands: [],
  users: [],
  files: [],
};

const companyNameSql = sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`;

/**
 * GET /api/search?q=... — pesquisa global do admin (paleta Cmd+K).
 * Respeita o escopo de cada módulo, com até cinco resultados por grupo.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    requireTeam(user);

    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q.length < 2) return NextResponse.json(EMPTY);

    const scope = await visibleProjectScope(user);
    const projectScope = scope
      ? or(inColumn(projects.companyId, scope.companyIds), inColumn(projects.id, scope.projectIds))
      : undefined;

    const pattern = `%${q}%`;
    const taskProjects = alias(projects, "task_projects");
    const dealsScope = await dealScope(user);

    const [dealRows, contactRows] = await Promise.all([
      !hasTeamModule(user, "vendas") ? [] : db
        .select({
          id: deals.id,
          title: deals.title,
          contactName: deals.contactName,
          companyName: companyNameSql,
        })
        .from(deals)
        .leftJoin(companies, eq(deals.companyId, companies.id))
        .where(
          and(
            or(
              ilike(deals.title, pattern),
              ilike(deals.contactName, pattern),
              ilike(deals.contactCompany, pattern),
              ilike(deals.contactEmail, pattern),
              ilike(deals.contactPhone, pattern),
            ),
            dealsScope,
          ),
        )
        .orderBy(desc(deals.updatedAt))
        .limit(5),
      !hasTeamModule(user, "contatos") ? [] : db
        .select({
          id: contacts.id,
          name: contacts.name,
          position: contacts.position,
          companyId: contacts.companyId,
          companyName: companyNameSql,
        })
        .from(contacts)
        .innerJoin(companies, eq(contacts.companyId, companies.id))
        .where(
          and(
            or(
              ilike(contacts.name, pattern),
              ilike(contacts.email, pattern),
              ilike(contacts.phone, pattern),
            ),
            scope ? inColumn(contacts.companyId, scope.companyIds) : undefined,
          ),
        )
        .orderBy(asc(contacts.name))
        .limit(5),
    ]);

    const [companyRows, projectRows, taskRows, commentRows, demandRows, userRows, fileRows] =
      await Promise.all([
        !hasTeamModule(user, "clientes") ? [] : db
          .select({ id: companies.id, name: companyNameSql, cnpj: companies.cnpj, cidade: companies.cidade })
          .from(companies)
          .where(
            and(
              or(
                ilike(companies.nomeFantasia, pattern),
                ilike(companies.razaoSocial, pattern),
                ilike(companies.cnpj, pattern),
              ),
              scope ? inColumn(companies.id, scope.companyIds) : undefined,
            ),
          )
          .orderBy(asc(companies.nomeFantasia))
          .limit(5),
        !hasTeamModule(user, "projetos") ? [] : db
          .select({ id: projects.id, name: projects.name, companyName: companyNameSql })
          .from(projects)
          .innerJoin(companies, eq(projects.companyId, companies.id))
          .where(
            and(
              ilike(projects.name, pattern),
              projectScope,
            ),
          )
          .orderBy(asc(projects.name))
          .limit(5),
        !hasTeamModule(user, "tarefas") ? [] : db
          .select({ id: tasks.id, title: tasks.title, projectName: projects.name })
          .from(tasks)
          .innerJoin(projects, eq(tasks.projectId, projects.id))
          .where(
            and(
              ilike(tasks.title, pattern),
              projectScope,
            ),
          )
          .orderBy(asc(tasks.title))
          .limit(5),
        !hasTeamModule(user, "tarefas") ? [] : db
          .select({
            id: comments.id,
            body: comments.body,
            taskId: tasks.id,
            taskTitle: tasks.title,
          })
          .from(comments)
          .innerJoin(tasks, eq(comments.taskId, tasks.id))
          .innerJoin(projects, eq(tasks.projectId, projects.id))
          .where(
            and(
              ilike(comments.body, pattern),
              projectScope,
            ),
          )
          .orderBy(desc(comments.createdAt))
          .limit(5),
        !hasTeamModule(user, "demandas") ? [] : db
          .select({ id: demands.id, title: demands.title, companyName: companyNameSql })
          .from(demands)
          .innerJoin(companies, eq(demands.companyId, companies.id))
          .where(
            and(
              ilike(demands.title, pattern),
              scope ? inColumn(demands.companyId, scope.companyIds) : undefined,
            ),
          )
          .orderBy(desc(demands.createdAt))
          .limit(5),
        user.role !== "super_admin" ? Promise.resolve([]) : db
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .where(
            and(
              isNull(users.deletedAt),
              or(eq(users.role, "super_admin"), eq(users.role, "admin")),
              or(ilike(users.name, pattern), ilike(users.email, pattern)),
            ),
          )
          .orderBy(asc(users.name))
          .limit(5),
        db
          .select({
            id: attachments.id,
            fileName: attachments.fileName,
            projectName: projects.name,
            taskProjectName: taskProjects.name,
            demandTitle: demands.title,
            quoteTitle: quotes.title,
          })
          .from(attachments)
          .leftJoin(projects, eq(attachments.projectId, projects.id))
          .leftJoin(tasks, eq(attachments.taskId, tasks.id))
          .leftJoin(taskProjects, eq(tasks.projectId, taskProjects.id))
          .leftJoin(demands, eq(attachments.demandId, demands.id))
          .leftJoin(quotes, eq(attachments.quoteId, quotes.id))
          .where(
            and(
              ilike(attachments.fileName, pattern),
              or(sql`false`,
                hasTeamModule(user, "projetos") ? isNotNull(attachments.projectId) : undefined,
                hasTeamModule(user, "tarefas") ? isNotNull(attachments.taskId) : undefined,
                hasTeamModule(user, "demandas") ? isNotNull(attachments.demandId) : undefined,
                hasTeamModule(user, "orcamentos") ? isNotNull(attachments.quoteId) : undefined,
              ),
              scope
                ? or(
                    projectScope,
                    inColumn(taskProjects.id, scope.projectIds),
                    inColumn(taskProjects.companyId, scope.companyIds),
                    inColumn(demands.companyId, scope.companyIds),
                    inColumn(quotes.companyId, scope.companyIds),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(attachments.createdAt))
          .limit(5),
      ]);

    // Comentários entram no grupo de tarefas (link para a tarefa), sem duplicar hrefs
    const taskItems: SearchResultItem[] = taskRows.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.projectName,
      href: `/admin/tarefas/${r.id}`,
    }));
    const seenHrefs = new Set(taskItems.map((i) => i.href));
    for (const c of commentRows) {
      if (taskItems.length >= 5) break;
      const href = `/admin/tarefas/${c.taskId}`;
      if (seenHrefs.has(href)) continue;
      seenHrefs.add(href);
      taskItems.push({
        id: c.id,
        title: c.taskTitle,
        subtitle: `Comentário: "${c.body.slice(0, 80)}"`,
        href,
      });
    }

    const results: SearchResults = {
      deals: dealRows.map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: [r.contactName, r.companyName].filter(Boolean).join(" · "),
        href: `/admin/vendas/${r.id}`,
      })),
      contacts: contactRows.map((r) => ({
        id: r.id,
        title: r.name,
        subtitle: [r.position, r.companyName].filter(Boolean).join(" · "),
        href: hasTeamModule(user, "clientes")
          ? `/admin/clientes/${r.companyId}?tab=contatos`
          : `/admin/contatos?q=${encodeURIComponent(r.name)}`,
      })),
      companies: companyRows.map((r) => ({
        id: r.id,
        title: r.name,
        subtitle: r.cnpj ?? r.cidade,
        href: `/admin/clientes/${r.id}`,
      })),
      projects: projectRows.map((r) => ({
        id: r.id,
        title: r.name,
        subtitle: r.companyName,
        href: `/admin/projetos/${r.id}`,
      })),
      tasks: taskItems,
      demands: demandRows.map((r) => ({
        id: r.id,
        title: r.title,
        subtitle: r.companyName,
        href: `/admin/demandas/${r.id}`,
      })),
      users: userRows.map((r) => ({
        id: r.id,
        title: r.name,
        subtitle: r.email,
        href: "/admin/equipe",
      })),
      files: fileRows.map((r) => ({
        id: r.id,
        title: r.fileName,
        subtitle: r.taskProjectName ?? r.projectName ?? r.demandTitle ?? r.quoteTitle,
        href: `/api/files/${r.id}`,
      })),
    };

    return NextResponse.json(results);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
}
