import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import { handlePlatformError } from "../utils.js";

export function registerPlatformSearchAppTools(server: McpServer, client: PlatformApiClient) {
  server.registerTool(
    "platform_search_apps",
    {
      title: "Search Apps (Platform API)",
      description: "Search for apps on the App Store by name or Adam ID. Returns matching apps with their adamId (needed for creating APPSTORE_APP campaigns), bundle ID, and app name.",
      inputSchema: {
        query: z.string().describe("Search query (app name or partial name)"),
        limit: z.number().optional().describe("Max results (default 10)"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ query, limit }) => {
      try {
        const resp = await client.query<Record<string, unknown>>(
          `/search-apps?query=${encodeURIComponent(query)}&limit=${limit ?? 10}`,
          {}
        );
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        const text = items.length
          ? items
              .map((app, i) => `${i + 1}. ${app.name} (Adam ID: ${app.adamId})${app.bundleId ? ` — ${app.bundleId}` : ""}`)
              .join("\n")
          : "No apps found. Check the search query.";
        return {
          content: [
            { type: "text", text: `Found ${items.length} app(s) for query "${query}":\n${text}` },
            { type: "text", text: JSON.stringify(items, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_app_details",
    {
      title: "Get App Details (Platform API)",
      description: "Get details of a specific app by Adam ID: name, bundle ID, category, and other metadata.",
      inputSchema: {
        adamId: z.number().describe("App Adam ID"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ adamId }) => {
      try {
        const resp = await client.get<Record<string, unknown>>(`/apps/${adamId}`);
        return {
          content: [
            { type: "text", text: `App ${adamId}:` },
            { type: "text", text: JSON.stringify(resp.result, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_app_eligibility",
    {
      title: "Check App Eligibility (Platform API)",
      description: "Check whether an app is eligible for advertising via Apple Search Ads, and get creative rejection reasons if applicable. Use this before creating campaigns to confirm the app can be promoted.",
      inputSchema: {
        adamId: z.number().describe("App Adam ID"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ adamId }) => {
      try {
        const resp = await client.get<Record<string, unknown>>(`/apps/${adamId}/eligibility`);
        const el = resp.result;
        const eligible = el.isEligible ?? el.eligible ?? el.appEligibility ?? "unknown";
        return {
          content: [
            { type: "text", text: `App ${adamId} eligibility: ${String(eligible)}` },
            { type: "text", text: JSON.stringify(el, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );
}
