import { executePostgresQuery } from '@/db/postgres/client';
import { executeMongoQuery } from '@/db/mongodb/client';
import type { DatabaseMode } from '@/types/editor';

export interface ExecutionResult {
  success: boolean;
  rows: unknown[];
  error?: string;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => `${JSON.stringify(key)}:${stableStringify(val)}`);
  return `{${entries.join(',')}}`;
}

export function normalizeRows(rows: unknown[]): string[] {
  return rows.map((row) => stableStringify(row)).sort();
}

export async function executeQuery(query: string, database: DatabaseMode): Promise<ExecutionResult> {
  if (database === 'postgresql') {
    const result = await executePostgresQuery(query);
    if (!result.success) {
      return { success: false, rows: [], error: result.error ?? 'Query failed.' };
    }
    return { success: true, rows: result.rows ?? [] };
  }

  const result = await executeMongoQuery(query);
  if (!result.success) {
    return { success: false, rows: [], error: result.error ?? 'Query failed.' };
  }
  return { success: true, rows: result.data ?? [] };
}

export function compareResults(
  userRows: unknown[],
  expectedRows: unknown[],
  ordered = false
): boolean {
  if (ordered) {
    if (userRows.length !== expectedRows.length) return false;
    return userRows.every((row, index) => stableStringify(row) === stableStringify(expectedRows[index]));
  }

  const userNormalized = normalizeRows(userRows);
  const expectedNormalized = normalizeRows(expectedRows);
  if (userNormalized.length !== expectedNormalized.length) return false;
  return userNormalized.every((row, index) => row === expectedNormalized[index]);
}
