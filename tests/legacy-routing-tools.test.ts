import assert from "node:assert/strict";
import test from "node:test";

import { registerCampaignTools } from "../src/tools/campaigns.js";


type Handler = (args: Record<string, unknown>) => Promise<any>;

function capture(client: any): Map<string, Handler> {
  const handlers = new Map<string, Handler>();
  registerCampaignTools({
    registerTool(name: string, _schema: unknown, handler: Handler) {
      handlers.set(name, handler);
    },
  } as never, client);
  return handlers;
}


test("legacy v5 campaign creation defaults PAUSED", async () => {
  let posted: any;
  const handlers = capture({
    post: async (_path: string, body: unknown) => {
      posted = body;
      return { data: { id: 7, name: "safe" } };
    },
  });
  const result = await handlers.get("create_campaign")!({
    name: "safe",
    adamId: 1,
    dailyBudgetAmount: "20",
    countriesOrRegions: ["US"],
  });
  assert.equal(result.isError, undefined);
  assert.equal(posted.status, "PAUSED");
});


test("legacy v5 MAX campaign allows only target CPA, daily budget, or pause", async () => {
  let putCalls = 0;
  const existing = {
    id: 7,
    name: "MC",
    status: "PAUSED",
    biddingStrategy: "MAX_CONVERSIONS",
    supplySources: ["APPSTORE_SEARCH_RESULTS"],
    targetCpa: { amount: "6", currency: "USD" },
  };
  const handlers = capture({
    get: async () => ({ data: existing }),
    put: async (_path: string, body: unknown) => {
      putCalls += 1;
      return { data: { ...existing, ...(body as any).campaign } };
    },
  });
  const update = handlers.get("update_campaign")!;
  assert.equal((await update({ campaignId: 7, name: "blocked" })).isError, true);
  assert.equal((await update({ campaignId: 7, status: "ENABLED" })).isError, true);
  assert.equal(putCalls, 0);
  assert.equal((await update({ campaignId: 7, targetCpaAmount: "7" })).isError, undefined);
  assert.equal((await update({ campaignId: 7, dailyBudgetAmount: "100" })).isError, undefined);
  assert.equal(putCalls, 2);
});


test("legacy v5 enabled campaign cannot be deleted", async () => {
  let deletes = 0;
  const handlers = capture({
    get: async () => ({ data: { id: 7, status: "ENABLED" } }),
    delete: async () => { deletes += 1; },
  });
  const result = await handlers.get("delete_campaign")!({ campaignId: 7 });
  assert.equal(result.isError, true);
  assert.equal(deletes, 0);
  assert.match(result.content[0].text, /PAUSED/);
});
