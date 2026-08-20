import { z } from "zod";
import { handlePlatformError, formatMoney, buildPlatformReportRequest } from "../utils.js";
/**
 * Platform API reports.
 * - App Store reports: /reports/apps/{...}
 * - Apple Maps reports: /reports/brands/{...}
 * Response shape mirrors v5 reports: rows with metadata + total metrics.
 * Supports groupBy and granularity (preserving the v5 features from 7baef6c).
 */
export function registerPlatformReportTools(server, client) {
    server.registerTool("platform_get_campaign_report", {
        title: "Campaign Performance Report (Platform API)",
        description: "Get performance metrics for campaigns over a date range (App Store or Apple Maps). Returns impressions, taps, installs, spend, CPA, CPT, TTR, and conversion rates. Optionally segment by dimension (ageRange, gender, deviceClass, countryCode, adminArea) via groupBy.",
        inputSchema: {
            campaignId: z.number().optional().describe("Filter to a specific campaign (omit for all)"),
            reportType: z.enum(["apps", "brands"]).optional().describe("Report type: 'apps' (App Store, default) or 'brands' (Apple Maps)"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s)"),
            limit: z.number().optional().describe("Max rows (default 100)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, reportType, startDate, endDate, granularity, groupBy, limit }) => {
        try {
            const conditions = campaignId
                ? [{ field: "campaignId", operator: "EQUALS", values: [String(campaignId)] }]
                : undefined;
            const body = buildPlatformReportRequest({
                startTime: startDate,
                endTime: endDate,
                granularity,
                groupBy,
                conditions,
                orderBy: [{ field: "localSpend", sortOrder: "DESCENDING" }],
                limit,
                returnRowTotals: true,
                returnGrandTotals: true,
            });
            const rt = reportType ?? "apps";
            const resp = await client.post(`/reports/${rt}/campaigns`, body);
            const rows = Array.isArray(resp.result) ? resp.result : resp.result?.rows ?? [];
            return formatReportResponse("Campaign", startDate, endDate, rows, groupBy);
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_adgroup_report", {
        title: "Ad Group Performance Report (Platform API)",
        description: "Get performance metrics for ad groups within a campaign (App Store or Apple Maps). Compare ad group performance to identify which targeting strategies work best.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            reportType: z.enum(["apps", "brands"]).optional().describe("'apps' (default) or 'brands'"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s)"),
            limit: z.number().optional().describe("Max rows (default 100)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, reportType, startDate, endDate, granularity, groupBy, limit }) => {
        try {
            const body = buildPlatformReportRequest({
                startTime: startDate,
                endTime: endDate,
                granularity,
                groupBy,
                conditions: [{ field: "campaignId", operator: "EQUALS", values: [String(campaignId)] }],
                orderBy: [{ field: "localSpend", sortOrder: "DESCENDING" }],
                limit,
                returnRowTotals: true,
            });
            const rt = reportType ?? "apps";
            const resp = await client.post(`/reports/${rt}/adgroups`, body);
            const rows = Array.isArray(resp.result) ? resp.result : resp.result?.rows ?? [];
            return formatReportResponse("Ad Group", startDate, endDate, rows, groupBy);
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_ad_report", {
        title: "Ad Performance Report (Platform API)",
        description: "Get performance metrics per ad variation within a campaign. Compare creative performance to identify which ads drive the best CPA.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            reportType: z.enum(["apps", "brands"]).optional().describe("'apps' (default) or 'brands'"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s)"),
            limit: z.number().optional().describe("Max rows (default 100)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, reportType, startDate, endDate, granularity, groupBy, limit }) => {
        try {
            const body = buildPlatformReportRequest({
                startTime: startDate,
                endTime: endDate,
                granularity,
                groupBy,
                conditions: [{ field: "campaignId", operator: "EQUALS", values: [String(campaignId)] }],
                orderBy: [{ field: "localSpend", sortOrder: "DESCENDING" }],
                limit,
                returnRowTotals: true,
            });
            const rt = reportType ?? "apps";
            const resp = await client.post(`/reports/${rt}/ads`, body);
            const rows = Array.isArray(resp.result) ? resp.result : resp.result?.rows ?? [];
            return formatReportResponse("Ad", startDate, endDate, rows, groupBy);
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_keyword_report", {
        title: "Keyword Performance Report (Platform API)",
        description: "Get keyword-level performance metrics: impressions, taps, installs, spend, CPA, CPT, and conversion rate per keyword. Essential for bid optimization.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            adGroupId: z.number().optional().describe("Filter to a specific ad group"),
            reportType: z.enum(["apps", "brands"]).optional().describe("'apps' (default) or 'brands'"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s)"),
            limit: z.number().optional().describe("Max rows (default 100)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, adGroupId, reportType, startDate, endDate, granularity, groupBy, limit }) => {
        try {
            const conditions = [
                { field: "campaignId", operator: "EQUALS", values: [String(campaignId)] },
                ...(adGroupId ? [{ field: "adGroupId", operator: "EQUALS", values: [String(adGroupId)] }] : []),
            ];
            const body = buildPlatformReportRequest({
                startTime: startDate,
                endTime: endDate,
                granularity,
                groupBy,
                conditions,
                orderBy: [{ field: "localSpend", sortOrder: "DESCENDING" }],
                limit,
                returnRowTotals: true,
            });
            const rt = reportType ?? "apps";
            const resp = await client.post(`/reports/${rt}/keywords`, body);
            const rows = Array.isArray(resp.result) ? resp.result : resp.result?.rows ?? [];
            return formatReportResponse("Keyword", startDate, endDate, rows, groupBy);
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_search_term_report", {
        title: "Search Term Report (Platform API)",
        description: "Get the actual user search queries that triggered your ads, with performance metrics per term. Use this to find new keywords and negative keywords.",
        inputSchema: {
            campaignId: z.number().describe("The campaign ID"),
            adGroupId: z.number().optional().describe("Filter to a specific ad group"),
            reportType: z.enum(["apps", "brands"]).optional().describe("'apps' (default) or 'brands'"),
            startDate: z.string().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().describe("End date (YYYY-MM-DD)"),
            granularity: z.enum(["HOURLY", "DAILY", "WEEKLY", "MONTHLY"]).optional().describe("Time granularity (default DAILY)"),
            groupBy: z.array(z.enum(["ageRange", "gender", "deviceClass", "countryCode", "adminArea"])).optional().describe("Segment results by dimension(s)"),
            limit: z.number().optional().describe("Max rows (default 100)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, adGroupId, reportType, startDate, endDate, granularity, groupBy, limit }) => {
        try {
            const conditions = [
                { field: "campaignId", operator: "EQUALS", values: [String(campaignId)] },
                ...(adGroupId ? [{ field: "adGroupId", operator: "EQUALS", values: [String(adGroupId)] }] : []),
            ];
            const body = buildPlatformReportRequest({
                startTime: startDate,
                endTime: endDate,
                granularity,
                groupBy,
                conditions,
                orderBy: [{ field: "localSpend", sortOrder: "DESCENDING" }],
                limit,
                returnRowTotals: true,
            });
            const rt = reportType ?? "apps";
            const resp = await client.post(`/reports/${rt}/searchterms`, body);
            const rows = Array.isArray(resp.result) ? resp.result : resp.result?.rows ?? [];
            return formatReportResponse("Search Term", startDate, endDate, rows, groupBy);
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatReportResponse(label, startDate, endDate, rows, groupBy) {
    if (rows.length === 0) {
        return { content: [{ type: "text", text: `No ${label.toLowerCase()} data found for the specified date range.` }] };
    }
    const summaries = rows.map((row) => {
        const meta = Object.entries(row.metadata)
            .map(([k, v]) => `${k}: ${String(v)}`)
            .join(", ");
        const metrics = [
            `Impressions: ${(row.total?.impressions ?? 0).toLocaleString()}`,
            `Taps: ${(row.total?.taps ?? 0).toLocaleString()}`,
            `TTR: ${((row.total?.ttr ?? 0) * 100).toFixed(2)}%`,
            `Installs: ${(row.total?.installs ?? 0).toLocaleString()}`,
            `Conversion Rate: ${((row.total?.conversionRate ?? 0) * 100).toFixed(2)}%`,
            `Avg CPA: ${formatMoney(row.total?.avgCPA)}`,
            `Spend: ${formatMoney(row.total?.localSpend)}`,
        ].join("\n");
        return `${meta}\n${metrics}`;
    });
    const text = [
        `${label} Report (${startDate} to ${endDate}):`,
        groupBy?.length ? `Grouped by: ${groupBy.join(", ")}` : null,
        "",
        ...summaries.map((s, i) => `--- ${label} ${i + 1} ---\n${s}`),
    ]
        .filter((l) => l !== null)
        .join("\n");
    return {
        content: [
            { type: "text", text },
            { type: "text", text: JSON.stringify(rows, null, 2) },
        ],
    };
}
//# sourceMappingURL=reports.js.map