// ============================================================================
// Apple Ads Platform API v1 — entity types
// ============================================================================

// Money
export interface PlatformMoney {
  amount: string;
  currency: string;
}

// Campaign
export interface PlatformCampaign {
  id: number;
  name: string;
  status: "ENABLED" | "PAUSED" | "DELETED";
  systemStatus: "RUNNING" | "NOT_RUNNING";
  displayStatus:
    | "RUNNING"
    | "PAUSED"
    | "ON_HOLD"
    | "LIMITED"
    | "PROCESSING"
    | "DELETED";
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
  bidStrategyType:
    | "MANUAL_CPT"
    | "MANUAL_CPM"
    | "MAX_CONVERSIONS"
    | "MAX_ENGAGEMENTS";
  bidStrategyGoal: "TAP" | "IMPRESSION" | "INSTALL";
}

export interface PlatformCampaignTargeting {
  geoTargeting?: { included: string[] };
  placements?: string[];
}

// AdGroup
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
  geoTargeting?: { included: string[] };
}

// Keyword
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

// NegativeKeyword
export interface PlatformNegativeKeyword {
  id: number;
  adGroupId?: number;
  campaignId?: number;
  text: string;
  matchType: "EXACT" | "BROAD";
  status: "ACTIVE" | "DELETED";
  creationTime?: string;
}

// Ad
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

// Creative
export interface PlatformCreative {
  id: number;
  name: string;
  type: string;
  adamId?: number;
  productPageId?: string;
  status?: string;
  creationTime?: string;
}

// BudgetOrder
export interface PlatformBudgetOrder {
  id: number;
  name: string;
  status: string;
  budget: PlatformMoney;
  startDate?: string;
  endDate?: string;
  creationTime?: string;
}

// GeoLocation
export interface PlatformGeoLocation {
  id: string;
  displayName: string;
  type: "COUNTRY" | "STATE" | "CITY" | "METRO_AREA" | "ZIP" | "NEIGHBORHOOD";
  countryCode?: string;
}

// AdAccount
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

// OrgMe
export interface PlatformOrgMe {
  orgId: number;
  orgName: string;
  currency: string;
  timezone: string;
  paymentModel: string;
  roleNames: string[];
  parentOrgId?: number;
}

// Report types
export interface PlatformReportRow {
  metadata: Record<string, unknown>;
  total: PlatformMetrics;
  granularity?: Array<{ date: string } & PlatformMetrics>;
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
    conditions?: Array<{ field: string; operator: string; values: string[] }>;
    orderBy?: Array<{ field: string; sortOrder: "ASCENDING" | "DESCENDING" }>;
    pagination?: { offset: number; limit: number };
  };
  returnRowTotals?: boolean;
  returnGrandTotals?: boolean;
}

// Recommendation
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

// Insight
export interface PlatformInsight {
  campaignId?: number;
  adGroupId?: number;
  keywordId?: number;
  impressionShare?: number;
  rank?: number;
  searchPopularity?: number;
  category?: string;
}

// Suggestion
export interface PlatformSuggestion {
  text?: string;
  matchType?: string;
  bidAmount?: PlatformMoney;
  impressionShare?: number;
  searchPopularity?: number;
}

// ChangeHistory
export interface PlatformChangeHistoryItem {
  id: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  changeType: string;
  changedFields?: Record<string, { from: unknown; to: unknown }>;
  changedBy?: string;
  changeTime?: string;
}

// BulkResult
export interface PlatformBulkResult<T> {
  successItems?: Array<{ correlationId: number; data: T }>;
  failedItems?: Array<{
    correlationId: number;
    error: { code: string; message: string };
  }>;
}

// Brand (Apple Maps)
export interface PlatformBrand {
  id: number;
  name: string;
  status?: string;
  category?: string;
}

// LocationGroup
export interface PlatformLocationGroup {
  id: number;
  name: string;
  status?: string;
  locations?: number[];
}

// Location
export interface PlatformLocation {
  id: number;
  name: string;
  locationType?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}
