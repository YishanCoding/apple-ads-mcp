#!/usr/bin/env node
import { createRequire } from "module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./config.js";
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
import { tryLoadPlatformConfig } from "./platform/config.js";
import { PlatformApiClient } from "./platform/client.js";
import { registerPlatformAccountTools } from "./platform/tools/accounts.js";
import { registerPlatformCampaignTools } from "./platform/tools/campaigns.js";
import { registerPlatformAdGroupTools } from "./platform/tools/adgroups.js";
import { registerPlatformKeywordTools } from "./platform/tools/keywords.js";
import { registerPlatformAdTools } from "./platform/tools/ads.js";
import { registerPlatformGeoTools } from "./platform/tools/geo.js";
import { registerPlatformCreativeTools } from "./platform/tools/creatives.js";
import { registerPlatformBudgetOrderTools } from "./platform/tools/budget-orders.js";
import { registerPlatformReportTools } from "./platform/tools/reports.js";
import { registerPlatformInsightTools } from "./platform/tools/insights.js";
import { registerPlatformRecommendationTools } from "./platform/tools/recommendations.js";
import { registerPlatformSuggestionTools } from "./platform/tools/suggestions.js";
import { registerPlatformSearchAppTools } from "./platform/tools/search-apps.js";
import { registerPlatformMapsTools } from "./platform/tools/maps.js";
import { registerPlatformBulkOperationTools } from "./platform/tools/bulk-operations.js";
import { registerPlatformChangeHistoryTools } from "./platform/tools/change-history.js";
async function main() {
    const config = loadConfig();
    const client = new AppleAdsClient(config);
    const server = new McpServer({
        name: "apple-ads",
        version,
    });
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
    // Platform API is an additive provider. Keep v5 available when Platform
    // credentials are not configured, and register all Platform tools together
    // when the dedicated Platform credentials are present.
    const platformConfig = tryLoadPlatformConfig();
    if (platformConfig) {
        const platformClient = new PlatformApiClient(platformConfig);
        registerPlatformAccountTools(server, platformClient);
        registerPlatformCampaignTools(server, platformClient);
        registerPlatformAdGroupTools(server, platformClient);
        registerPlatformKeywordTools(server, platformClient);
        registerPlatformAdTools(server, platformClient);
        registerPlatformGeoTools(server, platformClient);
        registerPlatformCreativeTools(server, platformClient);
        registerPlatformBudgetOrderTools(server, platformClient);
        registerPlatformReportTools(server, platformClient);
        registerPlatformInsightTools(server, platformClient);
        registerPlatformRecommendationTools(server, platformClient);
        registerPlatformSuggestionTools(server, platformClient);
        registerPlatformSearchAppTools(server, platformClient);
        registerPlatformMapsTools(server, platformClient);
        registerPlatformBulkOperationTools(server, platformClient);
        registerPlatformChangeHistoryTools(server, platformClient);
    }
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