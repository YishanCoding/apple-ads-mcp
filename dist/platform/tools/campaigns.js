import { z } from "zod";
import { handlePlatformError, formatMoney, buildPlatformQuery } from "../utils.js";
import { assertMaxConversionsMutationAllowed, validateBidStrategyPair, } from "../write-safety.js";
export function registerPlatformCampaignTools(server, client) {
    // --- List / Query ---
    server.registerTool("platform_list_campaigns", {
        title: "List / Query Campaigns (Platform API)",
        description: "List or search campaigns via the Platform API POST /campaigns/query endpoint. Returns campaign ID, name, status, displayStatus, budgets, supply source, placement, and targeting. Use filters to narrow (e.g. status=ENABLED).",
        inputSchema: {
            limit: z.number().optional().describe("Max campaigns (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            sortBy: z.string().optional().describe("Sort field (e.g. 'name', 'creationTime', 'modificationTime')"),
            sortOrder: z.enum(["ASC", "DESC"]).optional(),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.string(),
                value: z.unknown(),
                ignoreCase: z.boolean().optional(),
            })).optional().describe("Filters, e.g. [{field:'status', operator:'EQUALS', value:'ENABLED'}]"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            const body = buildPlatformQuery({ limit, offset, sortBy, sortOrder, conditions });
            const resp = await client.query("/campaigns", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} campaign(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((c, i) => `--- Campaign ${i + 1} ---\n${formatCampaign(c)}`),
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
    server.registerTool("platform_get_campaign", {
        title: "Get Campaign (Platform API)",
        description: "Get full details of a specific campaign by ID: targeting, budgets, bid strategy, supply source, placement, and status.",
        inputSchema: {
            campaignId: z.number().describe("Campaign ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId }) => {
        try {
            const resp = await client.get(`/campaigns/${campaignId}`);
            return {
                content: [
                    { type: "text", text: formatCampaign(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Create ---
    server.registerTool("platform_create_campaign", {
        title: "Create Campaign (Platform API)",
        description: `Create a new campaign on the Platform API. Choose the promoted object type:
- APPSTORE_APP: promote an App Store app (promotedObjectId = app's adamId, use platform_search_apps)
- BUSINESS_BRAND: promote an Apple Maps brand (promotedObjectId = brand ID, use platform_query_brands)

Bid strategies:
- MANUAL_CPT + TAP: fixed price per tap (App Store or Maps)
- MAX_CONVERSIONS + INSTALL: auto-optimize for installs (App Store only)
- MANUAL_CPM + IMPRESSION: fixed per-1K-impressions (Maps only)
- MAX_ENGAGEMENTS + TAP: auto-optimize for taps (Maps only)

Supply placements: APPSTORE_SEARCH_RESULTS, APPSTORE_TODAY_TAB, APPSTORE_PRODUCT_PAGE,
APPSTORE_ORGANIC_BRANDED (App Store); MAPS_SEARCH_RESULTS, MAPS_SEARCH_HOME (Maps).

Use status=PAUSED to set everything up before going live.`,
        inputSchema: {
            name: z.string().describe("Campaign name"),
            promotedObjectType: z.enum(["APPSTORE_APP", "BUSINESS_BRAND"]).describe("What the campaign promotes"),
            promotedObjectId: z.number().describe("App adamId (APPSTORE_APP) or brand ID (BUSINESS_BRAND)"),
            bidStrategyType: z.enum(["MANUAL_CPT", "MANUAL_CPM", "MAX_CONVERSIONS", "MAX_ENGAGEMENTS"]).describe("Bid strategy"),
            bidStrategyGoal: z.enum(["TAP", "IMPRESSION", "INSTALL"]).describe("Bid strategy goal (must pair with type)"),
            dailyBudgetAmount: z.string().optional().describe("Daily budget amount (e.g. '100.00')"),
            dailyBudgetCurrency: z.string().optional().describe("Currency (default USD)"),
            targetCpaAmount: z.string().optional().describe("Required target CPA for MAX_CONVERSIONS"),
            targetCpaCurrency: z.string().optional().describe("Target CPA currency (default USD)"),
            supplySource: z.enum(["APPSTORE", "MAPS"]).optional().describe("Default APPSTORE"),
            supplyPlacement: z.string().optional().describe("Placement (default APPSTORE_SEARCH_RESULTS)"),
            countriesOrRegions: z.array(z.string()).optional().describe("Country/region codes to target (e.g. ['US','GB'])"),
            sharedBudgetOrderIds: z.array(z.number()).optional().describe("Budget order IDs to share budget from (instead of dailyBudget)"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("Initial status (safe default PAUSED)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ name, promotedObjectType, promotedObjectId, bidStrategyType, bidStrategyGoal, dailyBudgetAmount, dailyBudgetCurrency, targetCpaAmount, targetCpaCurrency, supplySource, supplyPlacement, countriesOrRegions, sharedBudgetOrderIds, status }) => {
        try {
            validateBidStrategyPair(bidStrategyType, bidStrategyGoal);
            if (bidStrategyType === "MAX_CONVERSIONS" && !targetCpaAmount) {
                throw new Error("MAX_CONVERSIONS requires targetCpaAmount.");
            }
            const body = {
                name,
                promotedObjectType,
                promotedObjectId,
                bidStrategy: {
                    bidStrategyType,
                    bidStrategyGoal,
                },
                supplySource: supplySource ?? "APPSTORE",
                supplyPlacement: supplyPlacement ?? "APPSTORE_SEARCH_RESULTS",
                status: status ?? "PAUSED",
            };
            if (dailyBudgetAmount) {
                const money = {
                    amount: dailyBudgetAmount,
                    currency: dailyBudgetCurrency ?? "USD",
                };
                body.dailyBudget = money;
            }
            if (targetCpaAmount) {
                body.targetCpa = {
                    amount: targetCpaAmount,
                    currency: targetCpaCurrency ?? dailyBudgetCurrency ?? "USD",
                };
            }
            if (countriesOrRegions?.length) {
                body.campaignTargeting = {
                    geoTargeting: { included: countriesOrRegions },
                    placements: [supplyPlacement ?? "APPSTORE_SEARCH_RESULTS"],
                };
            }
            if (sharedBudgetOrderIds?.length) {
                body.sharedBudgets = sharedBudgetOrderIds;
            }
            const resp = await client.post("/campaigns", body);
            return {
                content: [
                    { type: "text", text: `Created campaign "${resp.result.name}" (ID: ${resp.result.id}). Next: platform_create_ad_group → platform_add_keywords → platform_create_ad.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Update ---
    server.registerTool("platform_update_campaign", {
        title: "Update Campaign (Platform API)",
        description: "Partially update a campaign: name, status, dailyBudget, campaignTargeting, bidStrategy, or sharedBudgets. Only include fields to change.",
        inputSchema: {
            campaignId: z.number().describe("Campaign ID"),
            name: z.string().optional().describe("New campaign name"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("New status"),
            dailyBudgetAmount: z.string().optional().describe("New daily budget amount"),
            dailyBudgetCurrency: z.string().optional().describe("Currency for the new daily budget"),
            targetCpaAmount: z.string().optional().describe("New target CPA amount"),
            targetCpaCurrency: z.string().optional().describe("Currency for target CPA"),
            countriesOrRegions: z.array(z.string()).optional().describe("Replace geo targeting included countries"),
            placements: z.array(z.string()).optional().describe("Replace targeting placements"),
            bidStrategyType: z.enum(["MANUAL_CPT", "MANUAL_CPM", "MAX_CONVERSIONS", "MAX_ENGAGEMENTS"]).optional().describe("New bid strategy type"),
            bidStrategyGoal: z.enum(["TAP", "IMPRESSION", "INSTALL"]).optional().describe("New bid strategy goal"),
            sharedBudgetOrderIds: z.array(z.number()).optional().describe("Replace shared budget order IDs"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, name, status, dailyBudgetAmount, dailyBudgetCurrency, targetCpaAmount, targetCpaCurrency, countriesOrRegions, placements, bidStrategyType, bidStrategyGoal, sharedBudgetOrderIds }) => {
        try {
            const existing = await client.get(`/campaigns/${campaignId}`);
            const body = {};
            if (name)
                body.name = name;
            if (status)
                body.status = status;
            if (dailyBudgetAmount) {
                body.dailyBudget = {
                    amount: dailyBudgetAmount,
                    currency: dailyBudgetCurrency ?? "USD",
                };
            }
            if (targetCpaAmount) {
                body.targetCpa = {
                    amount: targetCpaAmount,
                    currency: targetCpaCurrency ?? dailyBudgetCurrency ?? existing.result.targetCpa?.currency ?? "USD",
                };
            }
            if (countriesOrRegions || placements) {
                const t = existing.result.campaignTargeting ?? {};
                body.campaignTargeting = {
                    ...(countriesOrRegions ? { geoTargeting: { included: countriesOrRegions } } : t.geoTargeting ? { geoTargeting: t.geoTargeting } : {}),
                    ...(placements ? { placements } : t.placements ? { placements: t.placements } : {}),
                };
            }
            if (bidStrategyType || bidStrategyGoal) {
                const currentType = existing.result.bidStrategy?.bidStrategyType;
                const currentGoal = existing.result.bidStrategy?.bidStrategyGoal;
                const nextType = bidStrategyType ?? currentType;
                const nextGoal = bidStrategyGoal ?? currentGoal;
                if (!nextType || !nextGoal) {
                    throw new Error("Current bid strategy is incomplete; refusing partial strategy update.");
                }
                validateBidStrategyPair(nextType, nextGoal);
                body.bidStrategy = {
                    bidStrategyType: nextType,
                    bidStrategyGoal: nextGoal,
                };
            }
            if (sharedBudgetOrderIds)
                body.sharedBudgets = sharedBudgetOrderIds;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            assertMaxConversionsMutationAllowed(existing.result, body);
            const resp = await client.put(`/campaigns/${campaignId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated campaign "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Delete ---
    server.registerTool("platform_delete_campaign", {
        title: "Delete Campaign (Platform API)",
        description: "Soft-delete a campaign and cascade to its ad groups, keywords, and ads. The campaign must be paused first. This cannot be undone — consider pausing instead.",
        inputSchema: {
            campaignId: z.number().describe("Campaign ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ campaignId }) => {
        try {
            const existing = await client.get(`/campaigns/${campaignId}`);
            if (existing.result.status !== "PAUSED") {
                throw new Error("Campaign must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/campaigns/${campaignId}`);
            return {
                content: [{ type: "text", text: `Deleted campaign ${campaignId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatCampaign(c) {
    return [
        `Campaign: ${c.name} (ID: ${c.id})`,
        `Status: ${c.status} / Display: ${c.displayStatus}`,
        `Promotes: ${c.promotedObjectType} ${c.promotedObjectId}`,
        `Supply: ${c.supplySource} / ${c.supplyPlacement}`,
        `Bid Strategy: ${c.bidStrategy?.bidStrategyType} (${c.bidStrategy?.bidStrategyGoal})`,
        c.dailyBudget ? `Daily Budget: ${formatMoney(c.dailyBudget)}` : null,
        c.sharedBudgets?.length ? `Shared Budgets: ${c.sharedBudgets.join(", ")}` : null,
        c.campaignTargeting?.geoTargeting?.included?.length
            ? `Countries: ${c.campaignTargeting.geoTargeting.included.join(", ")}`
            : null,
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=campaigns.js.map