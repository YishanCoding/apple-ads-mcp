import { z } from "zod";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";
/**
 * Recommendations — first-class resource in the Platform API.
 * Replaces the v5 optimization.ts ad-hoc recommendation endpoints.
 */
export function registerPlatformRecommendationTools(server, client) {
    server.registerTool("platform_get_recommendations", {
        title: "Get Recommendations (Platform API)",
        description: "Get optimization recommendations: budget increases, bid adjustments, target CPA changes, keyword suggestions. Recommendations help you scale campaigns that are under-optimized.",
        inputSchema: {
            campaignId: z.number().optional().describe("Filter to a campaign"),
            adGroupId: z.number().optional().describe("Filter to an ad group"),
            recommendationType: z.string().optional().describe("Filter by type (e.g. 'BUDGET', 'BID', 'TARGET_CPA', 'KEYWORD')"),
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ campaignId, adGroupId, recommendationType, limit, offset }) => {
        try {
            const conditions = [];
            if (campaignId)
                conditions.push({ field: "campaignId", operator: "EQUALS", value: campaignId });
            if (adGroupId)
                conditions.push({ field: "adGroupId", operator: "EQUALS", value: adGroupId });
            if (recommendationType)
                conditions.push({ field: "type", operator: "EQUALS", value: recommendationType });
            const body = buildPlatformQuery({ limit, offset, conditions });
            const resp = await client.query("/recommendations", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = items.length
                ? items.map((r, i) => `--- Recommendation ${i + 1} ---\n${formatRecommendation(r)}`).join("\n")
                : "No recommendations found. Your account may be well-optimized.";
            return {
                content: [
                    { type: "text", text: `Found ${items.length} recommendation(s):\n${text}` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_apply_recommendation", {
        title: "Apply Recommendation (Platform API)",
        description: "Apply a recommendation to your account — e.g. accept a budget increase or bid change. This modifies live account settings. Verify the recommendation details before applying.",
        inputSchema: {
            recommendationId: z.string().describe("Recommendation ID (from platform_get_recommendations)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ recommendationId }) => {
        try {
            const resp = await client.post(`/recommendations/${recommendationId}/apply`, {});
            return {
                content: [
                    { type: "text", text: `Applied recommendation ${recommendationId}.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_dismiss_recommendation", {
        title: "Dismiss Recommendation (Platform API)",
        description: "Dismiss a recommendation you don't want to act on. It will not appear in future recommendation queries.",
        inputSchema: {
            recommendationId: z.string().describe("Recommendation ID to dismiss"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ recommendationId }) => {
        try {
            const resp = await client.post(`/recommendations/${recommendationId}/dismiss`, {});
            return {
                content: [
                    { type: "text", text: `Dismissed recommendation ${recommendationId}.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatRecommendation(r) {
    return [
        `Type: ${r.type} (ID: ${r.id})`,
        r.campaignId ? `Campaign: ${r.campaignId}` : null,
        r.adGroupId ? `Ad Group: ${r.adGroupId}` : null,
        r.currentValue !== undefined ? `Current: ${JSON.stringify(r.currentValue)}` : null,
        r.recommendedValue !== undefined ? `Recommended: ${JSON.stringify(r.recommendedValue)}` : null,
        r.expectedImpact ? `Expected Impact: ${r.expectedImpact}` : null,
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=recommendations.js.map