#!/usr/bin/env node
import { PlatformApiClient } from "../src/platform/client.js";
import {
  loadPlatformConfig,
  platformApiExperimentalEnabled,
  platformCredentialReadiness,
} from "../src/platform/config.js";


async function main(): Promise<void> {
  if (!platformApiExperimentalEnabled()) {
    console.error(JSON.stringify({
      ready: false,
      reason: "Set PLATFORM_API_EXPERIMENTAL_ENABLED=true only for an explicitly authorized read-only contract smoke test.",
    }, null, 2));
    process.exitCode = 2;
    return;
  }
  const readiness = platformCredentialReadiness();
  if (!readiness.ready) {
    console.error(JSON.stringify(readiness, null, 2));
    process.exitCode = 2;
    return;
  }
  const client = new PlatformApiClient(loadPlatformConfig());
  const me = await client.getOrg<Record<string, unknown>>("/me");
  const campaigns = await client.query<Record<string, unknown>>("/campaigns", {
    pagination: { offset: 0, pageSize: 1, fetchTotalCount: true },
  });
  console.log(JSON.stringify({
    ok: true,
    me_received: Boolean(me.result),
    campaign_rows: campaigns.result.length,
    writes_attempted: 0,
  }, null, 2));
}

main().catch((error) => {
  console.error(`READ-ONLY SMOKE FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
