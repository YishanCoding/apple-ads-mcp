import { getPlatformAccessToken } from "./auth.js";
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
    status;
    method;
    path;
    body;
    constructor(status, method, path, body) {
        super(`Platform API error: ${method} ${path} returned ${status}: ${body}`);
        this.status = status;
        this.method = method;
        this.path = path;
        this.body = body;
    }
}
export class PlatformApiClient {
    adAccountId;
    config;
    gate;
    tokenProvider;
    fetchImpl;
    constructor(config, dependencies = {}) {
        this.config = config;
        this.adAccountId = config.adAccountId;
        this.gate = dependencies.gate ?? new PlatformWriteSafetyGate();
        this.tokenProvider = dependencies.tokenProvider ?? getPlatformAccessToken;
        this.fetchImpl = dependencies.fetchImpl ?? fetch;
    }
    confirmWrite(token, irreversiblePhrase) {
        this.gate.confirm(token, irreversiblePhrase);
    }
    getAdAccountId() {
        return this.adAccountId;
    }
    setAdAccountId(adAccountId) {
        this.adAccountId = adAccountId;
    }
    requireAdAccountId() {
        if (!this.adAccountId) {
            throw new Error("No ad account selected. Use list_ad_accounts to see available ad accounts, then platform_set_ad_account to select one.");
        }
        return this.adAccountId;
    }
    needsScope(path) {
        return !NO_SCOPE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
    }
    /**
     * Single-resource GET. Sends the `X-AP-Context: adAccountId=...` header
     * except for org-level endpoints (org/me, ad-accounts, advertiser-resources).
     */
    async get(path, params) {
        const url = new URL(`${BASE_URL}${path}`);
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                url.searchParams.set(k, v);
            }
        }
        return this.request("GET", path, url.toString(), undefined, this.needsScope(path));
    }
    /** GET that always skips the X-AP-Context header — for org-scoped endpoints. */
    async getOrg(path, params) {
        const url = new URL(`${BASE_URL}${path}`);
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                url.searchParams.set(k, v);
            }
        }
        return this.request("GET", path, url.toString(), undefined, false);
    }
    async post(path, body) {
        return this.request("POST", path, `${BASE_URL}${path}`, body);
    }
    async put(path, body) {
        return this.request("PUT", path, `${BASE_URL}${path}`, body);
    }
    async delete(path) {
        return this.request("DELETE", path, `${BASE_URL}${path}`);
    }
    /** POSTs to `${path}/query` with the given query body (filters/sorting/pagination). */
    async query(path, queryBody) {
        return this.request("POST", `${path}/query`, `${BASE_URL}${path}/query`, queryBody);
    }
    async request(method, path, url, body, includeScope = true, attempt = 1, writeAuthorized = false) {
        if (!writeAuthorized)
            this.gate.assertAuthorized(method, path, body);
        const token = await this.tokenProvider(this.config);
        const headers = {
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
            console.error(`[platform] ${method} ${path} returned ${response.status}, retrying in ${delay}ms (attempt ${attempt + 1}/${MAX_RETRIES})`);
            await sleep(delay);
            return this.request(method, path, url, body, includeScope, attempt + 1, true);
        }
        if (!response.ok) {
            const text = await response.text();
            throw new PlatformApiError(response.status, method, path, text);
        }
        return (await response.json());
    }
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
//# sourceMappingURL=client.js.map