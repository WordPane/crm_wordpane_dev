import { asc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { companyTags, dealTags, tags } from "@/lib/db/schema";

export type TagItem = { id: string; name: string; color: string };

export type TagWithUsage = TagItem & { dealCount: number; companyCount: number };

/** Todas as etiquetas, em ordem alfabética. */
export async function listTags(): Promise<TagItem[]> {
  return db
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .orderBy(asc(tags.name));
}

/** Etiquetas com quantas oportunidades e clientes usam cada uma. */
export async function listTagsWithUsage(): Promise<TagWithUsage[]> {
  return db
    .select({
      id: tags.id,
      name: tags.name,
      color: tags.color,
      dealCount: sql<number>`(select count(*)::int from ${dealTags} where ${dealTags.tagId} = ${tags.id})`,
      companyCount: sql<number>`(select count(*)::int from ${companyTags} where ${companyTags.tagId} = ${tags.id})`,
    })
    .from(tags)
    .orderBy(asc(tags.name));
}

/** Etiquetas de cada oportunidade (mapa dealId → etiquetas). */
export async function tagsByDeal(dealIds: string[]): Promise<Map<string, TagItem[]>> {
  const map = new Map<string, TagItem[]>();
  if (dealIds.length === 0) return map;
  const rows = await db
    .select({ ownerId: dealTags.dealId, id: tags.id, name: tags.name, color: tags.color })
    .from(dealTags)
    .innerJoin(tags, eq(dealTags.tagId, tags.id))
    .where(inArray(dealTags.dealId, dealIds))
    .orderBy(asc(tags.name));
  for (const { ownerId, ...tag } of rows) {
    const list = map.get(ownerId) ?? [];
    list.push(tag);
    map.set(ownerId, list);
  }
  return map;
}

/** Etiquetas de cada cliente (mapa companyId → etiquetas). */
export async function tagsByCompany(
  companyIds: string[],
): Promise<Map<string, TagItem[]>> {
  const map = new Map<string, TagItem[]>();
  if (companyIds.length === 0) return map;
  const rows = await db
    .select({ ownerId: companyTags.companyId, id: tags.id, name: tags.name, color: tags.color })
    .from(companyTags)
    .innerJoin(tags, eq(companyTags.tagId, tags.id))
    .where(inArray(companyTags.companyId, companyIds))
    .orderBy(asc(tags.name));
  for (const { ownerId, ...tag } of rows) {
    const list = map.get(ownerId) ?? [];
    list.push(tag);
    map.set(ownerId, list);
  }
  return map;
}
