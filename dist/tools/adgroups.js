import { z } from "zod";
import { buildSelector } from "../utils/selectors.js";
import { formatMetrics, formatMoney } from "../utils/formatters.js";
import { toISO8601 } from "../utils/date-helpers.js";
import { handleToolError } from "../utils/error-handler.js";
import { validateDate } from "../utils/validators.js";
export function registerAdGroupTools(server, client) {
    server.registerTool("list_ad_groups", {
        title: "List / Find Ad Groups",
        description: "List or search ad groups. Provide campaignId to scope to one campaign, or omit to search across all campaigns (org-level). Supports filtering by conditions (e.g., status, defaultBidAmount) and sorting. Returns ad group ID, name, status, default bid, and CPA goal.",
        inputSchema: {
            campaignId: z.number().optional().describe("Campaign ID (omit to search across all campaigns)"),
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            sortBy: z.string().optional().describe("Field to sort by (e.g., 'id', 'name', 'status', 'defaultBidAmount')"),
            sortOrder: z.enum(["ASCENDING", "DESCENDING"]).optional(),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.enum(["EQUALS", "GREATER_THAN", "LESS_THAN", "IN", "LIKE", "STARTSWITH", "CONTAINS", "NOT_EQUALS"]),
                values: z.array(z.string()),
            })).optional().describe("Filter conditions"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            let resp;
            if (!campaignId) {
                const selector = buildSelector({ limit, offset, sortBy, sortOrder, conditions });
                resp = await client.post("/adgroups/find", selector);
            }
            else if (conditions?.length || sortBy) {
                const selector = buildSelector({ limit, offset, sortBy, sortOrder, conditions });
                resp = await client.post(`/campaigns/${campaignId}/adgroups/find`, selector);
            }
            else {
                resp = await client.get(`/campaigns/${campaignId}/adgroups`, { limit: String(limit ?? 50), offset: String(offset ?? 0) });
            }
            const summaries = resp.data.map((ag) => [
                `Ad Group: ${ag.name} (ID: ${ag.id})`,
                ag.campaignId ? `Campaign ID: ${ag.campaignId}` : null,
                `Status: ${ag.displayStatus}`,
                `Default Bid: ${formatMoney(ag.defaultBidAmount)}`,
                ag.cpaGoal ? `CPA Goal: ${formatMoney(ag.cpaGoal)}` : null,
            ]
                .filter(Boolean)
                .join("\n"));
            const scope = campaignId ? `campaign ${campaignId}` : "all campaigns";
            const text = [
                `Found ${resp.data.length} ad groups in ${scope} (total: ${resp.pagination?.totalResults ?? resp.data.length}):`,
                "",
                ...summaries.map((s, i) => `--- Ad Group ${i + 1} ---\n${s}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("create_ad_group", {
        title: "Create Ad Group",
        description: `Create a new ad group within a campaign. After creation, add targeting keywords (add_targeting_keywords) to start matching search queries. Optionally create ads with custom creatives (create_ad).

Defaults: status=PAUSED, pricingModel=CPC, startTime=today. The defaultBidAmount is used for keywords that don't have an individual bid. Set cpaGoal to enable Apple's cost-per-acquisition optimization.`,
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            name: z.string().describe("Ad group name"),
            defaultBidAmount: z.string().describe("Default CPC bid (e.g., '1.00'). Used for keywords without individual bids"),
            currency: z.string().optional().describe("Currency code (default 'USD')"),
            cpaGoal: z.string().optional().describe("CPA goal — enables Apple's CPA optimization algorithm"),
            startTime: z.string().optional().describe("Start time (YYYY-MM-DD, default today)"),
            endTime: z.string().optional().describe("End time (YYYY-MM-DD)"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("Initial status (safe default 'PAUSED')"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ campaignId, name, defaultBidAmount, currency, cpaGoal, startTime, endTime, status }) => {
        try {
            if (startTime)
                validateDate(startTime, "startTime");
            if (endTime)
                validateDate(endTime, "endTime");
            const cur = currency ?? "USD";
            const body = {
                name,
                defaultBidAmount: { amount: defaultBidAmount, currency: cur },
                pricingModel: "CPC",
                status: status ?? "PAUSED",
                startTime: toISO8601(startTime ?? new Date().toISOString().split("T")[0]),
            };
            if (cpaGoal)
                body.cpaGoal = { amount: cpaGoal, currency: cur };
            if (endTime)
                body.endTime = toISO8601(endTime);
            const resp = defaultBidAmount
                ? await client.postBid(`/campaigns/${campaignId}/adgroups`, campaignId, body)
                : await client.post(`/campaigns/${campaignId}/adgroups`, body);
            return {
                content: [
                    { type: "text", text: `Created ad group "${resp.data.name}" (ID: ${resp.data.id}) in campaign ${campaignId}. Next: add_targeting_keywords` },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("update_ad_group", {
        title: "Update Ad Group",
        description: "Update an ad group's configuration. Only provided fields are changed. Changing defaultBidAmount affects all keywords that don't have individual bids. Setting status to PAUSED stops delivery for this ad group only.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            adGroupId: z.number().describe("The ad group ID"),
            name: z.string().optional().describe("New name"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("New status"),
            defaultBidAmount: z.string().optional().describe("New default bid — affects keywords without individual bids"),
            cpaGoal: z.string().optional().describe("New CPA goal"),
            currency: z.string().optional().describe("Currency code (default 'USD')"),
            endTime: z.string().optional().describe("New end time (YYYY-MM-DD)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, adGroupId, name, status, defaultBidAmount, cpaGoal, currency, endTime }) => {
        try {
            if (endTime)
                validateDate(endTime, "endTime");
            const cur = currency ?? "USD";
            const body = {};
            if (name)
                body.name = name;
            if (status)
                body.status = status;
            if (defaultBidAmount)
                body.defaultBidAmount = { amount: defaultBidAmount, currency: cur };
            if (cpaGoal)
                body.cpaGoal = { amount: cpaGoal, currency: cur };
            if (endTime)
                body.endTime = endTime;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = defaultBidAmount
                ? await client.putBid(`/campaigns/${campaignId}/adgroups/${adGroupId}`, campaignId, body)
                : await client.put(`/campaigns/${campaignId}/adgroups/${adGroupId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated ad group "${resp.data.name}" (ID: ${resp.data.id})` },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("delete_ad_group", {
        title: "Delete Ad Group",
        description: "Permanently delete an ad group and all its keywords and ads. This action CANNOT be undone. Consider pausing instead (update_ad_group with status=PAUSED) to preserve data.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            adGroupId: z.number().describe("The ad group ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ campaignId, adGroupId }) => {
        try {
            const existing = await client.get(`/campaigns/${campaignId}/adgroups/${adGroupId}`);
            if (existing.data.status !== "PAUSED") {
                throw new Error("Ad group must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/campaigns/${campaignId}/adgroups/${adGroupId}`);
            return {
                content: [{ type: "text", text: `Deleted ad group ${adGroupId} from campaign ${campaignId}.` }],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("get_ad_group", {
        title: "Get Ad Group Details",
        description: "Get full configuration of a specific ad group: bid settings, CPA goal, status, and scheduling. Use get_adgroup_report for performance metrics.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            adGroupId: z.number().describe("The ad group ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, adGroupId }) => {
        try {
            const resp = await client.get(`/campaigns/${campaignId}/adgroups/${adGroupId}`);
            const ag = resp.data;
            const text = [
                `Ad Group: ${ag.name} (ID: ${ag.id})`,
                `Status: ${ag.displayStatus}`,
                `Default Bid: ${formatMoney(ag.defaultBidAmount)}`,
                ag.cpaGoal ? `CPA Goal: ${formatMoney(ag.cpaGoal)}` : null,
            ].filter(Boolean).join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("get_adgroup_report", {
        title: "Ad Group Performance Report",
        description: "Get performance metrics for ad groups within a campaign. Compare ad group performance to identify which targeting strategies work best. Returns impressions, taps, installs, spend, CPA, CPT per ad group. Drill down further with get_keyword_report.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s): ageRange, gender, deviceClass (iPhone/iPad), countryCode, adminArea"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, startDate, endDate, granularity, groupBy }) => {
        try {
            validateDate(startDate, "startDate");
            validateDate(endDate, "endDate");
            const reportReq = {
                startTime: startDate,
                endTime: endDate,
                granularity: granularity ?? "DAILY",
                selector: buildSelector({ limit: 1000, sortBy: "localSpend", sortOrder: "DESCENDING" }),
                returnRowTotals: true,
                ...(groupBy?.length ? { groupBy } : {}),
            };
            const resp = await client.post(`/reports/campaigns/${campaignId}/adgroups`, reportReq);
            const rows = resp.data.reportingDataResponse.row;
            if (rows.length === 0) {
                return { content: [{ type: "text", text: "No ad group data found for the specified date range." }] };
            }
            const summaries = rows.map((row) => {
                return [
                    `Ad Group: ${row.metadata.adGroupName} (ID: ${row.metadata.adGroupId})`,
                    formatMetrics(row.total),
                ].join("\n");
            });
            const text = [
                `Ad Group Report for Campaign ${campaignId} (${startDate} to ${endDate}):`,
                "",
                ...summaries.map((s, i) => `--- Ad Group ${i + 1} ---\n${s}`),
            ].join("\n");
            return {
                content: [
                    { type: "text", text },
                    { type: "text", text: JSON.stringify(rows, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
}
//# sourceMappingURL=adgroups.js.map