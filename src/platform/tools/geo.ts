import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import type { PlatformGeoLocation } from "../types.js";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";

export function registerPlatformGeoTools(server: McpServer, client: PlatformApiClient) {
  server.registerTool(
    "platform_search_geolocations",
    {
      title: "Search Geo Locations (Platform API)",
      description: "Search for geographic targeting locations by query string. Returns location ID, display name, type (COUNTRY, STATE, CITY, METRO_AREA, ZIP), and country code. Use the returned IDs in campaign or ad group geo targeting.",
      inputSchema: {
        query: z.string().describe("Location search query (e.g. 'New York', 'California', 'US')"),
        countryCode: z.string().optional().describe("Limit results to a country (ISO 3166-1 alpha-2, e.g. 'US')"),
        locationType: z.enum(["COUNTRY", "STATE", "CITY", "METRO_AREA", "ZIP", "NEIGHBORHOOD"]).optional().describe("Filter by location type"),
        limit: z.number().optional().describe("Max results (default 50)"),
        offset: z.number().optional().describe("Pagination offset"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ query, countryCode, locationType, limit, offset }) => {
      try {
        const conditions: Array<{ field: string; operator: string; value?: unknown }> = [
          { field: "query", operator: "EQUALS", value: query },
        ];
        if (countryCode) conditions.push({ field: "countryCode", operator: "EQUALS", value: countryCode });
        if (locationType) conditions.push({ field: "locationType", operator: "EQUALS", value: locationType });
        const body = buildPlatformQuery({ limit, offset, conditions });
        const resp = await client.query<PlatformGeoLocation>("/geo-locations", body);
        const items = Array.isArray(resp.result) ? resp.result : [resp.result];
        const text = [
          `Found ${items.length} location(s) for query "${query}":`,
          "",
          ...items.map((loc) => `${loc.displayName} (ID: ${loc.id}) — ${loc.type}${loc.countryCode ? ` [${loc.countryCode}]` : ""}`),
        ].join("\n");
        return {
          content: [
            { type: "text", text },
            { type: "text", text: JSON.stringify(items, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );

  server.registerTool(
    "platform_get_geolocation",
    {
      title: "Get Geo Location (Platform API)",
      description: "Get details of a specific geographic location by ID.",
      inputSchema: {
        locationId: z.string().describe("Geo location ID"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ locationId }) => {
      try {
        const resp = await client.get<PlatformGeoLocation>(`/geo-locations/${locationId}`);
        const loc = resp.result;
        return {
          content: [
            { type: "text", text: `${loc.displayName} (ID: ${loc.id}) — ${loc.type}${loc.countryCode ? ` [${loc.countryCode}]` : ""}` },
            { type: "text", text: JSON.stringify(loc, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    }
  );
}
