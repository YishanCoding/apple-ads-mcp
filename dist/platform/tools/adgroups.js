import { z } from "zod";
import { handlePlatformError, formatMoney, buildPlatformQuery } from "../utils.js";
import { assertKeywordBidAllowed } from "../write-safety.js";
export function registerPlatformAdGroupTools(server, client) {
    // --- List / Query ---
    server.registerTool("platform_list_ad_groups", {
        title: "List / Query Ad Groups (Platform API)",
        description: "List or search ad groups via the Platform API query endpoint. Optionally filter by campaignId. Returns ad group ID, name, status, default bid, CPA goal, and targeting.",
        inputSchema: {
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
    }, async ({ campaignId, limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            const filters = [...(conditions ?? [])];
            if (campaignId)
                filters.push({ field: "campaignId", operator: "EQUALS", value: campaignId });
            const body = buildPlatformQuery({ limit, offset, sortBy, sortOrder, conditions: filters });
            const resp = await client.query("/adgroups", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} ad group(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((ag, i) => `--- Ad Group ${i + 1} ---\n${formatAdGroup(ag)}`),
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
    server.registerTool("platform_get_ad_group", {
        title: "Get Ad Group (Platform API)",
        description: "Get full details of a specific ad group: bid settings, CPA goal, status, targeting (device classes, age ranges, genders), and scheduling.",
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adGroupId }) => {
        try {
            const resp = await client.get(`/adgroups/${adGroupId}`);
            return {
                content: [
                    { type: "text", text: formatAdGroup(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Create ---
    server.registerTool("platform_create_ad_group", {
        title: "Create Ad Group (Platform API)",
        description: `Create a new ad group within a campaign. Safe default: PAUSED. defaultBidAmount is allowed only for MANUAL_CPT Search Results campaigns.`,
        inputSchema: {
            campaignId: z.number().describe("Campaign ID"),
            name: z.string().describe("Ad group name"),
            defaultBidAmount: z.string().optional().describe("Default CPC bid (e.g. '1.00'); omit for MAX_CONVERSIONS campaigns"),
            currency: z.string().optional().describe("Currency (default USD)"),
            cpaGoalAmount: z.string().optional().describe("CPA goal (for MAX_CONVERSIONS campaigns)"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("Initial status (safe default PAUSED)"),
            startDate: z.string().optional().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().optional().describe("End date (YYYY-MM-DD)"),
            deviceClasses: z.array(z.enum(["IPAD", "IPHONE"])).optional().describe("Targeted device classes"),
            ageRanges: z.array(z.string()).optional().describe("Targeted age ranges (e.g. ['AGE_18_24','AGE_25_34'])"),
            genders: z.array(z.enum(["MALE", "FEMALE"])).optional().describe("Targeted genders"),
            countriesOrRegions: z.array(z.string()).optional().describe("Geo targeting (country/region codes)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ campaignId, name, defaultBidAmount, currency, cpaGoalAmount, status, startDate, endDate, deviceClasses, ageRanges, genders, countriesOrRegions }) => {
        try {
            const campaign = await client.get(`/campaigns/${campaignId}`);
            if (defaultBidAmount !== undefined)
                assertKeywordBidAllowed(campaign.result);
            if (cpaGoalAmount !== undefined && campaign.result.bidStrategy?.bidStrategyType !== "MAX_CONVERSIONS") {
                throw new Error("cpaGoal is only allowed for MAX_CONVERSIONS campaigns.");
            }
            const body = {
                campaignId,
                name,
                status: status ?? "PAUSED",
            };
            if (defaultBidAmount) {
                body.defaultBidAmount = { amount: defaultBidAmount, currency: currency ?? "USD" };
            }
            if (cpaGoalAmount) {
                body.cpaGoal = { amount: cpaGoalAmount, currency: currency ?? "USD" };
            }
            if (startDate)
                body.startTime = startDate;
            if (endDate)
                body.endTime = endDate;
            if (deviceClasses || ageRanges || genders || countriesOrRegions) {
                body.targeting = {
                    ...(deviceClasses?.length ? { deviceClasses } : {}),
                    ...(ageRanges?.length ? { ageRanges } : {}),
                    ...(genders?.length ? { genders } : {}),
                    ...(countriesOrRegions?.length ? { geoTargeting: { included: countriesOrRegions } } : {}),
                };
            }
            const resp = await client.post("/adgroups", body);
            return {
                content: [
                    { type: "text", text: `Created ad group "${resp.result.name}" (ID: ${resp.result.id}). Next: platform_add_keywords → platform_create_ad.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Update ---
    server.registerTool("platform_update_ad_group", {
        title: "Update Ad Group (Platform API)",
        description: "Partially update an ad group: name, status, defaultBidAmount, cpaGoal, targeting, or schedule. Only include fields to change. Array fields (deviceClasses, ageRanges, genders, geo) are replaced entirely when provided.",
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID"),
            name: z.string().optional().describe("New name"),
            status: z.enum(["ENABLED", "PAUSED"]).optional().describe("New status"),
            defaultBidAmount: z.string().optional().describe("New default bid amount"),
            currency: z.string().optional().describe("Currency for bid/goal amounts"),
            cpaGoalAmount: z.string().optional().describe("New CPA goal amount"),
            startDate: z.string().optional().describe("New start date (YYYY-MM-DD)"),
            endDate: z.string().optional().describe("New end date (YYYY-MM-DD)"),
            deviceClasses: z.array(z.enum(["IPAD", "IPHONE"])).optional().describe("Replace device classes"),
            ageRanges: z.array(z.string()).optional().describe("Replace age ranges"),
            genders: z.array(z.enum(["MALE", "FEMALE"])).optional().describe("Replace genders"),
            countriesOrRegions: z.array(z.string()).optional().describe("Replace geo targeting"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adGroupId, name, status, defaultBidAmount, currency, cpaGoalAmount, startDate, endDate, deviceClasses, ageRanges, genders, countriesOrRegions }) => {
        try {
            let existing;
            if (defaultBidAmount !== undefined || cpaGoalAmount !== undefined
                || deviceClasses !== undefined || ageRanges !== undefined
                || genders !== undefined || countriesOrRegions !== undefined) {
                existing = await client.get(`/adgroups/${adGroupId}`);
            }
            if (defaultBidAmount !== undefined || cpaGoalAmount !== undefined) {
                if (!existing)
                    throw new Error("Ad group metadata unavailable; refusing bid write.");
                const campaign = await client.get(`/campaigns/${existing.result.campaignId}`);
                if (defaultBidAmount !== undefined)
                    assertKeywordBidAllowed(campaign.result);
                if (cpaGoalAmount !== undefined && campaign.result.bidStrategy?.bidStrategyType !== "MAX_CONVERSIONS") {
                    throw new Error("cpaGoal is only allowed for MAX_CONVERSIONS campaigns.");
                }
            }
            const body = {};
            if (name)
                body.name = name;
            if (status)
                body.status = status;
            if (defaultBidAmount)
                body.defaultBidAmount = { amount: defaultBidAmount, currency: currency ?? "USD" };
            if (cpaGoalAmount)
                body.cpaGoal = { amount: cpaGoalAmount, currency: currency ?? "USD" };
            if (startDate)
                body.startTime = startDate;
            if (endDate)
                body.endTime = endDate;
            if (deviceClasses !== undefined || ageRanges !== undefined || genders !== undefined || countriesOrRegions !== undefined) {
                if (!existing)
                    throw new Error("Ad group metadata unavailable; refusing targeting write.");
                const t = existing.result.targeting ?? {};
                body.targeting = {
                    ...(deviceClasses !== undefined ? { deviceClasses } : t.deviceClasses ? { deviceClasses: t.deviceClasses } : {}),
                    ...(ageRanges !== undefined ? { ageRanges } : t.ageRanges ? { ageRanges: t.ageRanges } : {}),
                    ...(genders !== undefined ? { genders } : t.genders ? { genders: t.genders } : {}),
                    ...(countriesOrRegions !== undefined
                        ? { geoTargeting: { included: countriesOrRegions } }
                        : t.geoTargeting ? { geoTargeting: t.geoTargeting } : {}),
                };
            }
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/adgroups/${adGroupId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated ad group "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Delete ---
    server.registerTool("platform_delete_ad_group", {
        title: "Delete Ad Group (Platform API)",
        description: "Soft-delete an ad group and cascade to its keywords and ads. Cannot be undone — consider pausing instead.",
        inputSchema: {
            adGroupId: z.number().describe("Ad group ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ adGroupId }) => {
        try {
            const existing = await client.get(`/adgroups/${adGroupId}`);
            if (existing.result.status !== "PAUSED") {
                throw new Error("Ad group must be PAUSED before irreversible deletion.");
            }
            await client.delete(`/adgroups/${adGroupId}`);
            return {
                content: [{ type: "text", text: `Deleted ad group ${adGroupId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatAdGroup(ag) {
    const t = ag.targeting;
    return [
        `Ad Group: ${ag.name} (ID: ${ag.id})`,
        `Campaign ID: ${ag.campaignId}`,
        `Status: ${ag.status} / Display: ${ag.displayStatus}`,
        `Default Bid: ${formatMoney(ag.defaultBidAmount)}`,
        ag.cpaGoal ? `CPA Goal: ${formatMoney(ag.cpaGoal)}` : null,
        ag.startTime ? `Start: ${ag.startTime}` : null,
        ag.endTime ? `End: ${ag.endTime}` : null,
        t?.deviceClasses?.length ? `Devices: ${t.deviceClasses.join(", ")}` : null,
        t?.ageRanges?.length ? `Ages: ${t.ageRanges.join(", ")}` : null,
        t?.genders?.length ? `Genders: ${t.genders.join(", ")}` : null,
        t?.geoTargeting?.included?.length ? `Countries: ${t.geoTargeting.included.join(", ")}` : null,
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=adgroups.js.map