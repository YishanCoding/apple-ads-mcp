import { z } from "zod";
import { handlePlatformError, formatMoney, buildPlatformQuery } from "../utils.js";
export function registerPlatformBudgetOrderTools(server, client) {
    server.registerTool("platform_list_budget_orders", {
        title: "List / Query Budget Orders (Platform API)",
        description: "List or search budget orders. Budget orders are shared budget pools that campaigns can draw from via sharedBudgets. Returns budget order ID, name, status, budget, and dates.",
        inputSchema: {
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
    }, async ({ limit, offset, sortBy, sortOrder, conditions }) => {
        try {
            const body = buildPlatformQuery({ limit, offset, sortBy, sortOrder, conditions });
            const resp = await client.query("/budget-orders", body);
            const items = Array.isArray(resp.result) ? resp.result : [resp.result];
            const text = [
                `Found ${items.length} budget order(s) (total: ${resp.pagination?.totalCount ?? items.length}):`,
                "",
                ...items.map((bo, i) => `--- Budget Order ${i + 1} ---\n${formatBudgetOrder(bo)}`),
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
    server.registerTool("platform_get_budget_order", {
        title: "Get Budget Order (Platform API)",
        description: "Get full details of a specific budget order: budget amount, status, and validity dates.",
        inputSchema: {
            budgetOrderId: z.number().describe("Budget order ID"),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ budgetOrderId }) => {
        try {
            const resp = await client.get(`/budget-orders/${budgetOrderId}`);
            return {
                content: [
                    { type: "text", text: formatBudgetOrder(resp.result) },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_create_budget_order", {
        title: "Create Budget Order (Platform API)",
        description: "Create a new budget order — a shared budget pool that campaigns can draw from. Requires a budget amount and currency. Use platform_update_campaign with sharedBudgetOrderIds to attach campaigns.",
        inputSchema: {
            name: z.string().describe("Budget order name"),
            budgetAmount: z.string().describe("Budget amount (e.g. '10000.00')"),
            currency: z.string().optional().describe("Currency (default USD)"),
            startDate: z.string().optional().describe("Start date (YYYY-MM-DD)"),
            endDate: z.string().optional().describe("End date (YYYY-MM-DD)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async ({ name, budgetAmount, currency, startDate, endDate }) => {
        try {
            const body = {
                name,
                budget: { amount: budgetAmount, currency: currency ?? "USD" },
            };
            if (startDate)
                body.startDate = startDate;
            if (endDate)
                body.endDate = endDate;
            const resp = await client.post("/budget-orders", body);
            return {
                content: [
                    { type: "text", text: `Created budget order "${resp.result.name}" (ID: ${resp.result.id}). Attach campaigns via platform_update_campaign with sharedBudgetOrderIds.` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_update_budget_order", {
        title: "Update Budget Order (Platform API)",
        description: "Update a budget order's name, budget, status, or dates.",
        inputSchema: {
            budgetOrderId: z.number().describe("Budget order ID"),
            name: z.string().optional().describe("New name"),
            budgetAmount: z.string().optional().describe("New budget amount"),
            currency: z.string().optional().describe("Currency for the new budget"),
            status: z.string().optional().describe("New status (e.g. 'ACTIVE', 'ENDED')"),
            startDate: z.string().optional().describe("New start date (YYYY-MM-DD)"),
            endDate: z.string().optional().describe("New end date (YYYY-MM-DD)"),
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async ({ budgetOrderId, name, budgetAmount, currency, status, startDate, endDate }) => {
        try {
            const body = {};
            if (name)
                body.name = name;
            if (budgetAmount)
                body.budget = { amount: budgetAmount, currency: currency ?? "USD" };
            if (status)
                body.status = status;
            if (startDate)
                body.startDate = startDate;
            if (endDate)
                body.endDate = endDate;
            if (Object.keys(body).length === 0) {
                return { content: [{ type: "text", text: "No changes specified." }] };
            }
            const resp = await client.put(`/budget-orders/${budgetOrderId}`, body);
            return {
                content: [
                    { type: "text", text: `Updated budget order "${resp.result.name}" (ID: ${resp.result.id})` },
                    { type: "text", text: JSON.stringify(resp.result, null, 2) },
                ],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
    server.registerTool("platform_delete_budget_order", {
        title: "Delete Budget Order (Platform API)",
        description: "Delete a budget order. Cannot be undone.",
        inputSchema: {
            budgetOrderId: z.number().describe("Budget order ID to delete"),
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    }, async ({ budgetOrderId }) => {
        try {
            await client.delete(`/budget-orders/${budgetOrderId}`);
            return {
                content: [{ type: "text", text: `Deleted budget order ${budgetOrderId}.` }],
            };
        }
        catch (err) {
            return handlePlatformError(err);
        }
    });
}
function formatBudgetOrder(bo) {
    return [
        `Budget Order: ${bo.name} (ID: ${bo.id})`,
        `Status: ${bo.status}`,
        `Budget: ${formatMoney(bo.budget)}`,
        bo.startDate ? `Start: ${bo.startDate}` : null,
        bo.endDate ? `End: ${bo.endDate}` : null,
    ]
        .filter(Boolean)
        .join("\n");
}
//# sourceMappingURL=budget-orders.js.map