import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PlatformWriteSafetyGate } from "../write-safety.js";
import { platformCredentialReadiness } from "../config.js";


export function registerPlatformCredentialStatusTool(server: McpServer): void {
  server.registerTool(
    "platform_credential_status",
    {
      title: "Platform API Credential Status",
      description: "Read-only readiness check. Reports missing variable names and never returns secret values.",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify(platformCredentialReadiness(), null, 2) }],
    }),
  );
}

export function registerPlatformWriteConfirmationTool(
  server: McpServer,
  gate: PlatformWriteSafetyGate,
): void {
  server.registerTool(
    "platform_confirm_write",
    {
      title: "Confirm One Platform API Write",
      description: "Arms exactly one payload-bound write after reviewing its preview. DELETE also requires the exact irreversible phrase.",
      inputSchema: {
        confirmationToken: z.string(),
        irreversiblePhrase: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ confirmationToken, irreversiblePhrase }) => {
      try {
        gate.confirm(confirmationToken, irreversiblePhrase);
        return { content: [{ type: "text", text: "Confirmation armed for one exact retry. No Apple API write has occurred yet." }] };
      } catch (error) {
        return {
          content: [{ type: "text", text: `Confirmation rejected: ${error instanceof Error ? error.message : String(error)}` }],
          isError: true,
        };
      }
    },
  );
}
