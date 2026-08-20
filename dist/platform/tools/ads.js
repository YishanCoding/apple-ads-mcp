import { z } from "zod";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";
export function registerPlatformAdTools(server, client) {
    // --- List / Query ---
    server.registerTool("platform_list_ads", {
        title: "List / Query Ads (Platform API)",
        description: "List or search ads via the Platform API query endpoint. Optionally filter by adGroupId or campaignId. Returns ad ID, name, status, and creative association.",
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
            const resp = await client.query("/ads", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} ad(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((a, i) => `--- Ad ${i + 1} ---\n${formatAd(a)}`),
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
    server.registerTool("platform_get_ad", {
        title: "Get Ad (Platform API)",
        description: "Get full details of a specific ad: status, creative association, and display status.",
        inputSchema: {
            adId: z.number().describe("Ad ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adId }) => {
        try {
            const resp = await client.get(`/ads/${adId}`);
            return {
                content: [
                    { type: "text", text: formatAd(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Create ---
    server.registerTool("platform_create_ad", {
        title: "Create Ad (Platform API)",
        description: `Create a new ad within an ad group. Requires a creativeId — use platform_list_creatives to find creatives, or platform_create_creative to make one.

Each ad group can have multiple ads with different creatives for A/B testing. Safe default: status=PAUSED.`,
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID"),
            name: z.string().optional().describe("Ad name (auto-generated if omitted)"),
            creativeId: z.number().describe("Creative ID (use platform_list_creatives to find)"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("Initial status (safe default PAUSED)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ adGroupId, name, creativeId, status }) => {
        try {
            const body = {
                adGroupId,
                creativeId,
                status: status ?? "PAUSED",
            };
            if (name)
                body.name = name;
            const resp = await client.post("/ads", body);
            return {
                content: [
                    { type: "text", text: `Created ad "${resp.result.name}" (ID: ${resp.result.id}) in ad group ${adGroupId}` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Update ---
    server.registerTool("platform_update_ad", {
        title: "Update Ad (Platform API)",
        description: "Update an ad's name or status. Setting status to PAUSED stops delivery for this specific ad variation only.",
        inputSchema: {
            adId: z.number().describe("Ad ID"),
            name: z.string().optional().describe("New ad name"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("New status"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adId, name, status }) => {
        try {
            const body = {};
            if (name)
                body.name = name;
            if (status)
                body.status = status;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/ads/${adId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated ad "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Delete ---
    server.registerTool("platform_delete_ad", {
        title: "Delete Ad (Platform API)",
        description: "Soft-delete an ad. The ad group must keep at least one ad or it stops serving. Consider pausing instead (platform_update_ad with status=PAUSED).",
        inputSchema: {
            adId: z.number().describe("Ad ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ adId }) => {
        try {
            const existing = await client.get(`/ads/${adId}`);
            if (existing.result.status !== "PAUSED") {
                throw new Error("Ad must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/ads/${adId}`);
            return {
                content: [{ type: "text", text: `Deleted ad ${adId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatAd(a) {
    return [
        `Ad: ${a.name} (ID: ${a.id})`,
        `Status: ${a.status} / Display: ${a.displayStatus}`,
        `Creative ID: ${a.creativeId ?? "N/A"}`,
        `Campaign: ${a.campaignId}, Ad Group: ${a.adGroupId}`,
    ].join("\n");
}
//# sourceMappingURL=ads.js.map