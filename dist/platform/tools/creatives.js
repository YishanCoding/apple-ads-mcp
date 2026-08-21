import { z } from "zod";
import { handlePlatformError, buildPlatformQuery } from "../utils.js";
export function registerPlatformCreativeTools(server, client) {
    server.registerTool("platform_list_creatives", {
        title: "List / Query Creatives (Platform API)",
        description: "List or search creatives via the Platform API query endpoint. Creatives link product pages to ads — you need a creative before you can create an ad. Filter by adamId for a specific app.",
        inputSchema: {
            adamId: z.number().optional().describe("Filter by app Adam ID"),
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
    }, async ({ adamId, limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            const filters = [...(conditions ?? [])];
            if (adamId)
                filters.push({ field: "adamId", operator: "EQUALS", value: adamId });
            const body = buildPlatformQuery({ limit, offset, sortBy, sortOrder, conditions: filters });
            const resp = await client.query("/creatives", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} creative(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((c, i) => `--- Creative ${i + 1} ---\n${formatCreative(c)}`),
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
    server.registerTool("platform_get_creative", {
        title: "Get Creative (Platform API)",
        description: "Get full details of a specific creative including its associated app, type, and status.",
        inputSchema: {
            creativeId: z.number().describe("Creative ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ creativeId }) => {
        try {
            const resp = await client.get(`/creatives/${creativeId}`);
            return {
                content: [
                    { type: "text", text: formatCreative(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_create_creative", {
        title: "Create Creative (Platform API)",
        description: `Create a new creative for use in ads. Creatives are based on App Store product pages. Use platform_list_product_pages to find available product pages for the app, then provide the productPageId.

After creation, use platform_create_ad to attach the creative to an ad group.`,
        inputSchema: {
            adamId: z.number().describe("App Adam ID"),
            name: z.string().describe("Creative name"),
            productPageId: z.string().optional().describe("Product page ID (use platform_list_product_pages to find)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ adamId, name, productPageId }) => {
        try {
            const body = { adamId, name, type: "CUSTOM_PRODUCT_PAGE" };
            if (productPageId)
                body.productPageId = productPageId;
            const resp = await client.post("/creatives", body);
            return {
                content: [
                    { type: "text", text: `Created creative "${resp.result.name}" (ID: ${resp.result.id}). Use platform_create_ad to attach it to an ad group.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_update_creative", {
        title: "Update Creative (Platform API)",
        description: "Update a creative's name or product page.",
        inputSchema: {
            creativeId: z.number().describe("Creative ID"),
            name: z.string().optional().describe("New creative name"),
            productPageId: z.string().optional().describe("New product page ID"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ creativeId, name, productPageId }) => {
        try {
            const body = {};
            if (name)
                body.name = name;
            if (productPageId)
                body.productPageId = productPageId;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/creatives/${creativeId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated creative "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_delete_creative", {
        title: "Delete Creative (Platform API)",
        description: "Soft-delete a creative. Cannot be undone.",
        inputSchema: {
            creativeId: z.number().describe("Creative ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ creativeId }) => {
        try {
            await client.delete(`/creatives/${creativeId}`);
            return {
                content: [{ type: "text", text: `Deleted creative ${creativeId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Product Pages ---
    server.registerTool("platform_list_product_pages", {
        title: "List Product Pages (Platform API)",
        description: "List all product pages for an app. Product pages are App Store page variations that can be used as creatives for custom product page ads. Shows which page is the default and each page's state.",
        inputSchema: {
            adamId: z.number().describe("App Adam ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ adamId }) => {
        try {
            const resp = await client.query(`/product-pages?adamId=${adamId}`, {});
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = items
                .map((pp) => `${pp.name} (ID: ${pp.id})${pp.isDefault ? " [DEFAULT]" : ""} — State: ${pp.state}`)
                .join("\n");
            return {
                content: [
                    { type: "text", text: `Found ${items.length} product page(s) for app ${adamId}:\n${text}` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_product_page", {
        title: "Get Product Page (Platform API)",
        description: "Get details of a specific product page by ID.",
        inputSchema: {
            productPageId: z.string().describe("The product page ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ productPageId }) => {
        try {
            const resp = await client.get(`/product-pages/${productPageId}`);
            const pp = resp.result;
            return {
                content: [
                    { type: "text", text: `Product Page: ${pp.name} (ID: ${pp.id})${pp.isDefault ? " [DEFAULT]" : ""}\nState: ${pp.state}` },
                    { type: "text", text: JSON.stringify(pp, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    // --- Assets ---
    server.registerTool("platform_list_assets", {
        title: "List Assets (Platform API)",
        description: "List assets for an ad account. Assets are creative materials used with Apple Maps brand ads.",
        inputSchema: {
            limit: z.number().optional().describe("Max results (default 50)"),
            offset: z.number().optional().describe("Pagination offset"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ limit, offset }) => {
        try {
            const resp = await client.query("/assets", buildPlatformQuery({ limit, offset }));
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            return {
                content: [
                    { type: "text", text: `Found ${items.length} asset(s).` },
                    { type: "text", text: JSON.stringify(items, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_get_asset", {
        title: "Get Asset (Platform API)",
        description: "Get details of a specific asset by ID.",
        inputSchema: {
            assetId: z.string().describe("Asset ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ assetId }) => {
        try {
            const resp = await client.get(`/assets/${assetId}`);
            return {
                content: [
                    { type: "text", text: `Asset ${assetId}:` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_delete_asset", {
        title: "Delete Asset (Platform API)",
        description: "Delete an asset by ID. Cannot be undone.",
        inputSchema: {
            assetId: z.string().describe("Asset ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ assetId }) => {
        try {
            await client.delete(`/assets/${assetId}`);
            return {
                content: [{ type: "text", text: `Deleted asset ${assetId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatCreative(c) {
    return [
        `Creative: ${c.name} (ID: ${c.id})`,
        `Type: ${c.type}`,
        c.adamId ? `Adam ID: ${c.adamId}` : null,
        c.productPageId ? `Product Page: ${c.productPageId}` : null,
        c.status ? `Status: ${c.status}` : null,
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=creatives.js.map