import { z } from "zod";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";
/**
 * Ads on Apple Maps: Brands, Location Groups, Locations.
 * Net-new in the Platform API — no v5 equivalent. These resources only
 * matter for Apple Maps (BUSINESS_BRAND) campaigns.
 */
export function registerPlatformMapsTools(server, client) {
    // ============ Brands ============
    server.registerTool("platform_query_brands", {
        title: "Query Brands (Apple Maps)",
        description: "Search for Apple Maps business brands. Returns brand IDs needed to create BUSINESS_BRAND (Apple Maps) campaigns. Filter by name or category.",
        inputSchema: {
            query: z.string().describe("Search query (brand name)"),
            category: z.string().optional().describe("Business category filter"),
            limit: z.number().optional().describe("Max results (default 50)"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ query, category, limit }) => {
        try {
            const conditions = [
                { field: "name", operator: "CONTAINS", value: query },
            ];
            if (category)
                conditions.push({ field: "category", operator: "EQUALS", value: category });
            const body = buildPlatformQuery({ limit, conditions });
            const resp = await client.query("/brands", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = items.length
                ? items.map((b) => `Brand: ${b.name} (ID: ${b.id})${b.category ? ` — ${b.category}` : ""}`).join("\n")
                : "No brands found.";
            return {
                content: [
                    { type: "text", text: `Found ${items.length} brand(s):\n${text}` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_brand", {
        title: "Get Brand (Apple Maps)",
        description: "Get details of a specific Apple Maps brand by ID.",
        inputSchema: {
            brandId: z.number().describe("Brand ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ brandId }) => {
        try {
            const resp = await client.get(`/brands/${brandId}`);
            return {
                content: [
                    { type: "text", text: `Brand: ${resp.result.name} (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // ============ Location Groups ============
    server.registerTool("platform_list_location_groups", {
        title: "List Location Groups (Apple Maps)",
        description: "List or search Apple Maps location groups. Location groups bundle multiple business locations for targeting Maps brand ads.",
        inputSchema: {
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
            conditions: z.array(z.object({
                field: z.string(),
                operator: z.string(),
                value: z.unknown(),
                ignoreCase: z.boolean().optional(),
            })).optional().describe("Query filters"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset, conditions }) => {
        try {
            const body = buildPlatformQuery({ limit, offset, conditions });
            const resp = await client.query("/location-groups", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = items.length
                ? items.map((lg) => `Location Group: ${lg.name} (ID: ${lg.id})${lg.locations?.length ? ` — ${lg.locations.length} locations` : ""}`).join("\n")
                : "No location groups found.";
            return {
                content: [
                    { type: "text", text: `Found ${items.length} location group(s):\n${text}` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_create_location_group", {
        title: "Create Location Group (Apple Maps)",
        description: "Create a new Apple Maps location group to bundle business locations for Maps brand ad targeting.",
        inputSchema: {
            name: z.string().describe("Location group name"),
            locationIds: z.array(z.number()).optional().describe("Location IDs to include in the group"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ name, locationIds }) => {
        try {
            const body = { name };
            if (locationIds?.length)
                body.locations = locationIds;
            const resp = await client.post("/location-groups", body);
            return {
                content: [
                    { type: "text", text: `Created location group "${resp.result.name}" (ID: ${resp.result.id}).` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_update_location_group", {
        title: "Update Location Group (Apple Maps)",
        description: "Update a location group's name or the locations it bundles.",
        inputSchema: {
            locationGroupId: z.number().describe("Location group ID"),
            name: z.string().optional().describe("New name"),
            locationIds: z.array(z.number()).optional().describe("Replace the locations in the group"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ locationGroupId, name, locationIds }) => {
        try {
            const body = {};
            if (name)
                body.name = name;
            if (locationIds)
                body.locations = locationIds;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/location-groups/${locationGroupId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated location group "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_delete_location_group", {
        title: "Delete Location Group (Apple Maps)",
        description: "Delete a location group. Cannot be undone.",
        inputSchema: {
            locationGroupId: z.number().describe("Location group ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ locationGroupId }) => {
        try {
            await client.delete(`/location-groups/${locationGroupId}`);
            return {
                content: [{ type: "text", text: `Deleted location group ${locationGroupId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // ============ Locations ============
    server.registerTool("platform_list_locations", {
        title: "List Locations (Apple Maps)",
        description: "List or search Apple Maps business locations. Locations are individual storefronts that can be bundled into location groups for Maps brand ad targeting.",
        inputSchema: {
            query: z.string().optional().describe("Search by name or address"),
            brandId: z.number().optional().describe("Filter by brand ID"),
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ query, brandId, limit, offset }) => {
        try {
            const conditions = [];
            if (query)
                conditions.push({ field: "name", operator: "CONTAINS", value: query });
            if (brandId)
                conditions.push({ field: "brandId", operator: "EQUALS", value: brandId });
            const body = buildPlatformQuery({ limit, offset, conditions });
            const resp = await client.query("/locations", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = items.length
                ? items.map((l) => `Location: ${l.name} (ID: ${l.id})${l.address ? ` — ${l.address}` : ""}`).join("\n")
                : "No locations found.";
            return {
                content: [
                    { type: "text", text: `Found ${items.length} location(s):\n${text}` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_location", {
        title: "Get Location (Apple Maps)",
        description: "Get details of a specific Apple Maps business location by ID.",
        inputSchema: {
            locationId: z.number().describe("Location ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ locationId }) => {
        try {
            const resp = await client.get(`/locations/${locationId}`);
            return {
                content: [
                    { type: "text", text: `Location: ${resp.result.name} (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
//# sourceMappingURL=maps.js.map