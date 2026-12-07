import type { Prisma } from '@prisma/client';
import type { CatalogSort } from '@forge-loom/shared-types';
import { ApiError } from '../../utils/ApiError.js';
import type { ListCoursesQuery } from './course.validation.js';

/**
 * Builds the published-catalog query: search, filters, sorting and keyset
 * ("load more") pagination. Pure — unit-tested without a database.
 *
 * Pagination is keyset, not offset: each page continues strictly after the
 * last course of the previous one, ordered by (sort field, id). The id
 * tie-breaker means courses sharing a price, title or creation time are never
 * skipped or repeated between pages — the old createdAt-only cursor could
 * skip courses created in the same millisecond.
 */

type SortField = 'createdAt' | 'price' | 'title' | 'durationDays';

const SORTS: Record<CatalogSort, { field: SortField; direction: 'asc' | 'desc' }> = {
  newest: { field: 'createdAt', direction: 'desc' },
  price_asc: { field: 'price', direction: 'asc' },
  price_desc: { field: 'price', direction: 'desc' },
  title_asc: { field: 'title', direction: 'asc' },
  duration_asc: { field: 'durationDays', direction: 'asc' },
};

export const DEFAULT_CATALOG_SORT: CatalogSort = 'newest';
export const DEFAULT_CATALOG_LIMIT = 12;

/** The sort-field value of a course, as stored in a cursor. */
export interface CursorSource {
  id: string;
  createdAt: Date;
  price: Prisma.Decimal | number | string;
  title: string;
  durationDays: number;
}

interface CursorPayload {
  s: CatalogSort;
  v: string | number;
  id: string;
}

export function encodeCatalogCursor(sort: CatalogSort, course: CursorSource): string {
  const { field } = SORTS[sort];
  let value: string | number;
  if (field === 'createdAt') value = course.createdAt.toISOString();
  else if (field === 'price') value = course.price.toString();
  else if (field === 'title') value = course.title;
  else value = course.durationDays;
  const payload: CursorPayload = { s: sort, v: value, id: course.id };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

function invalidCursor(): ApiError {
  return new ApiError(400, 'Invalid or expired page cursor. Reload the catalog and try again.');
}

export function decodeCatalogCursor(cursor: string, sort: CatalogSort): CursorPayload {
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    (payload as CursorPayload).s !== sort ||
    typeof (payload as CursorPayload).id !== 'string'
  ) {
    // Includes a cursor from a different sort order: it can't be continued.
    throw invalidCursor();
  }
  const { v } = payload as CursorPayload;
  const field = SORTS[sort].field;
  const valid =
    field === 'durationDays'
      ? typeof v === 'number' && Number.isInteger(v)
      : field === 'createdAt'
        ? typeof v === 'string' && !Number.isNaN(Date.parse(v))
        : field === 'price'
          ? typeof v === 'string' && /^\d+(\.\d+)?$/.test(v)
          : typeof v === 'string';
  if (!valid) throw invalidCursor();
  return payload as CursorPayload;
}

/** Matching courses, ignoring pagination (also used for the total count). */
export function catalogWhere(query: ListCoursesQuery): Prisma.CourseWhereInput {
  const and: Prisma.CourseWhereInput[] = [{ status: 'published' }];
  if (query.deliveryMode) and.push({ deliveryMode: query.deliveryMode });
  if (query.price === 'free') and.push({ price: 0 });
  if (query.price === 'paid') and.push({ price: { gt: 0 } });
  const q = query.q?.trim();
  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ],
    });
  }
  return { AND: and };
}

export interface CatalogFindArgs {
  where: Prisma.CourseWhereInput;
  orderBy: Prisma.CourseOrderByWithRelationInput[];
  take: number;
  limit: number;
  sort: CatalogSort;
}

export function buildCatalogQuery(query: ListCoursesQuery): CatalogFindArgs {
  const sort = query.sort ?? DEFAULT_CATALOG_SORT;
  const limit = query.limit ?? DEFAULT_CATALOG_LIMIT;
  const { field, direction } = SORTS[sort];
  const base = catalogWhere(query);

  let where: Prisma.CourseWhereInput = base;
  if (query.cursor) {
    const cursor = decodeCatalogCursor(query.cursor, sort);
    const op = direction === 'asc' ? 'gt' : 'lt';
    const value = field === 'createdAt' ? new Date(cursor.v as string) : cursor.v;
    where = {
      AND: [
        base,
        {
          OR: [{ [field]: { [op]: value } }, { [field]: value, id: { [op]: cursor.id } }],
        },
      ],
    };
  }

  return {
    where,
    orderBy: [{ [field]: direction }, { id: direction }],
    take: limit + 1,
    limit,
    sort,
  };
}
