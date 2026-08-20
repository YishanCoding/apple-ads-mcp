import assert from "node:assert/strict";
import test from "node:test";

import {
  platformApiExperimentalEnabled,
  platformCredentialReadiness,
} from "../src/platform/config.js";


test("credential readiness is read-only and names every missing field", () => {
  const result = platformCredentialReadiness({});
  assert.equal(result.ready, false);
  assert.deepEqual(result.missing.sort(), [
    "PLATFORM_AD_ACCOUNT_ID",
    "PLATFORM_CLIENT_ID",
    "PLATFORM_KEY_ID",
    "PLATFORM_PRIVATE_KEY or PLATFORM_PRIVATE_KEY_PATH",
    "PLATFORM_TEAM_ID",
  ].sort());
});


test("unverified Platform v1 routing is disabled unless explicitly opted in", () => {
  assert.equal(platformApiExperimentalEnabled({}), false);
  assert.equal(platformApiExperimentalEnabled({ PLATFORM_API_EXPERIMENTAL_ENABLED: "false" }), false);
  assert.equal(platformApiExperimentalEnabled({ PLATFORM_API_EXPERIMENTAL_ENABLED: "true" }), true);
});
