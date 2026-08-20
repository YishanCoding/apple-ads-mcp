import assert from "node:assert/strict";
import test from "node:test";

import {
  PlatformWriteSafetyGate,
  WriteConfirmationRequired,
  assertKeywordBidAllowed,
  assertMaxConversionsMutationAllowed,
  validateBidStrategyPair,
} from "../src/platform/write-safety.js";


test("first write call returns a preview token and never authorizes network output", () => {
  const gate = new PlatformWriteSafetyGate({
    now: () => 1_000,
    tokenFactory: () => "approval-1",
  });
  assert.throws(
    () => gate.assertAuthorized("PUT", "/campaigns/7", { status: "ENABLED" }),
    (error: unknown) => {
      assert.ok(error instanceof WriteConfirmationRequired);
      assert.equal(error.token, "approval-1");
      assert.match(error.message, /ENABLED/);
      return true;
    },
  );
});


test("confirmation is one-time, payload-bound and expires", () => {
  let now = 1_000;
  const gate = new PlatformWriteSafetyGate({
    now: () => now,
    tokenFactory: () => "approval-1",
    ttlMs: 100,
  });
  assert.throws(() => gate.assertAuthorized("PUT", "/campaigns/7", { status: "PAUSED" }));
  gate.confirm("approval-1");
  assert.throws(
    () => gate.assertAuthorized("PUT", "/campaigns/7", { status: "ENABLED" }),
    /payload does not match/i,
  );
  gate.assertAuthorized("PUT", "/campaigns/7", { status: "PAUSED" });
  assert.throws(() => gate.assertAuthorized("PUT", "/campaigns/7", { status: "PAUSED" }));

  gate.confirm("approval-1");
  now = 2_000;
  assert.throws(() => gate.assertAuthorized("PUT", "/campaigns/7", { status: "PAUSED" }), /expired/i);
});


test("irreversible deletes require the exact phrase before arming", () => {
  const gate = new PlatformWriteSafetyGate({
    now: () => 1_000,
    tokenFactory: () => "delete-1",
  });
  assert.throws(() => gate.assertAuthorized("DELETE", "/campaigns/7"));
  assert.throws(() => gate.confirm("delete-1"), /irreversible confirmation/i);
  assert.throws(() => gate.confirm("delete-1", "DELETE CAMPAIGN 8"), /does not match/i);
  gate.confirm("delete-1", "DELETE CAMPAIGN 7");
  gate.assertAuthorized("DELETE", "/campaigns/7");
});


test("legacy POST bulk deletes also require an irreversible phrase", () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "bulk-delete" });
  assert.throws(
    () => gate.assertAuthorized(
      "POST",
      "/campaigns/7/adgroups/8/targetingkeywords/delete/bulk",
      [9, 10],
    ),
    (error: unknown) => error instanceof WriteConfirmationRequired
      && error.irreversiblePhrase === "DELETE TARGETINGKEYWORD BULK",
  );
});


test("non-delete irreversible operations also require exact phrases", () => {
  const gate = new PlatformWriteSafetyGate({
    now: () => 1_000,
    tokenFactory: () => "account-1",
  });
  assert.throws(() => gate.assertAuthorized("POST", "/ad-accounts", { name: "US account" }));
  assert.throws(() => gate.confirm("account-1"), /irreversible confirmation/i);
  gate.confirm("account-1", "CREATE AD_ACCOUNT US account");
  gate.assertAuthorized("POST", "/ad-accounts", { name: "US account" });
});


test("spend-affecting enable, budget, tCPA, and bid changes require exact phrases", () => {
  const cases = [
    ["PUT", "/campaigns/7", { campaign: { status: "ENABLED" } }, "ENABLE CAMPAIGN 7"],
    ["PUT", "/campaigns/7", { dailyBudget: { amount: "100", currency: "USD" } }, "CHANGE BUDGET CAMPAIGN 7"],
    ["PUT", "/campaigns/7", { targetCpa: { amount: "10", currency: "USD" } }, "CHANGE TARGET_CPA CAMPAIGN 7"],
    ["PUT", "/keywords/9", { bidAmount: { amount: "1", currency: "USD" } }, "CHANGE BID KEYWORD 9"],
  ] as const;

  for (const [method, path, body, phrase] of cases) {
    const gate = new PlatformWriteSafetyGate({ tokenFactory: () => phrase });
    assert.throws(
      () => gate.assertAuthorized(method, path, body),
      (error: unknown) => error instanceof WriteConfirmationRequired
        && error.irreversiblePhrase === phrase,
    );
    assert.throws(() => gate.confirm(phrase), /Irreversible confirmation required/);
    gate.confirm(phrase, phrase);
  }
});


test("query and report POSTs are read-only and never need approval", () => {
  const gate = new PlatformWriteSafetyGate();
  gate.assertAuthorized("POST", "/campaigns/query", { pagination: {} });
  gate.assertAuthorized("POST", "/reports/campaigns", { startTime: "2026-08-19" });
});


test("keyword bids require manual CPT search results campaign", () => {
  assert.doesNotThrow(() => assertKeywordBidAllowed({
    bidStrategy: { bidStrategyType: "MANUAL_CPT", bidStrategyGoal: "TAP" },
    supplyPlacement: "APPSTORE_SEARCH_RESULTS",
  }));
  assert.throws(() => assertKeywordBidAllowed({
    bidStrategy: { bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL" },
    supplyPlacement: "APPSTORE_SEARCH_RESULTS",
  }), /MAX_CONVERSIONS/);
  assert.throws(() => assertKeywordBidAllowed({
    bidStrategy: { bidStrategyType: "MANUAL_CPT", bidStrategyGoal: "TAP" },
    supplyPlacement: "APPSTORE_TODAY_TAB",
  }), /SEARCH_RESULTS/);
  assert.throws(() => assertKeywordBidAllowed({}), /missing/i);
});


test("keyword bids fail closed for mixed-placement campaigns", () => {
  assert.throws(
    () => assertKeywordBidAllowed({
      biddingStrategy: "MANUAL_CPT",
      supplySources: ["APPSTORE_SEARCH_RESULTS", "APPSTORE_SEARCH_TAB"],
    }),
    /fails closed/,
  );
});


test("MAX_CONVERSIONS permits only tCPA, budget, and emergency pause", () => {
  const campaign = {
    bidStrategy: { bidStrategyType: "MAX_CONVERSIONS", bidStrategyGoal: "INSTALL" },
    supplyPlacement: "APPSTORE_SEARCH_RESULTS",
  };
  assert.doesNotThrow(() => assertMaxConversionsMutationAllowed(campaign, { targetCpa: { amount: "6", currency: "USD" } }));
  assert.doesNotThrow(() => assertMaxConversionsMutationAllowed(campaign, { dailyBudget: { amount: "30", currency: "USD" } }));
  assert.doesNotThrow(() => assertMaxConversionsMutationAllowed(campaign, { status: "PAUSED" }));
  assert.throws(() => assertMaxConversionsMutationAllowed(campaign, { status: "ENABLED" }));
  assert.throws(() => assertMaxConversionsMutationAllowed(campaign, { campaignTargeting: {} }));
});


test("bid strategy pairs are validated instead of silently defaulted", () => {
  assert.doesNotThrow(() => validateBidStrategyPair("MAX_CONVERSIONS", "INSTALL"));
  assert.doesNotThrow(() => validateBidStrategyPair("MANUAL_CPT", "TAP"));
  assert.throws(() => validateBidStrategyPair("MAX_CONVERSIONS", "TAP"), /invalid/i);
});
