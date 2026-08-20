import assert from "node:assert/strict";
import test from "node:test";

import { AppleAdsClient } from "../src/client/api-client.js";
import {
  PlatformWriteSafetyGate,
  WriteConfirmationRequired,
} from "../src/platform/write-safety.js";


const config = {
  clientId: "client",
  teamId: "team",
  keyId: "key",
  privateKey: "unused",
  orgId: "org",
};


test("legacy v5 writes fail closed before auth or fetch", async () => {
  let tokenCalls = 0;
  let fetchCalls = 0;
  const client = new AppleAdsClient(config, {
    gate: new PlatformWriteSafetyGate({ tokenFactory: () => "legacy-confirm" }),
    tokenProvider: async () => { tokenCalls += 1; return "token"; },
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ data: {} }));
    },
  });

  await assert.rejects(
    client.put("/campaigns/7", { campaign: { status: "PAUSED" } }),
    WriteConfirmationRequired,
  );
  assert.equal(tokenCalls, 0);
  assert.equal(fetchCalls, 0);
});


test("one shared confirmation authorizes one exact legacy v5 retry", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "legacy-confirm" });
  let fetchCalls = 0;
  const client = new AppleAdsClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ data: { id: 7 } }), {
        headers: { "content-type": "application/json" },
      });
    },
  });

  const body = { campaign: { status: "PAUSED" } };
  await assert.rejects(client.put("/campaigns/7", body));
  gate.confirm("legacy-confirm");
  await client.put("/campaigns/7", body);
  assert.equal(fetchCalls, 1);
  await assert.rejects(client.put("/campaigns/7", body));
});


test("legacy v5 read-only POST find/report/search calls bypass confirmation", async () => {
  const paths: string[] = [];
  const client = new AppleAdsClient(config, {
    tokenProvider: async () => "token",
    fetchImpl: async (input) => {
      paths.push(String(input));
      return new Response(JSON.stringify({ data: [] }), {
        headers: { "content-type": "application/json" },
      });
    },
  });

  await client.post("/campaigns/find", {});
  await client.post("/reports/campaigns/7", {});
  await client.post("/search/geo", []);
  assert.equal(paths.length, 3);
});


test("legacy v5 bid payloads fail closed because campaign strategy is unavailable", async () => {
  let tokenCalls = 0;
  const client = new AppleAdsClient(config, {
    tokenProvider: async () => { tokenCalls += 1; return "token"; },
    fetchImpl: async () => new Response(JSON.stringify({ data: {} })),
  });

  await assert.rejects(
    client.put("/campaigns/7/adgroups/8/targetingkeywords/bulk", [
      { id: 9, bidAmount: { amount: "1.20", currency: "USD" } },
    ]),
    /Legacy v5 bid route is disabled/,
  );
  assert.equal(tokenCalls, 0);
});


test("legacy v5 controlled bid route permits only manual CPT Search Results", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "legacy-bid" });
  let fetchCalls = 0;
  const client = new AppleAdsClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async (_input, init = {}) => {
      fetchCalls += 1;
      if (init.method === "GET") {
        return new Response(JSON.stringify({ data: {
          id: 7,
          biddingStrategy: "MANUAL_CPT",
          supplySources: ["APPSTORE_SEARCH_RESULTS"],
        } }), { headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ data: [] }), {
        headers: { "content-type": "application/json" },
      });
    },
  });
  const path = "/campaigns/7/adgroups/8/targetingkeywords/bulk";
  const body = [{ id: 9, bidAmount: { amount: "1.20", currency: "USD" } }];

  await assert.rejects(client.putBid(path, 7, body), WriteConfirmationRequired);
  assert.equal(fetchCalls, 1, "policy GET occurs, but no write occurs before confirmation");
  gate.confirm("legacy-bid", "CHANGE BID TARGETINGKEYWORD bulk");
  await client.putBid(path, 7, body);
  assert.equal(fetchCalls, 3, "policy GET plus exactly one confirmed write");
});


test("legacy v5 controlled bid route rejects MAX_CONVERSIONS before write preview", async () => {
  const client = new AppleAdsClient(config, {
    tokenProvider: async () => "token",
    fetchImpl: async () => new Response(JSON.stringify({ data: {
      id: 7,
      biddingStrategy: "MAX_CONVERSIONS",
      supplySources: ["APPSTORE_SEARCH_RESULTS"],
    } }), { headers: { "content-type": "application/json" } }),
  });

  await assert.rejects(
    client.putBid(
      "/campaigns/7/adgroups/8/targetingkeywords/bulk",
      7,
      [{ id: 9, bidAmount: { amount: "1.20", currency: "USD" } }],
    ),
    /requires MANUAL_CPT/,
  );
});


test("confirmed legacy v5 writes are never automatically retried", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "legacy-once" });
  let fetchCalls = 0;
  const client = new AppleAdsClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response("server error", { status: 500 });
    },
  });
  const body = { campaign: { status: "PAUSED" } };
  await assert.rejects(client.put("/campaigns/7", body), WriteConfirmationRequired);
  gate.confirm("legacy-once");
  await assert.rejects(client.put("/campaigns/7", body), /returned 500/);
  assert.equal(fetchCalls, 1);
});
