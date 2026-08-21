import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import { handlePlatformError } from "../utils.js";

const bulkItemSchema = z.object({
  correlationId: z.number().int().nonnegative().describe("Client-defined ID used to match the response item"),
  data: z.record(z.unknown()).describe("Keyword or negative keyword fields for this operation"),
});

const bulkInputSchema = {
  items: z.array(bulkItemSchema).min(1).max(5000).describe("Items to create or update"),
  allowPartialSuccess: z.boolean().optional().describe("Process valid items when other items fail validation"),
};

interface BulkItemResult {
  correlationId: number;
  operation?: string;
  success: boolean;
  result?: unknown;
  error?: { code?: string; message?: string; details?: unknown };
}

interface BulkResponse {
  result?: BulkItemResult[];
  error?: unknown;
}

export function registerPlatformBulkOperationTools(server: McpServer, client: PlatformApiClient) {
  registerBulkTool(
    server,
    client,
    "platform_bulk_create_keywords",
    "Bulk Create Keywords (Platform API)",
    "Create multiple keywords across ad groups in one request.",
    "/keywords/bulk-create",
    "CREATE",
  );
  registerBulkTool(
    server,
    client,
    "platform_bulk_update_keywords",
    "Bulk Update Keywords (Platform API)",
    "Update multiple keywords in one request. Include the keyword ID in each data object.",
    "/keywords/bulk-update",
    "UPDATE",
  );
  registerBulkTool(
    server,
    client,
    "platform_bulk_create_negative_keywords",
    "Bulk Create Negative Keywords (Platform API)",
    "Create campaign-level or ad-group-level negative keywords in one request.",
    "/negative-keywords/bulk-create",
    "CREATE",
  );
  registerBulkTool(
    server,
    client,
    "platform_bulk_update_negative_keywords",
    "Bulk Update Negative Keywords (Platform API)",
    "Update multiple negative keywords in one request. Include the negative keyword ID in each data object.",
    "/negative-keywords/bulk-update",
    "UPDATE",
  );
}

function registerBulkTool(
  server: McpServer,
  client: PlatformApiClient,
  name: string,
  title: string,
  description: string,
  path: string,
  operation: "CREATE" | "UPDATE",
) {
  server.registerTool(
    name,
    {
      title,
      description,
      inputSchema: bulkInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: operation === "UPDATE", openWorldHint: true },
    },
    async ({ items, allowPartialSuccess }) => {
      try {
        const response = await client.post<BulkItemResult[]>(path, {
          items,
          ...(allowPartialSuccess !== undefined ? { allowPartialSuccess } : {}),
        });
        const itemsResult = Array.isArray(response.result) ? response.result : [];
        return formatBulkResponse(operation, itemsResult, response as unknown as BulkResponse);
      } catch (err) {
        return handlePlatformError(err);
      }
    },
  );
}

function formatBulkResponse(
  operation: string,
  items: BulkItemResult[],
  response: BulkResponse,
): { content: { type: "text"; text: string }[] } {
  const succeeded = items.filter((item) => item.success).length;
  const failed = items.length - succeeded;
  const summary = `${operation} bulk operation: ${succeeded} succeeded, ${failed} failed.`;
  return {
    content: [
      { type: "text", text: summary },
      { type: "text", text: JSON.stringify(response, null, 2) },
    ],
  };
}
