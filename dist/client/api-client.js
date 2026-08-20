import { getAccessToken } from "../auth/oauth.js";
import { assertKeywordBidAllowed, isMutatingRequest, PlatformWriteSafetyGate, } from "../platform/write-safety.js";
const BASE_URL = "https://api.searchads.apple.com/api/v5";
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 30_000;
export class AppleAdsApiError extends Error {
    status;
    method;
    path;
    body;
    constructor(status, method, path, body) {
        super(`Apple Ads API error: ${method} ${path} returned ${status}: ${body}`);
        this.status = status;
        this.method = method;
        this.path = path;
        this.body = body;
    }
}
export class AppleAdsClient {
    config;
    orgId;
    gate;
    tokenProvider;
    fetchImpl;
    constructor(config, dependencies = {}) {
        this.config = config;
        this.orgId = config.orgId;
        this.gate = dependencies.gate ?? new PlatformWriteSafetyGate();
        this.tokenProvider = dependencies.tokenProvider ?? getAccessToken;
        this.fetchImpl = dependencies.fetchImpl ?? fetch;
    }
    getOrgId() {
        return this.orgId;
    }
    setOrgId(orgId) {
        this.orgId = orgId;
    }
    requireOrgId() {
        if (!this.orgId) {
            throw new Error("No organization selected. Use list_organizations to see available orgs, then switch_organization to select one.");
        }
        return this.orgId;
    }
    async get(path, params, options) {
        const url = new URL(`${BASE_URL}${path}`);
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                url.searchParams.set(k, v);
            }
        }
        return this.request("GET", url.toString(), undefined, 1, options?.skipOrgHeader);
    }
    async post(path, body) {
        return this.request("POST", `${BASE_URL}${path}`, body);
    }
    async put(path, body) {
        return this.request("PUT", `${BASE_URL}${path}`, body);
    }
    async postBid(path, campaignId, body) {
        await this.assertCampaignBidPolicy(campaignId);
        return this.request("POST", `${BASE_URL}${path}`, body, 1, false, false, true);
    }
    async putBid(path, campaignId, body) {
        await this.assertCampaignBidPolicy(campaignId);
        return this.request("PUT", `${BASE_URL}${path}`, body, 1, false, false, true);
    }
    async delete(path) {
        return this.request("DELETE", `${BASE_URL}${path}`);
    }
    async assertCampaignBidPolicy(campaignId) {
        const response = await this.get(`/campaigns/${campaignId}`);
        assertKeywordBidAllowed(response.data);
    }
    async request(method, url, body, attempt = 1, skipOrgHeader = false, writeAuthorized = false, bidPolicyAuthorized = false) {
        const path = new URL(url).pathname.replace(/^\/api\/v5/, "");
        assertLegacyBidRouteSafe(method, body, bidPolicyAuthorized);
        if (!writeAuthorized)
            this.gate.assertAuthorized(method, path, body);
        const token = await this.tokenProvider(this.config);
        const headers = {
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
            console.error(`[api] ${method} ${url} returned ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`);
            await sleep(delay);
            return this.request(method, url, body, attempt + 1, skipOrgHeader, true, bidPolicyAuthorized);
        }
        if (response.status === 204 || response.headers.get("content-length") === "0") {
            return {};
        }
        if (!response.ok) {
            const text = await response.text();
            throw new AppleAdsApiError(response.status, method, url, text);
        }
        const contentType = response.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
            return (await response.json());
        }
        return (await response.text());
    }
}
function assertLegacyBidRouteSafe(method, body, bidPolicyAuthorized) {
    if (method.toUpperCase() === "GET" || !containsBidField(body) || bidPolicyAuthorized)
        return;
    throw new Error("Legacy v5 bid route is disabled without campaign policy verification. Use postBid/putBid, which requires MANUAL_CPT + APPSTORE_SEARCH_RESULTS.");
}
function containsBidField(value) {
    if (Array.isArray(value))
        return value.some(containsBidField);
    if (!value || typeof value !== "object")
        return false;
    return Object.entries(value).some(([key, item]) => key === "bidAmount" || key === "defaultBidAmount" || containsBidField(item));
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
//# sourceMappingURL=api-client.js.map