import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
import { handlePlatformError } from "../utils.js";

interface ChangeHistorySummary {
  dataType?: string;
  count?: number;
  detailId?: string;
  transactionId?: string;
  eventType?: string;
  eventTime?: string;
  entityType?: string;
  entityId?: string;
  userType?: string;
  modifiedBy?: string;
  metas?: Array<{ detailId?: string; entityId?: string; entityType?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

interface ChangeHistoryDetail {
  dataType?: string;
  detailId?: string;
  transactionId?: string;
  eventType?: string;
  eventTime?: string;
  entityType?: string;
  entityId?: string;
  entityMetaData?: Record<string, unknown>;
  changes?: Array<{ field?: string; previousValue?: unknown; updatedValue?: unknown; [key: string]: unknown }>;
  [key: string]: unknown;
}

export function registerPlatformChangeHistoryTools(server: McpServer, client: PlatformApiClient) {
  server.registerTool(
    "platform_query_change_history",
    {
      title: "Query Change History (Platform API)",
      description: "Query campaign entity changes grouped by transaction. Apple requires an eventTime filter; the requested range must be within the API lookback window.",
      inputSchema: {
        startTime: z.string().describe("Start of the eventTime range (ISO 8601)"),
        endTime: z.string().describe("End of the eventTime range (ISO 8601)"),
        entityTypes: z.array(z.string()).optional().describe("Entity types, for example Campaign, AdGroup, Keyword"),
        eventTypes: z.array(z.enum(["CREATE", "UPDATE", "DELETE"])).optional(),
        entityIds: z.array(z.string()).optional(),
        campaignIds: z.array(z.string()).optional(),
        adGroupIds: z.array(z.string()).optional(),
        userIds: z.array(z.string()).optional(),
        userTypes: z.array(z.enum(["CUSTOMER", "CUSTOMER_API", "APPLE_SUPPORT"])).optional(),
        transactionIds: z.array(z.string()).optional(),
        adAccountIds: z.array(z.string()).optional(),
        metadata: z.enum(["none", "latest", "snapshot"]).optional().describe("Metadata mode for detail IDs"),
        timeZone: z.enum(["UTC", "ORTZ"]).optional(),
        needTotals: z.boolean().optional().describe("Request an accurate total count; defaults to true"),
        sortField: z.string().optional().describe("Sortable audit field (default eventTime)"),
        sortOrder: z.enum(["ASC", "DESC"]).optional(),
        offset: z.number().int().min(0).optional(),
        pageSize: z.number().int().min(1).max(1000).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (input) => {
      try {
        const filters = [
          { field: "eventTime", operator: "BETWEEN", value: [input.startTime, input.endTime] },
          ...inFilter("entityType", input.entityTypes),
          ...inFilter("eventType", input.eventTypes),
          ...inFilter("entityId", input.entityIds),
          ...inFilter("campaignId", input.campaignIds),
          ...inFilter("adGroupId", input.adGroupIds),
          ...inFilter("userId", input.userIds),
          ...inFilter("userType", input.userTypes),
          ...inFilter("txnId", input.transactionIds),
          ...inFilter("adAccountId", input.adAccountIds),
        ];
        const body = {
          filters,
          ...(input.sortField ? { sorting: [{ field: input.sortField, order: input.sortOrder ?? "DESC" }] } : {}),
          pagination: { offset: input.offset ?? 0, pageSize: input.pageSize ?? 50 },
          options: {
            needTotals: String(input.needTotals ?? true),
            timeZone: input.timeZone ?? "UTC",
            metadata: input.metadata ?? "none",
          },
        };
        const response = await client.post<ChangeHistorySummary[]>("/change-history/query", body);
        const rows = Array.isArray(response.result) ? response.result : [];
        const summary = rows.length
          ? rows.map((row, index) => `${index + 1}. ${row.eventTime ?? "?"} ${row.eventType ?? "?"} ${row.entityType ?? "?"} (${row.count ?? 0} change(s))`).join("\n")
          : "No change history found for the specified range.";
        return {
          content: [
            { type: "text", text: `Found ${rows.length} change history row(s):\n${summary}` },
            { type: "text", text: JSON.stringify(response, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    },
  );

  server.registerTool(
    "platform_get_change_history_detail",
    {
      title: "Get Change History Detail (Platform API)",
      description: "Retrieve field-level before and after values for one change history detail ID, such as Campaign.123.txn_abc.",
      inputSchema: {
        detailId: z.string().min(1).describe("Composite detail ID returned by the change history query when metadata is latest or snapshot"),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async ({ detailId }) => {
      try {
        const response = await client.get<ChangeHistoryDetail>(`/change-history/${encodeURIComponent(detailId)}`);
        return {
          content: [
            { type: "text", text: `Change history detail ${detailId}:` },
            { type: "text", text: JSON.stringify(response, null, 2) },
          ],
        };
      } catch (err) {
        return handlePlatformError(err);
      }
    },
  );
}

function inFilter(field: string, values: string[] | undefined): Array<{ field: string; operator: "IN"; value: string[] }> {
  return values?.length ? [{ field, operator: "IN", value: values }] : [];
}
