import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformApiClient } from "../client.js";
/**
 * Platform API reports.
 * - App Store reports: /reports/apps/{...}
 * - Apple Maps reports: /reports/brands/{...}
 * Response shape mirrors v5 reports: rows with metadata + total metrics.
 * Supports groupBy and granularity (preserving the v5 features from 7baef6c).
 */
export declare function registerPlatformReportTools(server: McpServer, client: PlatformApiClient): void;
