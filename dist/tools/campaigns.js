import { z } from "zod";
import { buildSelector } from "../utils/selectors.js";
import { formatCampaignSummary, formatMetrics } from "../utils/formatters.js";
import { handleToolError } from "../utils/error-handler.js";
import { validateDate } from "../utils/validators.js";
import { assertMaxConversionsMutationAllowed } from "../platform/write-safety.js";
export function registerCampaignTools(server, client) {
    server.registerTool("list_campaigns", {
        title: "List / Find Campaigns",
        description: "List or search campaigns in the account. Returns campaign ID, name, status, budgets, countries, and supply sources. Use without parameters for a quick overview. Add conditions to filter (e.g., status=ENABLED) or sortBy to rank results. This is typically the first tool to call when exploring an account.",
        inputSchema: {
            limit: z.number().optional().describe("Max campaigns to return (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            sortBy: z.string().optional().describe("Field to sort by (e.g., 'id', 'name', 'status', 'budgetAmount')"),
            sortOrder: z.enum(["ASCENDING", "DESCENDING"]).optional(),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.enum(["EQUALS", "GREATER_THAN", "LESS_THAN", "IN", "LIKE", "STARTSWITH", "CONTAINS", "NOT_EQUALS"]),
                values: z.array(z.string()),
            })).optional().describe("Filter conditions (e.g., [{field:'status', operator:'EQUALS', values:['ENABLED']}])"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            let resp;
            if (conditions?.length || sortBy) {
                const selector = buildSelector({ limit, offset, sortBy, sortOrder, conditions });
                resp = await client.post("/campaigns/find", selector);
            }
            else {
                resp = await client.get("/campaigns", {
                    limit: String(limit ?? 50),
                    offset: String(offset ?? 0),
                });
            }
            const summaries = resp.data.map(formatCampaignSummary);
            const text = [
                `Found ${resp.data.length} campaigns (total: ${resp.pagination?.totalResults ?? resp.data.length}):`,
                "",
                ...summaries.map((s, i) => `--- Campaign ${i + 1} ---\n${s}`),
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
    server.registerTool("get_campaign_details", {
        title: "Get Campaign Details",
        description: "Get full configuration of a specific campaign: targeting settings, budgets (total + daily), countries, supply sources, billing event, and status. Use get_campaign_report for performance metrics instead.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId }) => {
        try {
            const resp = await client.get(`/campaigns/${campaignId}`);
            const summary = formatCampaignSummary(resp.data);
            return {
                content: [
                    { type: "text", text: summary },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("create_campaign", {
        title: "Create Campaign",
        description: `Create a new Apple Search Ads campaign. After creation, you MUST create at least one ad group (create_ad_group) and add keywords (add_targeting_keywords) before the campaign can serve ads.

Defaults applied: status=PAUSED, currency=USD, supplySource=APPSTORE_SEARCH_RESULTS. adChannelType and billingEvent are auto-set based on supply source (SEARCH/TAPS for search results, DISPLAY/IMPRESSIONS for search tab).

Side effects: Campaign starts spending immediately if status=ENABLED and budget > 0. Use status=PAUSED to set up everything before going live.`,
        inputSchema: {
            name: z.string().describe("Campaign name"),
            adamId: z.number().describe("App Adam ID (use search_apps to find it)"),
            budgetAmount: z.string().optional().describe("Total/lifetime budget amount (e.g., '5000.00'). Omit to use daily budget only (Search Results). APPSTORE_SEARCH_TAB may require this field per Apple API."),
            dailyBudgetAmount: z.string().describe("Daily budget cap (e.g., '100.00')"),
            countriesOrRegions: z.array(z.string()).describe("Country/region codes (e.g., ['US', 'GB']). Use the apple-ads://countries resource for valid codes"),
            currency: z.string().optional().describe("Currency code (default 'USD')"),
            supplySources: z.array(z.string()).optional().describe("Supply sources: 'APPSTORE_SEARCH_RESULTS' (default) or 'APPSTORE_SEARCH_TAB'"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("Initial status (safe default 'PAUSED')"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ name, adamId, budgetAmount, dailyBudgetAmount, countriesOrRegions, currency, supplySources, status }) => {
        try {
            const cur = currency ?? "USD";
            const resolvedSources = supplySources ?? ["APPSTORE_SEARCH_RESULTS"];
            const body = {
                name,
                adamId,
                ...(budgetAmount ? { budgetAmount: { amount: budgetAmount, currency: cur } } : {}),
                dailyBudgetAmount: { amount: dailyBudgetAmount, currency: cur },
                countriesOrRegions,
                supplySources: resolvedSources,
                adChannelType: resolvedSources.includes("APPSTORE_SEARCH_TAB") ? "DISPLAY" : "SEARCH",
                status: status ?? "PAUSED",
                billingEvent: resolvedSources.includes("APPSTORE_SEARCH_TAB") ? "IMPRESSIONS" : "TAPS",
            };
            const resp = await client.post("/campaigns", body);
            return {
                content: [
                    { type: "text", text: `Created campaign "${resp.data.name}" (ID: ${resp.data.id}). Next steps: create_ad_group → add_targeting_keywords` },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("update_campaign", {
        title: "Update Campaign",
        description: `Update a campaign's configuration. Only provided fields are changed; omitted fields are left unchanged.

Important: changing countriesOrRegions will clear existing geo targeting (ad-group-level locality/admin area targets). Budget changes take effect immediately. Setting status to PAUSED stops all ad delivery.`,
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            name: z.string().optional().describe("New campaign name"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("New status — PAUSED stops all delivery immediately"),
            budgetAmount: z.string().optional().describe("New total/lifetime budget (cannot be added after creation if not set initially)"),
            dailyBudgetAmount: z.string().optional().describe("New daily budget cap (e.g., '1.50')"),
            targetCpaAmount: z.string().optional().describe("New target CPA for MAX_CONVERSIONS campaigns"),
            countriesOrRegions: z.array(z.string()).optional().describe("New country/region codes — WARNING: clears geo targeting"),
            currency: z.string().optional().describe("Currency code (default 'USD')"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, name, status, budgetAmount, dailyBudgetAmount, targetCpaAmount, countriesOrRegions, currency }) => {
        try {
            const existing = await client.get(`/campaigns/${campaignId}`);
            const cur = currency ?? "USD";
            const body = {};
            if (name)
                body.name = name;
            if (status)
                body.status = status;
            if (budgetAmount)
                body.budgetAmount = { amount: budgetAmount, currency: cur };
            if (dailyBudgetAmount)
                body.dailyBudgetAmount = { amount: dailyBudgetAmount, currency: cur };
            if (targetCpaAmount) {
                body.targetCpa = {
                    amount: targetCpaAmount,
                    currency: currency ?? existing.data.targetCpa?.currency ?? "USD",
                };
            }
            if (countriesOrRegions)
                body.countriesOrRegions = countriesOrRegions;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            assertMaxConversionsMutationAllowed(existing.data, body);
            const clearGeo = !!countriesOrRegions;
            const resp = await client.put(`/campaigns/${campaignId}`, {
                campaign: body,
                clearGeoTargetingOnCountryOrRegionChange: clearGeo,
            });
            return {
                content: [
                    { type: "text", text: `Updated campaign "${resp.data.name}" (ID: ${resp.data.id})` },
                    { type: "text", text: JSON.stringify(resp.data, null, 2) },
                ],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("delete_campaign", {
        title: "Delete Campaign",
        description: "Permanently delete a campaign and all its child ad groups, keywords, and ads. This action CANNOT be undone. The campaign must be paused before deletion. Consider pausing instead if you might need the data later.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ campaignId }) => {
        try {
            const existing = await client.get(`/campaigns/${campaignId}`);
            if (existing.data.status !== "PAUSED") {
                throw new Error("Campaign must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/campaigns/${campaignId}`);
            return {
                content: [{ type: "text", text: `Deleted campaign ${campaignId}.` }],
            };
        }
        catch (err) {
            return handleToolError(err);
        }
    });
    server.registerTool("get_campaign_report", {
        title: "Campaign Performance Report",
        description: "Get performance metrics for one or all campaigns over a date range. Returns impressions, taps, installs, spend, CPA, CPT, TTR, and conversion rates. Use for high-level performance analysis. For deeper analysis, drill down with get_adgroup_report or get_keyword_report.",
        inputSchema: {
            campaignId: z.number().optional().describe("Filter to a specific campaign (omit for all campaigns)"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity for trend data (default DAILY)"),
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
                selector: buildSelector({
                    limit: 1000,
                    sortBy: "localSpend",
                    sortOrder: "DESCENDING",
                    conditions: campaignId
                        ? [{ field: "campaignId", operator: "EQUALS", values: [String(campaignId)] }]
                        : undefined,
                }),
                returnRowTotals: true,
                returnGrandTotals: true,
                ...(groupBy?.length ? { groupBy } : {}),
            };
            const path = "/reports/campaigns";
            const resp = await client.post(path, reportReq);
            const rows = resp.data.reportingDataResponse.row;
            if (rows.length === 0) {
                return { content: [{ type: "text", text: "No data found for the specified date range." }] };
            }
            const summaries = rows.map((row) => {
                const meta = row.metadata;
                return [
                    `Campaign: ${meta.campaignName} (ID: ${meta.campaignId})`,
                    formatMetrics(row.total),
                ].join("\n");
            });
            const text = [
                `Campaign Report (${startDate} to ${endDate}):`,
                "",
                ...summaries.map((s, i) => `--- Campaign ${i + 1} ---\n${s}`),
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
//# sourceMappingURL=campaigns.js.map