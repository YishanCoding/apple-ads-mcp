import assert from "node:assert/strict";
import test from "node:test";

import { PlatformApiClient } from "../src/platform/client.js";
import { registerAllPlatformTools } from "../src/platform/register.js";
import { registerPlatformWriteConfirmationTool } from "../src/platform/tools/safety.js";
import { PlatformWriteSafetyGate } from "../src/platform/write-safety.js";


test("all implemented platform modules and shared write confirmation are registered", () => {
  const names: string[] = [];
  const server = {
    registerTool(name: string) { names.push(name); },
  };
  const client = new PlatformApiClient({
    clientId: "client", teamId: "team", keyId: "key",
    privateKey: "unused", adAccountId: "account",
  });
  registerPlatformWriteConfirmationTool(
    server as never,
    new PlatformWriteSafetyGate(),
  );
  registerAllPlatformTools(server as never, client);
  for (const name of [
    "platform_confirm_write",
    "platform_list_campaigns",
    "platform_create_campaign",
    "platform_create_ad_group",
    "platform_add_keywords",
    "platform_get_campaign_report",
    "platform_get_impression_share_insights",
    "platform_query_brands",
  ]) {
    assert.ok(names.includes(name), `${name} must be wired`);
  }
  assert.ok(names.length > 40, `expected full Platform API surface, got ${names.length}`);
});
