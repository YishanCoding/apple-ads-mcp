import assert from "node:assert/strict";
import test from "node:test";

import { PlatformApiClient } from "../src/platform/client.js";
import { PlatformWriteSafetyGate, WriteConfirmationRequired } from "../src/platform/write-safety.js";


const config = {
  clientId: "client",
  teamId: "team",
  keyId: "key",
  privateKey: "unused",
  adAccountId: "account",
};


test("client blocks a mutating request before auth or fetch", async () => {
  let tokenCalls = 0;
  let fetchCalls = 0;
  const client = new PlatformApiClient(config, {
    gate: new PlatformWriteSafetyGate({ tokenFactory: () => "confirm-1" }),
    tokenProvider: async () => { tokenCalls += 1; return "token"; },
    fetchImpl: async () => { fetchCalls += 1; return new Response(JSON.stringify({ result: {} })); },
  });
  await assert.rejects(client.put("/campaigns/7", { status: "PAUSED" }), WriteConfirmationRequired);
  assert.equal(tokenCalls, 0);
  assert.equal(fetchCalls, 0);
});


test("confirmed request executes exactly once and replay fails closed", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "confirm-1" });
  let fetchCalls = 0;
  const client = new PlatformApiClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ result: { id: 7 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  await assert.rejects(client.put("/campaigns/7", { status: "PAUSED" }));
  gate.confirm("confirm-1");
  await client.put("/campaigns/7", { status: "PAUSED" });
  assert.equal(fetchCalls, 1);
  await assert.rejects(client.put("/campaigns/7", { status: "PAUSED" }));
});


test("read-only GET, query and report calls bypass approval and scope correctly", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = new PlatformApiClient(config, {
    tokenProvider: async () => "token",
    fetchImpl: async (input, init = {}) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ result: [] }), { status: 200 });
    },
  });
  assert.equal(client.getAdAccountId(), "account");
  client.setAdAccountId("account-2");
  await client.getOrg("/me");
  await client.get("/campaigns/7", { fields: "id" });
  await client.query("/campaigns", { pagination: { pageSize: 1 } });
  await client.post("/reports/daily/campaigns", { startTime: "2026-08-19" });
  assert.equal(calls.length, 4);
  assert.equal(new Headers(calls[0].init.headers).has("X-AP-Context"), false);
  assert.equal(new Headers(calls[1].init.headers).get("X-AP-Context"), "adAccountId=account-2");
  assert.match(calls[1].url, /fields=id/);
  assert.match(calls[2].url, /campaigns\/query$/);
});


test("DELETE is blocked before network and API errors retain response context", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "delete-1" });
  const client = new PlatformApiClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async () => new Response("bad request", { status: 400 }),
  });
  await assert.rejects(client.delete("/campaigns/7"), WriteConfirmationRequired);
  gate.confirm("delete-1", "DELETE CAMPAIGN 7");
  await assert.rejects(
    client.delete("/campaigns/7"),
    /DELETE \/campaigns\/7 returned 400: bad request/,
  );
});


test("confirmed Platform writes are never automatically retried", async () => {
  const gate = new PlatformWriteSafetyGate({ tokenFactory: () => "write-once" });
  let fetchCalls = 0;
  const client = new PlatformApiClient(config, {
    gate,
    tokenProvider: async () => "token",
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response("server error", { status: 500 });
    },
  });
  const body = { status: "PAUSED" };
  await assert.rejects(client.put("/campaigns/7", body), WriteConfirmationRequired);
  gate.confirm("write-once");
  await assert.rejects(client.put("/campaigns/7", body), /returned 500/);
  assert.equal(fetchCalls, 1);
});
