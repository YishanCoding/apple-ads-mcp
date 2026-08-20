import type { Config } from "../config.js";
import { getAccessToken } from "../auth/oauth.js";
import {
  assertKeywordBidAllowed,
  isMutatingRequest,
  PlatformWriteSafetyGate,
} from "../platform/write-safety.js";
import type { ApiResponse, Campaign } from "../types/apple-ads.js";

const BASE_URL = "https://api.searchads.apple.com/api/v5";
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 30_000;

export class AppleAdsApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly method: string,
    public readonly path: string,
    public readonly body: string,
  ) {
    super(`Apple Ads API error: ${method} ${path} returned ${status}: ${body}`);
  }
}

export class AppleAdsClient {
  private orgId: string | undefined;
  private readonly gate: PlatformWriteSafetyGate;
  private readonly tokenProvider: (config: Config) => Promise<string>;
  private readonly fetchImpl: typeof fetch;

  constructor(private config: Config, dependencies: {
    gate?: PlatformWriteSafetyGate;
    tokenProvider?: (config: Config) => Promise<string>;
    fetchImpl?: typeof fetch;
  } = {}) {
    this.orgId = config.orgId;
    this.gate = dependencies.gate ?? new PlatformWriteSafetyGate();
    this.tokenProvider = dependencies.tokenProvider ?? getAccessToken;
    this.fetchImpl = dependencies.fetchImpl ?? fetch;
  }

  getOrgId(): string | undefined {
    return this.orgId;
  }

  setOrgId(orgId: string): void {
    this.orgId = orgId;
  }

  private requireOrgId(): string {
    if (!this.orgId) {
      throw new Error(
        "No organization selected. Use list_organizations to see available orgs, then switch_organization to select one."
      );
    }
    return this.orgId;
  }

  async get<T>(path: string, params?: Record<string, string>, options?: { skipOrgHeader?: boolean }): Promise<T> {
    const url = new URL(`${BASE_URL}${path}`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }
    return this.request<T>("GET", url.toString(), undefined, 1, options?.skipOrgHeader);
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", `${BASE_URL}${path}`, body);
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PUT", `${BASE_URL}${path}`, body);
  }

  async postBid<T>(path: string, campaignId: number, body: unknown): Promise<T> {
    await this.assertCampaignBidPolicy(campaignId);
    return this.request<T>("POST", `${BASE_URL}${path}`, body, 1, false, false, true);
  }

  async putBid<T>(path: string, campaignId: number, body: unknown): Promise<T> {
    await this.assertCampaignBidPolicy(campaignId);
    return this.request<T>("PUT", `${BASE_URL}${path}`, body, 1, false, false, true);
  }

  async delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", `${BASE_URL}${path}`);
  }

  private async assertCampaignBidPolicy(campaignId: number): Promise<void> {
    const response = await this.get<ApiResponse<Campaign>>(`/campaigns/${campaignId}`);
    assertKeywordBidAllowed(response.data);
  }

  private async request<T>(
    method: string,
    url: string,
    body?: unknown,
    attempt = 1,
    skipOrgHeader = false,
    writeAuthorized = false,
    bidPolicyAuthorized = false,
  ): Promise<T> {
    const path = new URL(url).pathname.replace(/^\/api\/v5/, "");
    assertLegacyBidRouteSafe(method, body, bidPolicyAuthorized);
    if (!writeAuthorized) this.gate.assertAuthorized(method, path, body);
    const token = await this.tokenProvider(this.config);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    if (!skipOrgHeader) {
      headers["X-AP-Context"] = `orgId=${this.requireOrgId()}`;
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
        `[api] ${method} ${url} returned ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`
      );
      await sleep(delay);
      return this.request<T>(method, url, body, attempt + 1, skipOrgHeader, true, bidPolicyAuthorized);
    }

    if (response.status === 204 || response.headers.get("content-length") === "0") {
      return {} as T;
    }

    if (!response.ok) {
      const text = await response.text();
      throw new AppleAdsApiError(response.status, method, url, text);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return (await response.json()) as T;
    }
    return (await response.text()) as unknown as T;
  }
}

function assertLegacyBidRouteSafe(
  method: string,
  body: unknown,
  bidPolicyAuthorized: boolean,
): void {
  if (method.toUpperCase() === "GET" || !containsBidField(body) || bidPolicyAuthorized) return;
  throw new Error(
    "Legacy v5 bid route is disabled without campaign policy verification. Use postBid/putBid, which requires MANUAL_CPT + APPSTORE_SEARCH_RESULTS.",
  );
}

function containsBidField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsBidField);
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(
    ([key, item]) => key === "bidAmount" || key === "defaultBidAmount" || containsBidField(item),
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
