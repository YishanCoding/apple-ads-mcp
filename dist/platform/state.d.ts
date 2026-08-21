interface PlatformState {
    adAccountId?: string;
}
export declare function loadPlatformState(): PlatformState;
export declare function savePlatformState(state: PlatformState): void;
export {};
