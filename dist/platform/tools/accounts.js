import { z } from "zod";
import { handlePlatformError } from "../utils.js";
import { savePlatformState } from "../state.js";
export function registerPlatformAccountTools(server, client) {
    // --- Org / Me ---
    server.registerTool("platform_get_me", {
        title: "Get Current User (Platform API)",
        description: "Get the current user's userId and orgId. Use platform_list_ad_accounts next to discover accessible ad accounts.",
        inputSchema: {},
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async () => {
        try {
            const resp = await client.getOrg("/me");
            const me = resp.result;
            const text = `Current user ID: ${me.userId}\nOrganization ID: ${me.orgId}`;
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(me, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_org", {
        title: "Get Organization (Platform API)",
        description: "Get details for a specific organization by ID. Platform API uses ad-account scoping (not org scoping like v5) — organizations group ad accounts.",
        inputSchema: {
            orgId: z.number().describe("Organization ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ orgId }) => {
        try {
            const resp = await client.getOrg(`/orgs/${orgId}`);
            return {
                content: [
                    { type: "text", text: `Organization ${orgId}:` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Ad Accounts ---
    server.registerTool("platform_list_ad_accounts", {
        title: "List Ad Accounts (Platform API)",
        description: "List every ad account and role accessible to the current API user. Use platform_set_ad_account to select an account for subsequent calls.",
        inputSchema: {
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset }) => {
        try {
            const resp = await client.getOrg("/acls");
            const acls = resp.result?.acls ?? [];
            const accounts = acls.map((acl) => acl.adAccount);
            const text = [
                `Found ${accounts.length} accessible ad account(s):`,
                "",
                ...accounts.slice(offset ?? 0, (offset ?? 0) + (limit ?? 50)).map((a, i) => `--- Ad Account ${(offset ?? 0) + i + 1} ---\n${formatAdAccount(a)}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify({ accounts: accounts.slice(offset ?? 0, (offset ?? 0) + (limit ?? 50)), roles: acls, totalCount: accounts.length }, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_ad_account", {
        title: "Get Ad Account (Platform API)",
        description: "Get details of a specific ad account by ID, or the currently-selected one if no ID given. Returns currency, timezone, payment model, and status.",
        inputSchema: {
            adAccountId: z.string().optional().describe("Ad account ID (defaults to currently selected)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adAccountId }) => {
        try {
            const id = adAccountId ?? client.getAdAccountId();
            if (!id) {
                return {
                    content: [{ type: "text", text: "No ad account selected. Use platform_set_ad_account to select one." }],
                };
            }
            const resp = await client.getAccount(`/ad-accounts/${id}`, id);
            return {
                content: [
                    { type: "text", text: formatAdAccount(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_set_ad_account", {
        title: "Set Ad Account (Platform API)",
        description: "Persist an ad account ID as the default scope for all subsequent Platform API calls. The value is stored in ~/.apple-ads-mcp/platform-state.json (or override per-call via PLATFORM_AD_ACCOUNT_ID env var).",
        inputSchema: {
            adAccountId: z.string().describe("Ad account ID to use as default scope"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adAccountId }) => {
        try {
            client.setAdAccountId(adAccountId);
            savePlatformState({ adAccountId });
            return {
                content: [{ type: "text", text: `Set default ad account to ${adAccountId}. All subsequent Platform API calls will use X-AP-Context: adAccountId=${adAccountId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_create_ad_account", {
        title: "Create Ad Account (Platform API)",
        description: "Create a new ad account under the current organization. Requires orgId and name; currency/timezone default from org unless specified.",
        inputSchema: {
            orgId: z.number().describe("Organization ID to create the account under"),
            name: z.string().describe("Ad account name"),
            currency: z.string().optional().describe("Currency code (defaults to org currency)"),
            timezone: z.string().optional().describe("Timezone (defaults to org timezone)"),
            paymentModel: z.string().optional().describe("Payment model (e.g. 'LOC' / 'LINE_OF_CREDIT')"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ orgId, name, currency, timezone, paymentModel }) => {
        try {
            const body = { orgId, name };
            if (currency)
                body.currency = currency;
            if (timezone)
                body.timezone = timezone;
            if (paymentModel)
                body.paymentModel = paymentModel;
            const resp = await client.postOrg("/ad-accounts", body);
            return {
                content: [
                    { type: "text", text: `Created ad account "${resp.result.name}" (ID: ${resp.result.id}). Use platform_set_ad_account to select it.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatAdAccount(a) {
    return [
        `Ad Account: ${a.name} (ID: ${a.id})`,
        a.currency ? `Currency: ${a.currency}` : null,
        a.timezone ? `Timezone: ${a.timezone}` : null,
        a.paymentModel ? `Payment Model: ${a.paymentModel}` : null,
        `Status: ${a.systemStatus ?? a.status ?? "UNKNOWN"}`,
    ].filter((line) => line !== null).join("\n");
}
//# sourceMappingURL=accounts.js.map