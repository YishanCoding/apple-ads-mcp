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
export declare function platformApiExperimentalEnabled(env?: Record<string, string | undefined>): boolean;
export declare function platformCredentialReadiness(env?: Record<string, string | undefined>): {
    ready: boolean;
    missing: string[];
};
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
export declare function loadPlatformConfig(): PlatformConfig;
/** Returns null if any required env var is missing — used by index.ts to skip platform setup gracefully. */
export declare function tryLoadPlatformConfig(): PlatformConfig | null;
