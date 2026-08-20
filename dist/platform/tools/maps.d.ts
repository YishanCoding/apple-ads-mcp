import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
/**
 * Ads on Apple Maps: Brands, Location Groups, Locations.
 * Net-new in the Platform API — no v5 equivalent. These resources only
 * matter for Apple Maps (BUSINESS_BRAND) campaigns.
 */
export declare function registerPlatformMapsTools(server: McpServer, client: PlatformApiClient): void;
