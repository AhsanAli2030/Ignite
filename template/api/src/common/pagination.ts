export interface PaginatedResponse<T> { data: T[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
export function paginate<T>(rows: T[], page = 1, limit = 10): PaginatedResponse<T> {
  const total = rows.length; const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  return { data: rows.slice(start, start + limit), pagination: { page, limit, total, totalPages } };
}
