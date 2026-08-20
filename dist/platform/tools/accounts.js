import { z } from "zod";
import { handlePlatformError } from "../utils.js";
import { savePlatformState } from "../state.js";
export function registerPlatformAccountTools(server, client) {
    // --- Org / Me ---
    server.registerTool("platform_get_me", {
        title: "Get Current User (Platform API)",
        description: "Get the current user's organization details: org ID, name, currency, timezone, payment model, and roles. This is the entry point for Platform API — use it to discover your orgId, then list ad accounts.",
        inputSchema: {},
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async () => {
        try {
            const resp = await client.getOrg("/org/me");
            const me = resp.result;
            const text = [
                `Organization: ${me.orgName} (ID: ${me.orgId})`,
                `Currency: ${me.currency}`,
                `Timezone: ${me.timezone}`,
                `Payment Model: ${me.paymentModel}`,
                `Roles: ${me.roleNames.join(", ")}`,
                me.parentOrgId ? `Parent Org: ${me.parentOrgId}` : null,
            ]
                .filter(Boolean)
                .join("\n");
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
        description: "List all ad accounts under the current organization. Ad accounts are the Platform API's scoping unit (X-AP-Context: adAccountId=...). Use platform_set_ad_account to select one for subsequent calls.",
        inputSchema: {
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset }) => {
        try {
            const resp = await client.query("/ad-accounts", {
                pagination: { offset: offset ?? 0, pageSize: limit ?? 50, fetchTotalCount: true },
            });
            const accounts = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${accounts.length} ad account(s):`,
                "",
                ...accounts.map((a, i) => `--- Ad Account ${i + 1} ---\n${formatAdAccount(a)}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(accounts, null, 2) },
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
            const resp = await client.getOrg(`/ad-accounts/${id}`);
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
            const resp = await client.post("/ad-accounts", body);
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
        `Currency: ${a.currency}`,
        `Timezone: ${a.timezone}`,
        `Payment Model: ${a.paymentModel}`,
        `Status: ${a.status}`,
    ].join("\n");
}
//# sourceMappingURL=accounts.js.map