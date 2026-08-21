export interface PlatformMoney {
    amount: string;
    currency: string;
}
export interface PlatformCampaign {
    id: number;
    name: string;
    status: "ENABLED" | "PAUSED" | "DELETED";
    systemStatus: "RUNNING" | "NOT_RUNNING";
    displayStatus: "RUNNING" | "PAUSED" | "ON_HOLD" | "LIMITED" | "PROCESSING" | "DELETED";
    promotedObjectType: "APPSTORE_APP" | "BUSINESS_BRAND";
    promotedObjectId: number;
    supplySource: "APPSTORE" | "MAPS";
    supplyPlacement: string;
    bidStrategy: PlatformBidStrategy;
    campaignTargeting: PlatformCampaignTargeting;
    dailyBudget?: PlatformMoney;
    sharedBudgets?: number[];
    creationTime?: string;
    modificationTime?: string;
}
export interface PlatformBidStrategy {
    bidStrategyType: "MANUAL_CPT" | "MANUAL_CPM" | "MAX_CONVERSIONS" | "MAX_ENGAGEMENTS";
    bidStrategyGoal: "TAP" | "IMPRESSION" | "INSTALL";
}
export interface PlatformCampaignTargeting {
    geoTargeting?: {
        included: string[];
    };
    placements?: string[];
}
export interface PlatformAdGroup {
    id: number;
    campaignId: number;
    name: string;
    status: "ENABLED" | "PAUSED" | "DELETED";
    displayStatus: string;
    defaultBidAmount?: PlatformMoney;
    cpaGoal?: PlatformMoney;
    startTime?: string;
    endTime?: string;
    targeting?: PlatformAdGroupTargeting;
    creationTime?: string;
    modificationTime?: string;
}
export interface PlatformAdGroupTargeting {
    deviceClasses?: string[];
    ageRanges?: string[];
    genders?: string[];
    appCategories?: string[];
    geoTargeting?: {
        included: string[];
    };
}
export interface PlatformKeyword {
    id: number;
    adGroupId: number;
    campaignId: number;
    text: string;
    matchType: "EXACT" | "BROAD";
    status: "ACTIVE" | "PAUSED" | "DELETED";
    bidAmount?: PlatformMoney;
    creationTime?: string;
    modificationTime?: string;
}
export interface PlatformNegativeKeyword {
    id: number;
    adGroupId?: number;
    campaignId?: number;
    text: string;
    matchType: "EXACT" | "BROAD";
    status: "ACTIVE" | "DELETED";
    creationTime?: string;
}
export interface PlatformAd {
    id: number;
    adGroupId: number;
    campaignId: number;
    name: string;
    status: "ENABLED" | "PAUSED" | "DELETED";
    displayStatus: string;
    creativeId?: number;
    creationTime?: string;
    modificationTime?: string;
}
export interface PlatformCreative {
    id: number;
    name: string;
    type: string;
    adamId?: number;
    productPageId?: string;
    status?: string;
    creationTime?: string;
}
export interface PlatformBudgetOrder {
    id: number;
    name: string;
    status: string;
    budget: PlatformMoney;
    startDate?: string;
    endDate?: string;
    creationTime?: string;
}
export interface PlatformGeoLocation {
    id: string;
    displayName: string;
    type: "COUNTRY" | "STATE" | "CITY" | "METRO_AREA" | "ZIP" | "NEIGHBORHOOD";
    countryCode?: string;
}
export interface PlatformAdAccount {
    id: number | string;
    name: string;
    orgId?: number | string;
    currency?: string;
    timezone?: string;
    paymentModel?: string;
    status?: string;
    systemStatus?: string;
    systemStatusReasons?: string[];
    productFeatures?: string[];
}
export interface PlatformMe {
    userId: number | string;
    orgId: number | string;
}
export interface PlatformAcl {
    adAccount: PlatformAdAccount;
    roles: string[];
}
export interface PlatformAcls {
    acls: PlatformAcl[];
}
export interface PlatformOrgMe {
    orgId: number;
    orgName: string;
    currency: string;
    timezone: string;
    paymentModel: string;
    roleNames: string[];
    parentOrgId?: number;
}
export interface PlatformReportRow {
    metadata: Record<string, unknown>;
    total: PlatformMetrics;
    granularity?: Array<{
        date: string;
    } & PlatformMetrics>;
    groupedBy?: Record<string, unknown>;
}
export interface PlatformMetrics {
    impressions?: number;
    taps?: number;
    installs?: number;
    newDownloads?: number;
    redownloads?: number;
    latOnInstalls?: number;
    latOffInstalls?: number;
    ttr?: number;
    avgCPA?: PlatformMoney;
    avgCPT?: PlatformMoney;
    localSpend?: PlatformMoney;
    conversionRate?: number;
}
export interface PlatformReportRequest {
    startTime: string;
    endTime: string;
    granularity?: "HOURLY" | "DAILY" | "WEEKLY" | "MONTHLY";
    groupBy?: string[];
    selector?: {
        conditions?: Array<{
            field: string;
            operator: string;
            values: string[];
        }>;
        orderBy?: Array<{
            field: string;
            sortOrder: "ASCENDING" | "DESCENDING";
        }>;
        pagination?: {
            offset: number;
            limit: number;
        };
    };
    returnRowTotals?: boolean;
    returnGrandTotals?: boolean;
}
export interface PlatformRecommendation {
    id: string;
    type: string;
    campaignId?: number;
    adGroupId?: number;
    currentValue?: unknown;
    recommendedValue?: unknown;
    expectedImpact?: string;
    creationTime?: string;
}
export interface PlatformInsight {
    campaignId?: number;
    adGroupId?: number;
    keywordId?: number;
    impressionShare?: number;
    rank?: number;
    searchPopularity?: number;
    category?: string;
}
export interface PlatformSuggestion {
    text?: string;
    matchType?: string;
    bidAmount?: PlatformMoney;
    impressionShare?: number;
    searchPopularity?: number;
}
export interface PlatformChangeHistoryItem {
    id: string;
    entityType: string;
    entityId: string;
    entityName?: string;
    changeType: string;
    changedFields?: Record<string, {
        from: unknown;
        to: unknown;
    }>;
    changedBy?: string;
    changeTime?: string;
}
export interface PlatformBulkResult<T> {
    successItems?: Array<{
        correlationId: number;
        data: T;
    }>;
    failedItems?: Array<{
        correlationId: number;
        error: {
            code: string;
            message: string;
        };
    }>;
}
export interface PlatformBrand {
    id: number;
    name: string;
    status?: string;
    category?: string;
}
export interface PlatformLocationGroup {
    id: number;
    name: string;
    status?: string;
    locations?: number[];
}
export interface PlatformLocation {
    id: number;
    name: string;
    locationType?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
}
