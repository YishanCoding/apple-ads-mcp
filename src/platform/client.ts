import { getPlatformAccessToken } from "./auth.js";
import type { PlatformConfig } from "./config.js";
import { isMutatingRequest, PlatformWriteSafetyGate } from "./write-safety.js";

const BASE_URL = "https://api.ads.apple.com/v1";
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * Endpoints that never require ad account scope. Requests to these paths
 * must not send the `X-AP-Context: adAccountId=...` header.
 */
const NO_SCOPE_PREFIXES = [
  "/org/me",
  "/me",
  "/ad-accounts",
  "/advertiser-resources",
];

export class PlatformApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly method: string,
    public readonly path: string,
    public readonly body: string,
  ) {
    super(`Platform API error: ${method} ${path} returned ${status}: ${body}`);
  }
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

export class PlatformApiClient {
  private adAccountId: string | undefined;
  private readonly config: PlatformConfig;
  private readonly gate: PlatformWriteSafetyGate;
  private readonly tokenProvider: (config: PlatformConfig) => Promise<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(config: PlatformConfig, dependencies: {
    gate?: PlatformWriteSafetyGate;
    tokenProvider?: (config: PlatformConfig) => Promise<string>;
    fetchImpl?: typeof fetch;
  } = {}) {
    this.config = config;
    this.adAccountId = config.adAccountId;
    this.gate = dependencies.gate ?? new PlatformWriteSafetyGate();
    this.tokenProvider = dependencies.tokenProvider ?? getPlatformAccessToken;
    this.fetchImpl = dependencies.fetchImpl ?? fetch;
  }

  confirmWrite(token: string, irreversiblePhrase?: string): void {
    this.gate.confirm(token, irreversiblePhrase);
  }

  getAdAccountId(): string | undefined {
    return this.adAccountId;
  }

  setAdAccountId(adAccountId: string): void {
    this.adAccountId = adAccountId;
  }

  private requireAdAccountId(): string {
    if (!this.adAccountId) {
      throw new Error(
        "No ad account selected. Use list_ad_accounts to see available ad accounts, then platform_set_ad_account to select one."
      );
    }
    return this.adAccountId;
  }

  private needsScope(path: string): boolean {
    return !NO_SCOPE_PREFIXES.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    );
  }

  /**
   * Single-resource GET. Sends the `X-AP-Context: adAccountId=...` header
   * except for org-level endpoints (org/me, ad-accounts, advertiser-resources).
   */
  async get<T>(
    path: string,
    params?: Record<string, string>,
  ): Promise<PlatformResponse<T>> {
    const url = new URL(`${BASE_URL}${path}`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }
    return this.request<T>("GET", path, url.toString(), undefined, this.needsScope(path));
  }

  /** GET that always skips the X-AP-Context header — for org-scoped endpoints. */
  async getOrg<T>(
    path: string,
    params?: Record<string, string>,
  ): Promise<PlatformResponse<T>> {
    const url = new URL(`${BASE_URL}${path}`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }
    return this.request<T>("GET", path, url.toString(), undefined, false);
  }

  async post<T>(path: string, body?: unknown): Promise<PlatformResponse<T>> {
    return this.request<T>("POST", path, `${BASE_URL}${path}`, body);
  }

  async put<T>(path: string, body?: unknown): Promise<PlatformResponse<T>> {
    return this.request<T>("PUT", path, `${BASE_URL}${path}`, body);
  }

  async delete<T>(path: string): Promise<PlatformResponse<T>> {
    return this.request<T>("DELETE", path, `${BASE_URL}${path}`);
  }

  /** POSTs to `${path}/query` with the given query body (filters/sorting/pagination). */
  async query<T>(
    path: string,
    queryBody?: QueryBody,
  ): Promise<PlatformResponse<T[]>> {
    return this.request<T[]>(
      "POST",
      `${path}/query`,
      `${BASE_URL}${path}/query`,
      queryBody,
    );
  }

  private async request<T>(
    method: string,
    path: string,
    url: string,
    body?: unknown,
    includeScope = true,
    attempt = 1,
    writeAuthorized = false,
  ): Promise<PlatformResponse<T>> {
    if (!writeAuthorized) this.gate.assertAuthorized(method, path, body);
    const token = await this.tokenProvider(this.config);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    if (includeScope) {
      headers["X-AP-Context"] = `adAccountId=${this.requireAdAccountId()}`;
    }

    const response = await this.fetchImpl(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const retryableRead = !isMutatingRequest(method, path)
      && attempt < MAX_RETRIES
      && (response.status === 429 || response.status >= 500);
    if (retryableRead) {
      const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt - 1);
      console.error(
        `[platform] ${method} ${path} returned ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`
      );
      await sleep(delay);
      return this.request<T>(method, path, url, body, includeScope, attempt + 1, true);
    }

    if (!response.ok) {
      const text = await response.text();
      throw new PlatformApiError(response.status, method, path, text);
    }

    return (await response.json()) as PlatformResponse<T>;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
