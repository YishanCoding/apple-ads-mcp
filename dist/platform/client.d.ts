import type { PlatformConfig } from "./config.js";
import { PlatformWriteSafetyGate } from "./write-safety.js";
export declare class PlatformApiError extends Error {
    readonly status: number;
    readonly method: string;
    readonly path: string;
    readonly body: string;
    constructor(status: number, method: string, path: string, body: string);
}
export interface PlatformPagination {
    offset: number;
    pageSize: number;
    totalCount?: number;
}
export interface PlatformResponse<T> {
    result: T;
    pagination?: PlatformPagination;
}
export interface QueryFilter {
    field: string;
    operator: string;
    value?: unknown;
    ignoreCase?: boolean;
}
export interface QuerySort {
    field: string;
    order: "ASC" | "DESC";
}
export interface QueryPagination {
    offset?: number;
    pageSize?: number;
    fetchTotalCount?: boolean;
}
export interface QueryBody {
    filters?: QueryFilter[];
    sorting?: QuerySort[];
    pagination?: QueryPagination;
}
export declare class PlatformApiClient {
    private adAccountId;
    private readonly config;
    private readonly gate;
    private readonly tokenProvider;
    private readonly fetchImpl;
    constructor(config: PlatformConfig, dependencies?: {
        gate?: PlatformWriteSafetyGate;
        tokenProvider?: (config: PlatformConfig) => Promise<string>;
        fetchImpl?: typeof fetch;
    });
    confirmWrite(token: string, irreversiblePhrase?: string): void;
    getAdAccountId(): string | undefined;
    setAdAccountId(adAccountId: string): void;
    private requireAdAccountId;
    private needsScope;
    /**
     * Single-resource GET. Sends the `X-AP-Context: adAccountId=...` header
     * except for org-level endpoints (org/me, ad-accounts, advertiser-resources).
     */
    get<T>(path: string, params?: Record<string, string>): Promise<PlatformResponse<T>>;
    /** GET that always skips the X-AP-Context header — for org-scoped endpoints. */
    getOrg<T>(path: string, params?: Record<string, string>): Promise<PlatformResponse<T>>;
    post<T>(path: string, body?: unknown): Promise<PlatformResponse<T>>;
    put<T>(path: string, body?: unknown): Promise<PlatformResponse<T>>;
    delete<T>(path: string): Promise<PlatformResponse<T>>;
    /** POSTs to `${path}/query` with the given query body (filters/sorting/pagination). */
    query<T>(path: string, queryBody?: QueryBody): Promise<PlatformResponse<T[]>>;
    private request;
}
