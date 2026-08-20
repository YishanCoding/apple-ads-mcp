#!/usr/bin/env node
import { createRequire } from "module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
import { platformApiExperimentalEnabled, tryLoadPlatformConfig, } from "./platform/config.js";
import { PlatformApiClient } from "./platform/client.js";
import { registerAllPlatformTools } from "./platform/register.js";
import { registerPlatformCredentialStatusTool, registerPlatformWriteConfirmationTool, } from "./platform/tools/safety.js";
import { PlatformWriteSafetyGate } from "./platform/write-safety.js";
const require = createRequire(import.meta.url);
const { version } = require("../package.json");
import { AppleAdsClient } from "./client/api-client.js";
import { registerCampaignTools } from "./tools/campaigns.js";
import { registerAdGroupTools } from "./tools/adgroups.js";
import { registerKeywordTools } from "./tools/keywords.js";
import { registerSearchTermTools } from "./tools/search-terms.js";
import { registerOptimizationTools } from "./tools/optimization.js";
import { registerGeoTools } from "./tools/geo.js";
import { registerAppTools } from "./tools/apps.js";
import { registerBudgetOrderTools } from "./tools/budget-orders.js";
import { registerAdTools } from "./tools/ads.js";
import { registerCreativeTools } from "./tools/creatives.js";
import { registerOrganizationTools } from "./tools/organizations.js";
import { registerImpressionShareTools } from "./tools/impression-share.js";
import { registerResources } from "./resources.js";
import { registerPrompts } from "./prompts.js";
async function main() {
    const config = loadConfig();
    const writeGate = new PlatformWriteSafetyGate();
    const client = new AppleAdsClient(config, { gate: writeGate });
    const server = new McpServer({
        name: "apple-ads",
        version,
    });
    // The experimental Platform v1 contract is not in Apple's public Campaign
    // API docs. Keep its readiness observable, but never register it implicitly.
    registerPlatformCredentialStatusTool(server);
    registerPlatformWriteConfirmationTool(server, writeGate);
    const platformConfig = tryLoadPlatformConfig();
    if (platformApiExperimentalEnabled() && platformConfig) {
        registerAllPlatformTools(server, new PlatformApiClient(platformConfig, { gate: writeGate }));
    }
    else if (!platformApiExperimentalEnabled()) {
        console.error("[apple-ads-mcp] Experimental Platform v1 disabled: set PLATFORM_API_EXPERIMENTAL_ENABLED=true only after contract verification");
    }
    else {
        console.error("[apple-ads-mcp] Experimental Platform v1 disabled: credential readiness check failed");
    }
    // Register resources (static/slow-changing data)
    registerResources(server, client);
    // Register prompts (workflow templates)
    registerPrompts(server);
    // Register all tools
    registerOrganizationTools(server, client);
    registerCampaignTools(server, client);
    registerAdGroupTools(server, client);
    registerKeywordTools(server, client);
    registerSearchTermTools(server, client);
    registerOptimizationTools(server, client, config);
    registerGeoTools(server, client);
    registerAppTools(server, client);
    registerBudgetOrderTools(server, client);
    registerAdTools(server, client);
    registerCreativeTools(server, client);
    registerImpressionShareTools(server, client);
    // Start STDIO transport
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("[apple-ads-mcp] Server started with STDIO transport");
}
main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
});
//# sourceMappingURL=index.js.map