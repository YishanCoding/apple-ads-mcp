import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "./client.js";
import { registerPlatformAccountTools } from "./tools/accounts.js";
import { registerPlatformAdGroupTools } from "./tools/adgroups.js";
import { registerPlatformAdTools } from "./tools/ads.js";
import { registerPlatformBudgetOrderTools } from "./tools/budget-orders.js";
import { registerPlatformCampaignTools } from "./tools/campaigns.js";
import { registerPlatformCreativeTools } from "./tools/creatives.js";
import { registerPlatformGeoTools } from "./tools/geo.js";
import { registerPlatformInsightTools } from "./tools/insights.js";
import { registerPlatformKeywordTools } from "./tools/keywords.js";
import { registerPlatformMapsTools } from "./tools/maps.js";
import { registerPlatformRecommendationTools } from "./tools/recommendations.js";
import { registerPlatformReportTools } from "./tools/reports.js";
import { registerPlatformSearchAppTools } from "./tools/search-apps.js";
import { registerPlatformSuggestionTools } from "./tools/suggestions.js";


export function registerAllPlatformTools(
  server: McpServer,
  client: PlatformApiClient,
): void {
  registerPlatformAccountTools(server, client);
  registerPlatformCampaignTools(server, client);
  registerPlatformAdGroupTools(server, client);
  registerPlatformKeywordTools(server, client);
  registerPlatformAdTools(server, client);
  registerPlatformGeoTools(server, client);
  registerPlatformCreativeTools(server, client);
  registerPlatformBudgetOrderTools(server, client);
  registerPlatformReportTools(server, client);
  registerPlatformInsightTools(server, client);
  registerPlatformRecommendationTools(server, client);
  registerPlatformSuggestionTools(server, client);
  registerPlatformSearchAppTools(server, client);
  registerPlatformMapsTools(server, client);
}
