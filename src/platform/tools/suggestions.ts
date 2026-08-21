import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import type { PlatformSuggestion } from "../types.js";
import { handlePlatformError } from "../utils.js";

/**
 * Suggestions — keyword, phrase, category, and CPA suggestions.
 * Net-new in the Platform API.
 */
export function registerPlatformSuggestionTools(server: McpServer, client: PlatformApiClient) {
  server.registerTool(
    "platform_get_keyword_suggestions",
    {
      title: "Get Keyword Suggestions (Platform API)",
      description: "Get suggested keywords for an ad group or campaign. Suggestions are based on your app/brand and market conditions. Use them to expand targeting.",
      inputSchema: {
        adGroupId: z.number().optional().describe("Ad group to get suggestions for"),
        campaignId: z.number().optional().describe("Campaign to get suggestions for"),
        limit: z.number().optional().describe("Max results (default 50)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ adGroupId, campaignId, limit }) => {
      try {
        const params = new URLSearchParams();
        if (adGroupId) params.set("adGroupId", String(adGroupId));
        if (campaignId) params.set("campaignId", String(campaignId));
        if (limit) params.set("limit", String(limit));
        const qs = params.toString();
        const resp = await client.query<PlatformSuggestion>(
          `/suggestions/keywords${qs ? `?${qs}` : ""}`,
          {}
        );
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        return formatSuggestions("keyword", items);
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_search_term_suggestions",
    {
      title: "Get Search Term Suggestions (Platform API)",
      description: "Get suggested search terms/phrases that could drive traffic for your app or brand. These are the actual queries users type into the App Store or Maps.",
      inputSchema: {
        adGroupId: z.number().optional().describe("Ad group to get suggestions for"),
        campaignId: z.number().optional().describe("Campaign to get suggestions for"),
        limit: z.number().optional().describe("Max results (default 50)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ adGroupId, campaignId, limit }) => {
      try {
        const params = new URLSearchParams();
        if (adGroupId) params.set("adGroupId", String(adGroupId));
        if (campaignId) params.set("campaignId", String(campaignId));
        if (limit) params.set("limit", String(limit));
        const qs = params.toString();
        const resp = await client.query<PlatformSuggestion>(
          `/suggestions/phrases${qs ? `?${qs}` : ""}`,
          {}
        );
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        return formatSuggestions("search term", items);
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_campaign_suggestions",
    {
      title: "Get Campaign Suggestions (Platform API)",
      description: "Get suggested campaign settings — e.g. target CPA adjustments or budget recommendations. Use these as guidance for campaign optimization.",
      inputSchema: {
        campaignId: z.number().optional().describe("Campaign to get suggestions for"),
        limit: z.number().optional().describe("Max results (default 50)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ campaignId, limit }) => {
      try {
        const params = new URLSearchParams();
        if (campaignId) params.set("campaignId", String(campaignId));
        if (limit) params.set("limit", String(limit));
        const qs = params.toString();
        const resp = await client.query<PlatformSuggestion>(
          `/suggestions/campaigns${qs ? `?${qs}` : ""}`,
          {}
        );
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        return formatSuggestions("campaign", items);
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );
}

function formatSuggestions(
  label: string,
  items: PlatformSuggestion[]
): { content: { type: "text"; text: string }[] } {
  if (!items.length) {
    return { content: [{ type: "text", text: `No ${label} suggestions found.` }] };
  }
  const text = items
    .map((s, i) => {
      const parts = [
        s.text ?? s.matchType ?? `${label} ${i + 1}`,
        s.matchType ? `(${s.matchType})` : null,
        s.bidAmount ? ` bid ${s.bidAmount.amount} ${s.bidAmount.currency}` : null,
        s.impressionShare !== undefined ? ` IS ${(s.impressionShare * 100).toFixed(0)}%` : null,
        s.searchPopularity !== undefined ? ` popularity ${s.searchPopularity}` : null,
      ]
        .filter(Boolean)
        .join(" ");
      return `- ${parts}`;
    })
    .join("\n");
  return {
    content: [
      { type: "text", text: `Found ${items.length} ${label} suggestion(s):\n${text}` },
      { type: "text", text: JSON.stringify(items, null, 2) },
    ],
  };
}
