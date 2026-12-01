import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";

import {
  ForbiddenError,
  requireTeamCompanyAccess,
  type SessionUser,
} from "@/lib/access/permissions";
import { db } from "@/lib/db";
import {
  attachments,
  companies,
  demandMessages,
  demands,
  kbArticles,
  kbReaders,
  projects,
  replyTemplates,
  tasks,
  users,
  type Demand,
  type KbArticle,
  type ReplyTemplate,
} from "@/lib/db/schema";

// ─────────────────────────── Demanda + conversa ───────────────────────────

export type DemandDetail = {
  demand: Demand;
  company: { id: string; name: string };
  project: { id: string; name: string } | null;
  author: { id: string; name: string } | null;
  task: { id: string; projectId: string; visibleToClient: boolean } | null;
  attachments: { id: string; fileName: string; fileSize: number; mimeType: string | null }[];
};

async function loadDemandDetail(id: string): Promise<DemandDetail | null> {
  const [row] = await db
    .select({
      demand: demands,
      companyName: sql<string>`coalesce(${companies.nomeFantasia}, ${companies.razaoSocial})`,
      projectId: projects.id,
      projectName: projects.name,
      authorId: users.id,
      authorName: users.name,
      taskId: tasks.id,
      taskProjectId: tasks.projectId,
      taskVisible: tasks.visibleToClient,
    })
    .from(demands)
    .innerJoin(companies, eq(demands.companyId, companies.id))
    .leftJoin(projects, and(eq(demands.projectId, projects.id), eq(projects.companyId, demands.companyId)))
    .leftJoin(users, eq(demands.createdBy, users.id))
    .leftJoin(tasks, and(eq(demands.taskId, tasks.id), sql`exists (
      select 1 from projects task_project where task_project.id = ${tasks.projectId}
        and task_project.company_id = ${demands.companyId}
    )`))
    .where(eq(demands.id, id))
    .limit(1);
  if (!row) return null;

  const files = await db
    .select({
      id: attachments.id,
      fileName: attachments.fileName,
      fileSize: attachments.fileSize,
      mimeType: attachments.mimeType,
    })
    .from(attachments)
    .where(eq(attachments.demandId, id))
    .orderBy(asc(attachments.createdAt));

  return {
    demand: { ...row.demand, taskId: row.taskId, projectId: row.projectId },
    company: { id: row.demand.companyId, name: row.companyName },
    project: row.projectId ? { id: row.projectId, name: row.projectName! } : null,
    author: row.authorId ? { id: row.authorId, name: row.authorName! } : null,
    task:
      row.taskId && row.taskProjectId
        ? { id: row.taskId, projectId: row.taskProjectId, visibleToClient: row.taskVisible! }
        : null,
    attachments: files,
  };
}

/** Demanda para a equipe (exige acesso à empresa). */
export async function getTeamDemand(user: SessionUser, id: string): Promise<DemandDetail | null> {
  const detail = await loadDemandDetail(id);
  if (!detail) return null;
  await requireTeamCompanyAccess(user, detail.company.id);
  return detail;
}

/** Demanda para o cliente (só da própria empresa). */
export async function getClientDemand(user: SessionUser, id: string): Promise<DemandDetail | null> {
  if (user.role !== "client" || !user.companyId) throw new ForbiddenError();
  const detail = await loadDemandDetail(id);
  if (!detail || detail.company.id !== user.companyId) return null;
  return detail;
}

export type DemandMessageItem = {
  id: string;
  body: string;
  internal: boolean;
  createdAt: Date;
  author: { id: string; name: string; role: string; avatarUrl: string | null } | null;
};

/** Mensagens em ordem cronológica; notas internas só quando `includeInternal`. */
export async function listDemandMessages(
  demandId: string,
  includeInternal: boolean,
): Promise<DemandMessageItem[]> {
  const conditions: SQL[] = [eq(demandMessages.demandId, demandId)];
  if (!includeInternal) conditions.push(eq(demandMessages.internal, false));
  const rows = await db
    .select({
      id: demandMessages.id,
      body: demandMessages.body,
      internal: demandMessages.internal,
      createdAt: demandMessages.createdAt,
      authorId: users.id,
      authorName: users.name,
      authorRole: users.role,
      authorAvatar: users.avatarUrl,
    })
    .from(demandMessages)
    .leftJoin(users, eq(demandMessages.authorId, users.id))
    .where(and(...conditions))
    .orderBy(asc(demandMessages.createdAt));
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    internal: r.internal,
    createdAt: r.createdAt,
    author: r.authorId
      ? {
          id: r.authorId,
          name: r.authorName!,
          role: r.authorRole!,
          avatarUrl: r.authorAvatar,
        }
      : null,
  }));
}

