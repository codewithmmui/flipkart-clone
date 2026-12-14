import { Injectable } from '@nestjs/common';
import { Prisma } from '@kartzy/database';
import { PrismaService } from '../../common/core';

/**
 * Search abstraction. The default implementation uses PostgreSQL full-text search
 * (weighted tsvector maintained by a trigger) plus pg_trgm for typo tolerance and
 * partial matches. An Elasticsearch/OpenSearch engine can implement the same
 * interface and be bound to SEARCH_ENGINE without touching callers.
 */
export interface SearchHit { id: string; score: number }
export interface SearchEngine {
  match(q: string, limit?: number): Promise<SearchHit[]>;
  suggestProducts(q: string, limit?: number): Promise<Array<{ id: string; slug: string; title: string; image: string | null; category: string }>>;
}
export const SEARCH_ENGINE = 'SEARCH_ENGINE';

export function normaliseQuery(q: string): string {
  return q.toLowerCase().replace(/[^\p{L}\p{N}\s.&'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** "red shi" -> "red:* & shi:*" (prefix match on every token) */
function prefixTsQuery(q: string): string {
  return q.split(' ').filter(Boolean).map((t) => t.replace(/[':&|!()<>*\\]/g, '')).filter(Boolean).map((t) => `${t}:*`).join(' & ');
}

@Injectable()
export class PostgresSearchEngine implements SearchEngine {
  constructor(private prisma: PrismaService) {}

  async match(raw: string, limit = 1500): Promise<SearchHit[]> {
    const q = normaliseQuery(raw);
    if (!q) return [];
    const prefix = prefixTsQuery(q);
    // 1) full-text with prefix matching, weighted by field
    const exact = await this.prisma.$queryRaw<SearchHit[]>(Prisma.sql`
      SELECT id, (ts_rank_cd("searchVector", to_tsquery('simple', ${prefix})) * 4 + similarity("searchText", ${q}))::float AS score
      FROM "Product"
      WHERE status = 'ACTIVE' AND "searchVector" @@ to_tsquery('simple', ${prefix})
      ORDER BY score DESC LIMIT ${limit}`);
    if (exact.length) return exact;
    // 2) typo tolerance: trigram word similarity on each token, all tokens must be close to something
    const tokens = q.split(' ').filter((t) => t.length > 1).slice(0, 5);
    if (!tokens.length) return [];
    const conds = tokens.map((t) => Prisma.sql`word_similarity(${t}, "searchText") > 0.45`);
    return this.prisma.$queryRaw<SearchHit[]>(Prisma.sql`
      SELECT id, (${Prisma.join(tokens.map((t) => Prisma.sql`word_similarity(${t}, "searchText")`), ' + ')})::float AS score
      FROM "Product"
      WHERE status = 'ACTIVE' AND ${Prisma.join(conds, ' AND ')}
      ORDER BY score DESC LIMIT ${limit}`);
  }

  async suggestProducts(raw: string, limit = 6) {
    const q = normaliseQuery(raw);
    if (!q) return [];
    const prefix = prefixTsQuery(q);
    return this.prisma.$queryRaw<Array<{ id: string; slug: string; title: string; image: string | null; category: string }>>(Prisma.sql`
      SELECT p.id, p.slug, p.title, c.name AS category,
        (SELECT url FROM "ProductImage" i WHERE i."productId" = p.id ORDER BY position LIMIT 1) AS image
      FROM "Product" p JOIN "Category" c ON c.id = p."categoryId"
      WHERE p.status = 'ACTIVE' AND (p."searchVector" @@ to_tsquery('simple', ${prefix}) OR word_similarity(${q}, p."searchText") > 0.5)
      ORDER BY (p."searchVector" @@ to_tsquery('simple', ${prefix})) DESC, word_similarity(${q}, lower(p.title)) DESC, p.popularity DESC
      LIMIT ${limit}`);
  }
}
