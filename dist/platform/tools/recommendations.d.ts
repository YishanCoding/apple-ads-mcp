import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
/**
 * Recommendations — first-class resource in the Platform API.
 * Replaces the v5 optimization.ts ad-hoc recommendation endpoints.
 */
export declare function registerPlatformRecommendationTools(server: McpServer, client: PlatformApiClient): void;