export type DemandThreadInfo = {
  messageCount: number;
  /** Quem escreveu a última mensagem visível ao cliente. */
  lastFrom: "client" | "team" | null;
};

/** Contagem e autor da última mensagem pública, por demanda. */
export async function demandThreadInfo(
  demandIds: string[],
): Promise<Map<string, DemandThreadInfo>> {
  const map = new Map<string, DemandThreadInfo>();
  if (demandIds.length === 0) return map;
  const rows = await db
    .select({
      demandId: demandMessages.demandId,
      count: sql<number>`count(*)::int`,
      lastRole: sql<string | null>`(array_agg(${users.role} order by ${demandMessages.createdAt} desc))[1]`,
    })
    .from(demandMessages)
    .leftJoin(users, eq(demandMessages.authorId, users.id))
    .where(and(inArray(demandMessages.demandId, demandIds), eq(demandMessages.internal, false)))
    .groupBy(demandMessages.demandId);
  for (const r of rows) {
    map.set(r.demandId, {
      messageCount: r.count,
      lastFrom: r.lastRole ? (r.lastRole === "client" ? "client" : "team") : null,
    });
  }
  return map;
}

// ─────────────────────────── Respostas prontas ───────────────────────────

export async function listReplyTemplates(): Promise<ReplyTemplate[]> {
  return db.select().from(replyTemplates).orderBy(asc(replyTemplates.title));
}

// ─────────────────────────── Base de conhecimento ───────────────────────────

export type KbArticleListItem = Pick<
  KbArticle,
  "id" | "title" | "slug" | "category" | "summary" | "published" | "views" | "helpfulYes" | "helpfulNo" | "updatedAt"
>;

const listColumns = {
  id: kbArticles.id,
  title: kbArticles.title,
  slug: kbArticles.slug,
  category: kbArticles.category,
  summary: kbArticles.summary,
  published: kbArticles.published,
  views: kbArticles.views,
  helpfulYes: kbArticles.helpfulYes,
  helpfulNo: kbArticles.helpfulNo,
  updatedAt: kbArticles.updatedAt,
};

export async function listKbArticles(opts: {
  publishedOnly: boolean;
  search?: string;
  category?: string;
}): Promise<KbArticleListItem[]> {
  const conditions: SQL[] = [];
  if (opts.publishedOnly) conditions.push(eq(kbArticles.published, true));
  if (opts.category) conditions.push(eq(kbArticles.category, opts.category));
  const q = opts.search?.trim();
  if (q) {
    const pattern = `%${q}%`;
    conditions.push(
      or(
        ilike(kbArticles.title, pattern),
        ilike(kbArticles.summary, pattern),
        ilike(kbArticles.body, pattern),
      )!,
    );
  }
  return db
    .select(listColumns)
    .from(kbArticles)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(kbArticles.category), asc(kbArticles.title));
}

export async function listKbCategories(publishedOnly: boolean): Promise<string[]> {
  const rows = await db
    .selectDistinct({ category: kbArticles.category })
    .from(kbArticles)
    .where(publishedOnly ? eq(kbArticles.published, true) : undefined)
    .orderBy(asc(kbArticles.category));
  return rows.map((r) => r.category);
}

export async function getKbArticleById(id: string): Promise<KbArticle | null> {
  const [row] = await db.select().from(kbArticles).where(eq(kbArticles.id, id)).limit(1);
  return row ?? null;
}

export async function getPublishedKbArticle(slug: string): Promise<KbArticle | null> {
  const [row] = await db
    .select()
    .from(kbArticles)
    .where(and(eq(kbArticles.slug, slug), eq(kbArticles.published, true)))
    .limit(1);
  return row ?? null;
}

/** Mais vistos (atalhos na home da ajuda). */
export async function listPopularKbArticles(limit = 5): Promise<KbArticleListItem[]> {
  return db
    .select(listColumns)
    .from(kbArticles)
    .where(eq(kbArticles.published, true))
    .orderBy(desc(kbArticles.views))
    .limit(limit);
}

export async function getKbVote(articleId: string, userId: string) {
  const [reader] = await db.select({ helpful: kbReaders.helpful }).from(kbReaders)
    .where(and(eq(kbReaders.articleId, articleId), eq(kbReaders.userId, userId)));
  return reader?.helpful ?? null;
}

export async function listPublishedArticleTitles() {
  return db.select({ title: kbArticles.title, slug: kbArticles.slug }).from(kbArticles)
    .where(eq(kbArticles.published, true)).orderBy(asc(kbArticles.title));
}
