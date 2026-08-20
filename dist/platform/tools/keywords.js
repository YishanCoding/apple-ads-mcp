import { z } from "zod";
import { handlePlatformError, formatMoney, buildPlatformQuery } from "../utils.js";
import { assertKeywordBidAllowed } from "../write-safety.js";
export function registerPlatformKeywordTools(server, client) {
    // --- List / Query ---
    server.registerTool("platform_list_keywords", {
        title: "List / Query Keywords (Platform API)",
        description: "List or search keywords via the Platform API query endpoint. Optionally filter by adGroupId or campaignId. Returns keyword ID, text, match type, bid, and status.",
        inputSchema: {
            adGroupId: z.number().optional().describe("Filter to a specific ad group"),
            campaignId: z.number().optional().describe("Filter to a specific campaign"),
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            sortBy: z.string().optional().describe("Sort field"),
            sortOrder: z.enum(["ASC", "DESC"]).optional(),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.string(),
                value: z.unknown(),
                ignoreCase: z.boolean().optional(),
            })).optional().describe("Query filters"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adGroupId, campaignId, limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            const filters = [...(conditions ?? [])];
            if (adGroupId)
                filters.push({ field: "adGroupId", operator: "EQUALS", value: adGroupId });
            if (campaignId)
                filters.push({ field: "campaignId", operator: "EQUALS", value: campaignId });
            const body = buildPlatformQuery({ limit, offset, sortBy, sortOrder, conditions: filters });
            const resp = await client.query("/keywords", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} keyword(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((k, i) => `--- Keyword ${i + 1} ---\n${formatKeyword(k)}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Get ---
    server.registerTool("platform_get_keyword", {
        title: "Get Keyword (Platform API)",
        description: "Get full details of a specific targeting keyword: text, match type, bid, and status.",
        inputSchema: {
            keywordId: z.number().describe("Keyword ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ keywordId }) => {
        try {
            const resp = await client.get(`/keywords/${keywordId}`);
            return {
                content: [
                    { type: "text", text: formatKeyword(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Create ---
    server.registerTool("platform_add_keywords", {
        title: "Add Keywords (Platform API)",
        description: `Add one or more targeting keywords to an ad group. Match types: EXACT (precise) or BROAD (synonyms/related). Provide a bid for manual-bid campaigns.

MAX_CONVERSIONS campaigns must omit bidAmount; any keyword bid fails closed.`,
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID"),
            keywords: z.array(z.object({
                text: z.string().describe("Keyword text (e.g. 'photo editor')"),
                matchType: z.enum(["BROAD", "EXACT"]).describe("EXACT or BROAD"),
                bidAmount: z.string().optional().describe("Max CPC bid for MANUAL_CPT Search Results only; omit for MAX_CONVERSIONS"),
            })).describe("Keywords to add"),
            currency: z.string().optional().describe("Currency (default USD)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ adGroupId, keywords, currency }) => {
        try {
            if (keywords.some((keyword) => keyword.bidAmount !== undefined)) {
                const adGroup = await client.get(`/adgroups/${adGroupId}`);
                const campaign = await client.get(`/campaigns/${adGroup.result.campaignId}`);
                assertKeywordBidAllowed(campaign.result);
            }
            const body = {
                adGroupId,
                keywords: keywords.map((k) => ({
                    text: k.text,
                    matchType: k.matchType,
                    ...(k.bidAmount ? { bidAmount: { amount: k.bidAmount, currency: currency ?? "USD" } } : {}),
                })),
            };
            const resp = await client.post("/keywords", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            return {
                content: [
                    { type: "text", text: `Created ${items.length} keyword(s).` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Update ---
    server.registerTool("platform_update_keyword", {
        title: "Update Keyword (Platform API)",
        description: "Update a targeting keyword's bid or status. Setting status to PAUSED stops the keyword from triggering ads.",
        inputSchema: {
            keywordId: z.number().describe("Keyword ID"),
            bidAmount: z.string().optional().describe("New max CPC bid (e.g. '1.50')"),
            currency: z.string().optional().describe("Currency (default USD)"),
            status: z.enum(["ACTIVE", "PAUSED"]).optional().describe("New status"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ keywordId, bidAmount, currency, status }) => {
        try {
            if (bidAmount !== undefined) {
                const keyword = await client.get(`/keywords/${keywordId}`);
                const campaign = await client.get(`/campaigns/${keyword.result.campaignId}`);
                assertKeywordBidAllowed(campaign.result);
            }
            const body = {};
            if (bidAmount)
                body.bidAmount = { amount: bidAmount, currency: currency ?? "USD" };
            if (status)
                body.status = status;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/keywords/${keywordId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated keyword "${resp.result.text}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Delete ---
    server.registerTool("platform_delete_keyword", {
        title: "Delete Keyword (Platform API)",
        description: "Soft-delete a targeting keyword. Cannot be undone — consider pausing instead (platform_update_keyword with status=PAUSED).",
        inputSchema: {
            keywordId: z.number().describe("Keyword ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ keywordId }) => {
        try {
            const existing = await client.get(`/keywords/${keywordId}`);
            if (existing.result.status !== "PAUSED") {
                throw new Error("Keyword must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/keywords/${keywordId}`);
            return {
                content: [{ type: "text", text: `Deleted keyword ${keywordId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // ============ Negative Keywords ============
    server.registerTool("platform_list_negative_keywords", {
        title: "List Negative Keywords (Platform API)",
        description: "List or search negative keywords. Optionally filter by adGroupId or campaignId. Returns negative keyword ID, text, match type, and status.",
        inputSchema: {
            adGroupId: z.number().optional().describe("Filter to a specific ad group"),
            campaignId: z.number().optional().describe("Filter to a specific campaign"),
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.string(),
                value: z.unknown(),
                ignoreCase: z.boolean().optional(),
            })).optional().describe("Query filters"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adGroupId, campaignId, limit, offset, conditions }) => {
        try {
            const filters = [...(conditions ?? [])];
            if (adGroupId)
                filters.push({ field: "adGroupId", operator: "EQUALS", value: adGroupId });
            if (campaignId)
                filters.push({ field: "campaignId", operator: "EQUALS", value: campaignId });
            const body = buildPlatformQuery({ limit, offset, conditions: filters });
            const resp = await client.query("/negative-keywords", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} negative keyword(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((k, i) => `--- Negative Keyword ${i + 1} ---\n${formatNegKeyword(k)}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_add_negative_keywords", {
        title: "Add Negative Keywords (Platform API)",
        description: "Add one or more negative keywords to an ad group to block unwanted search queries from triggering your ads. EXACT blocks the exact term; BROAD blocks the term and close variants.",
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID"),
            keywords: z.array(z.object({
                text: z.string().describe("Negative keyword text (e.g. 'free')"),
                matchType: z.enum(["BROAD", "EXACT"]).describe("EXACT or BROAD"),
            })).describe("Negative keywords to add"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ adGroupId, keywords }) => {
        try {
            const body = {
                adGroupId,
                negativeKeywords: keywords.map((k) => ({ text: k.text, matchType: k.matchType })),
            };
            const resp = await client.post("/negative-keywords", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            return {
                content: [
                    { type: "text", text: `Created ${items.length} negative keyword(s).` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_delete_negative_keyword", {
        title: "Delete Negative Keyword (Platform API)",
        description: "Delete a negative keyword by ID.",
        inputSchema: {
            negativeKeywordId: z.number().describe("Negative keyword ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ negativeKeywordId }) => {
        try {
            await client.delete(`/negative-keywords/${negativeKeywordId}`);
            return {
                content: [{ type: "text", text: `Deleted negative keyword ${negativeKeywordId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatKeyword(k) {
    return [
        `Keyword: "${k.text}" (${k.matchType}, ID: ${k.id})`,
        `Ad Group: ${k.adGroupId}, Campaign: ${k.campaignId}`,
        `Bid: ${formatMoney(k.bidAmount)}`,
        `Status: ${k.status}`,
    ].join("\n");
}
function formatNegKeyword(k) {
    return [
        `Negative Keyword: "${k.text}" (${k.matchType}, ID: ${k.id})`,
        `Status: ${k.status}`,
    ].join("\n");
}
//# sourceMappingURL=keywords.js.map