import type { PlatformMoney } from "./types.js";
import { PlatformApiError } from "./client.js";

/** Wrapper used by every platform tool to convert errors to MCP error responses. */
export function handlePlatformError(err: unknown): { content: { type: "text"; text: string }[]; isError: true } {
  if (err instanceof PlatformApiError) {
    const hint =
      err.status === 401 ? "Check your Platform API credentials."
      : err.status === 403 ? "Check ad account permissions (X-AP-Context)."
      : err.status === 404 ? "The resource was not found. Verify the ID is correct."
      : err.status === 429 ? "Rate limited. Try again in a moment."
      : "";
    return {
      content: [{ type: "text", text: `Platform API Error (${err.status}): ${err.body}${hint ? `\n${hint}` : ""}` }],
      isError: true,
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

/** Format a money object for display. */
export function formatMoney(m: PlatformMoney | null | undefined): string {
  if (!m || m.amount == null || m.currency == null) return "N/A";
  const amount = parseFloat(m.amount);
  if (isNaN(amount)) return "N/A";
  return `${m.currency} ${amount.toFixed(2)}`;
}

/**
 * Build a query body for POST /query endpoints.
 * Mirrors the v5 buildSelector helper but targets the Platform API shape
 * (filters/sorting/pagination with field+operator+value).
 */
export function buildPlatformQuery(params: {
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortOrder?: "ASC" | "DESC";
  conditions?: Array<{ field: string; operator: string; value?: unknown; ignoreCase?: boolean }>;
}): {
  filters?: Array<{ field: string; operator: string; value: unknown; ignoreCase?: boolean }>;
  sorting?: Array<{ field: string; order: "ASC" | "DESC" }>;
  pagination?: { offset: number; pageSize: number; fetchTotalCount: boolean };
} {
  const query: {
    filters?: Array<{ field: string; operator: string; value: unknown; ignoreCase?: boolean }>;
    sorting?: Array<{ field: string; order: "ASC" | "DESC" }>;
    pagination?: { offset: number; pageSize: number; fetchTotalCount: boolean };
  } = {};
  if (params.conditions?.length) {
    query.filters = params.conditions.map((c) => ({
      field: c.field,
      operator: c.operator,
      value: c.value,
      ...(c.ignoreCase !== undefined ? { ignoreCase: c.ignoreCase } : {}),
    }));
  }
  if (params.sortBy) {
    query.sorting = [{ field: params.sortBy, order: params.sortOrder ?? "DESC" }];
  }
  query.pagination = {
    offset: params.offset ?? 0,
    pageSize: params.limit ?? 50,
    fetchTotalCount: true,
  };
  return query;
}

/** Convenience for tools that need to build a report request body. */
export function buildPlatformReportRequest(params: {
  startTime: string;
  endTime: string;
  granularity?: "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY";
  groupBy?: string[];
  conditions?: Array<{ field: string; operator: string; values: string[] }>;
  orderBy?: Array<{ field: string; sortOrder: "ASCENDING" | "DESCENDING" }>;
  limit?: number;
  returnRowTotals?: boolean;
  returnGrandTotals?: boolean;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    startTime: params.startTime,
    endTime: params.endTime,
    granularity: params.granularity ?? "DAILY",
    ...(params.groupBy?.length ? { groupBy: params.groupBy } : {}),
  };
  if (params.conditions?.length || params.orderBy?.length) {
    body.selector = {
      ...(params.conditions?.length ? { conditions: params.conditions } : {}),
      ...(params.orderBy?.length ? { orderBy: params.orderBy } : {}),
      ...(params.limit ? { pagination: { offset: 0, limit: params.limit } } : {}),
    };
  }
  if (params.returnRowTotals) body.returnRowTotals = true;
  if (params.returnGrandTotals) body.returnGrandTotals = true;
  return body;
}
