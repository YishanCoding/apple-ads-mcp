import { readFileSync } from "fs";
import { resolve } from "path";
import { loadState } from "../state.js";

export interface PlatformConfig {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
  adAccountId?: string;
}

/**
 * The experimental api.ads.apple.com/v1 contract is not present in Apple's
 * public Campaign Management documentation. Keep it off unless a private
 * contract has been independently verified with a read-only smoke test.
 */
export function platformApiExperimentalEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.PLATFORM_API_EXPERIMENTAL_ENABLED === "true";
}

export function platformCredentialReadiness(
  env: Record<string, string | undefined> = process.env,
): { ready: boolean; missing: string[] } {
  const missing = ["PLATFORM_CLIENT_ID", "PLATFORM_TEAM_ID", "PLATFORM_KEY_ID"]
    .filter((name) => !env[name]);
  if (!env.PLATFORM_PRIVATE_KEY && !env.PLATFORM_PRIVATE_KEY_PATH) {
    missing.push("PLATFORM_PRIVATE_KEY or PLATFORM_PRIVATE_KEY_PATH");
  }
  if (!env.PLATFORM_AD_ACCOUNT_ID) missing.push("PLATFORM_AD_ACCOUNT_ID");
  return { ready: missing.length === 0, missing };
}

/**
 * Load config for the Platform API v1.
 * Uses separate env vars from the v5 API — do not share credentials.
 *
 * Required:
 *   PLATFORM_CLIENT_ID         — client ID from Apple Ads Account Settings → API tab
 *   PLATFORM_TEAM_ID           — Apple developer team ID
 *   PLATFORM_KEY_ID            — key ID for the JWT signing key
 *   PLATFORM_PRIVATE_KEY       — PEM content inline (newlines as \n)
 *     OR
 *   PLATFORM_PRIVATE_KEY_PATH  — path to the .p8 key file
 *
 * Optional:
 *   PLATFORM_AD_ACCOUNT_ID     — default ad account ID (also settable via platform_set_ad_account)
 */
export function loadPlatformConfig(): PlatformConfig {
  const clientId = requireEnv("PLATFORM_CLIENT_ID");
  const teamId = requireEnv("PLATFORM_TEAM_ID");
  const keyId = requireEnv("PLATFORM_KEY_ID");
  const adAccountId =
    process.env.PLATFORM_AD_ACCOUNT_ID || loadState().adAccountId || undefined;

  const inlineKey = process.env.PLATFORM_PRIVATE_KEY;
  const keyPath = process.env.PLATFORM_PRIVATE_KEY_PATH;

  let privateKey: string;
  if (inlineKey) {
    privateKey = inlineKey.replace(/\\n/g, "\n");
  } else if (keyPath) {
    try {
      privateKey = readFileSync(resolve(keyPath), "utf-8");
    } catch (err) {
      throw new Error(
        `Failed to read Platform API private key at ${keyPath}: ${err instanceof Error ? err.message : err}`
      );
    }
  } else {
    throw new Error(
      "Set PLATFORM_PRIVATE_KEY (PEM content) or PLATFORM_PRIVATE_KEY_PATH (file path)"
    );
  }

  return { clientId, teamId, keyId, privateKey, adAccountId };
}

/** Returns null if any required env var is missing — used by index.ts to skip platform setup gracefully. */
export function tryLoadPlatformConfig(): PlatformConfig | null {
  try {
    return loadPlatformConfig();
  } catch {
    return null;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var for Platform API: ${name}`);
  }
  return value;
}
