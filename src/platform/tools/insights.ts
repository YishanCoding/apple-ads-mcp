import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import type { PlatformInsight, PlatformRecommendation } from "../types.js";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";

/** Insights — impression share, search term popularity, category data. */
export function registerPlatformInsightTools(server: McpServer, client: PlatformApiClient) {
  server.registerTool(
    "platform_get_impression_share_insights",
    {
      title: "Get Impression Share Insights (Platform API)",
      description: "Get impression share data for campaigns, ad groups, or keywords. Impression share shows what % of available impressions your ads captured, helping identify headroom for bid increases.",
      inputSchema: {
        campaignId: z.number().optional().describe("Filter to a campaign"),
        adGroupId: z.number().optional().describe("Filter to an ad group"),
        keywordId: z.number().optional().describe("Filter to a keyword"),
        limit: z.number().optional().describe("Max results (default 50)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ campaignId, adGroupId, keywordId, limit }) => {
      try {
        const conditions: Array<{ field: string; operator: string; value?: unknown }> = [];
        if (campaignId) conditions.push({ field: "campaignId", operator: "EQUALS", value: campaignId });
        if (adGroupId) conditions.push({ field: "adGroupId", operator: "EQUALS", value: adGroupId });
        if (keywordId) conditions.push({ field: "keywordId", operator: "EQUALS", value: keywordId });
        const body = buildPlatformQuery({ limit, conditions });
        const resp = await client.query<PlatformInsight>("/insights/impression-share", body);
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        const text = items.length
          ? items
              .map((i, idx) => {
                const scope = i.campaignId ? `Campaign ${i.campaignId}` : i.adGroupId ? `Ad Group ${i.adGroupId}` : i.keywordId ? `Keyword ${i.keywordId}` : `#${idx + 1}`;
                return `${scope}: Impression Share ${i.impressionShare !== undefined ? `${(i.impressionShare * 100).toFixed(1)}%` : "N/A"}${i.rank ? ` (rank ${i.rank})` : ""}`;
              })
              .join("\n")
          : "No impression share insights found.";
        return {
          content: [
            { type: "text", text: `Found ${items.length} impression share insight(s):\n${text}` },
            { type: "text", text: JSON.stringify(items, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_search_term_popularity",
    {
      title: "Get Search Term Popularity (Platform API)",
      description: "Get search term popularity data — how often terms are searched and how much competition they have. Use this to spot high-opportunity keywords for new campaigns.",
      inputSchema: {
        terms: z.array(z.string()).describe("Search terms to look up (e.g. ['photo editor', 'video maker'])"),
        countryCode: z.string().optional().describe("Country/region code (e.g. 'US')"),
        limit: z.number().optional().describe("Max results (default 50)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ terms, countryCode, limit }) => {
      try {
        const body: Record<string, unknown> = {
          terms,
          ...(countryCode ? { countryCode } : {}),
          ...(limit ? { limit } : {}),
        };
        const resp = await client.post<Record<string, unknown>[]>("/insights/search-terms", body);
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        const text = items.length
          ? items.map((t) => `${t.term ?? t.text ?? "?"}: popularity=${t.popularity ?? t.searchPopularity ?? "N/A"}`).join("\n")
          : "No popularity data found for these terms.";
        return {
          content: [
            { type: "text", text: `Search term popularity:\n${text}` },
            { type: "text", text: JSON.stringify(items, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );
}
