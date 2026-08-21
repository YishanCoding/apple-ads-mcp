import type { PlatformMoney } from "./types.js";
/** Wrapper used by every platform tool to convert errors to MCP error responses. */
export declare function handlePlatformError(err: unknown): {
    content: {
        type: "text";
        text: string;
    }[];
    isError: true;
};
/** Format a money object for display. */
export declare function formatMoney(m: PlatformMoney | null | undefined): string;
/**
 * Build a query body for POST /query endpoints.
 * Mirrors the v5 buildSelector helper but targets the Platform API shape
 * (filters/sorting/pagination with field+operator+value).
 */
export declare function buildPlatformQuery(params: {
    limit?: number;
    offset?: number;
    sortBy?: string;
    sortOrder?: "ASC" | "DESC";
    conditions?: Array<{
        field: string;
        operator: string;
        value?: unknown;
        ignoreCase?: boolean;
    }>;
}): {
    filters?: Array<{
        field: string;
        operator: string;
        value: unknown;
        ignoreCase?: boolean;
    }>;
    sorting?: Array<{
        field: string;
        order: "ASC" | "DESC";
    }>;
    pagination?: {
        offset: number;
        pageSize: number;
        fetchTotalCount: boolean;
    };
};
/** Convenience for tools that need to build a report request body. */
export declare function buildPlatformReportRequest(params: {
    startTime: string;
    endTime: string;
    granularity?: "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY";
    groupBy?: string[];
    conditions?: Array<{
        field: string;
        operator: string;
        values: string[];
    }>;
    orderBy?: Array<{
        field: string;
        sortOrder: "ASCENDING" | "DESCENDING";
    }>;
    limit?: number;
    returnRowTotals?: boolean;
    returnGrandTotals?: boolean;
}): Record<string, unknown>;
