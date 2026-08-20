import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformWriteSafetyGate } from "../write-safety.js";
export declare function registerPlatformCredentialStatusTool(server: McpServer): void;
export declare function registerPlatformWriteConfirmationTool(server: McpServer, gate: PlatformWriteSafetyGate): void;
