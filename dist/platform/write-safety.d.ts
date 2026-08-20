type Clock = () => number;
type TokenFactory = () => string;
export interface WriteSafetyOptions {
    now?: Clock;
    tokenFactory?: TokenFactory;
    ttlMs?: number;
}
export declare class WriteConfirmationRequired extends Error {
    readonly token: string;
    readonly irreversiblePhrase: string | undefined;
    constructor(token: string, irreversiblePhrase: string | undefined, message: string);
}
export declare class PlatformWriteSafetyGate {
    private readonly now;
    private readonly tokenFactory;
    private readonly ttlMs;
    private readonly pending;
    constructor(options?: WriteSafetyOptions);
    assertAuthorized(method: string, path: string, body?: unknown): void;
    confirm(token: string, irreversiblePhrase?: string): void;
}
export declare function isMutatingRequest(method: string, path: string): boolean;
type CampaignLike = {
    biddingStrategy?: string | null;
    bidStrategy?: {
        bidStrategyType?: string;
        bidStrategyGoal?: string;
    };
    supplyPlacement?: string | null;
    supplySources?: string[] | null;
};
export declare function assertKeywordBidAllowed(campaign: CampaignLike): void;
export declare function assertMaxConversionsMutationAllowed(campaign: CampaignLike, body: object): void;
export declare function validateBidStrategyPair(type: string, goal: string): void;
export {};
