import assert from "node:assert/strict";
import test from "node:test";

import { registerPlatformCampaignTools } from "../src/platform/tools/campaigns.js";
import { registerPlatformKeywordTools } from "../src/platform/tools/keywords.js";


type Handler = (args: Record<string, unknown>) => Promise<any>;

function capture(register: (server: any, client: any) => void, client: any): Map<string, Handler> {
  const handlers = new Map<string, Handler>();
  register({ registerTool(name: string, _schema: unknown, handler: Handler) { handlers.set(name, handler); } }, client);
  return handlers;
}


test("campaign creation defaults PAUSED and validates MAX target CPA", async () => {
  let posted: any;
  const handlers = capture(registerPlatformCampaignTools, {
    post: async (_path: string, body: unknown) => {
      posted = body;
      return { result: { id: 1, name: "MC" } };
    },
  });
  const create = handlers.get("platform_create_campaign")!;
  const missing = await create({
    name: "MC", promotedObjectType: "APPSTORE_APP", promotedObjectId: 1,
    bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL",
  });
  assert.equal(missing.isError, true);
  assert.equal(posted, undefined);

  const created = await create({
    name: "MC", promotedObjectType: "APPSTORE_APP", promotedObjectId: 1,
    bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL",
    targetCpaAmount: "6",
  });
  assert.equal(created.isError, undefined);
  assert.equal(posted.status, "PAUSED");
  assert.deepEqual(posted.targetCpa, { amount: "6", currency: "USD" });
});


test("MAX campaign keyword bid is rejected before outbound PUT", async () => {
  let putCalls = 0;
  const handlers = capture(registerPlatformKeywordTools, {
    get: async (path: string) => path.startsWith("/keywords/")
      ? { result: { id: 10, campaignId: 7, status: "ACTIVE" } }
      : { result: {
          id: 7,
          bidStrategy: { bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL" },
          supplyPlacement: "APPSTORE_SEARCH_RESULTS",
        } },
    put: async () => { putCalls += 1; return { result: {} }; },
  });
  const result = await handlers.get("platform_update_keyword")!({
    keywordId: 10, bidAmount: "1.00",
  });
  assert.equal(result.isError, true);
  assert.equal(putCalls, 0);
  assert.match(result.content[0].text, /MAX_CONVERSIONS/);
});


test("MAX campaign update blocks targeting and enabling but allows target CPA", async () => {
  let putCalls = 0;
  const existing = {
    id: 7,
    name: "MC",
    status: "PAUSED",
    bidStrategy: { bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL" },
    supplyPlacement: "APPSTORE_SEARCH_RESULTS",
    campaignTargeting: {},
  };
  const handlers = capture(registerPlatformCampaignTools, {
    get: async () => ({ result: existing }),
    put: async (_path: string, body: unknown) => {
      putCalls += 1;
      return { result: { ...existing, ...body } };
    },
  });
  const update = handlers.get("platform_update_campaign")!;
  assert.equal((await update({ campaignId: 7, status: "ENABLED" })).isError, true);
  assert.equal((await update({ campaignId: 7, placements: ["APPSTORE_SEARCH_RESULTS"] })).isError, true);
  assert.equal(putCalls, 0);
  assert.equal((await update({ campaignId: 7, targetCpaAmount: "7" })).isError, undefined);
  assert.equal(putCalls, 1);
});


test("enabled campaign cannot be deleted even before confirmation", async () => {
  let deletes = 0;
  const handlers = capture(registerPlatformCampaignTools, {
    get: async () => ({ result: { id: 7, status: "ENABLED" } }),
    delete: async () => { deletes += 1; },
  });
  const result = await handlers.get("platform_delete_campaign")!({ campaignId: 7 });
  assert.equal(result.isError, true);
  assert.equal(deletes, 0);
  assert.match(result.content[0].text, /PAUSED/);
});
