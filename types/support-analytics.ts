export type WarrantyAnalyticsPeriod = "7d" | "30d" | "90d" | "this_month" | "last_month" | "custom";

export type ProviderQualityLabel = "STABLE" | "WATCH" | "HIGH_RISK" | "INSUFFICIENT_DATA";
export type WarrantyProviderState = "ALL" | "ACTIVE" | "ARCHIVED";

export type WarrantyAnalyticsFilters = {
  from: string;
  to: string;
  providerCode: string | null;
  providerState: WarrantyProviderState;
  shopProductId: string | null;
};

export type WarrantyAnalyticsOverview = {
  deliveredOriginals: number;
  supportAffectedOriginals: number;
  warrantyAffectedOriginals: number;
  replacementAffectedOriginals: number;
  replacementRecords: number;
  replacementCost: number;
  grossProfit: number;
  netAfterWarranty: number;
  supportRate: number;
  warrantyRate: number;
  replacementRate: number;
  averageResolutionHours: number | null;
  medianResolutionHours: number | null;
  medianProviderResponseHours: number | null;
};

export type ProviderQualityRow = {
  providerId: string | null;
  providerCode: string;
  providerName: string;
  archived: boolean;
  deliveredOriginals: number;
  supportAffectedOriginals: number;
  warrantyAffectedOriginals: number;
  replacementAffectedOriginals: number;
  replacementRecords: number;
  supportRate: number;
  warrantyRate: number;
  replacementRate: number;
  originalCost: number;
  grossProfit: number;
  replacementCost: number;
  netAfterWarranty: number;
  effectiveCostPerSale: number | null;
  averageResolutionHours: number | null;
  medianResolutionHours: number | null;
  medianProviderResponseHours: number | null;
  failedSafeJobs: number;
  unknownJobs: number;
  qualityLabel: ProviderQualityLabel;
  qualityReasons: string[];
  partialRecords: number;
};

export type WarrantyTrendPoint = {
  periodStart: string;
  deliveredOriginals: number;
  warrantyCases: number;
};

export type WaitingProviderCase = {
  caseCode: string;
  providerCode: string;
  providerName: string;
  issueType: string;
  waitingSince: string;
  waitingHours: number;
};

export type WarrantyDataQuality = {
  fulfillmentRecords: number;
  completeRecords: number;
  partialLegacyRecords: number;
  replacementRecordsMissingCost: number;
};

export type WarrantyResolutionBreakdown = {
  resolutionType: string;
  count: number;
};

export type WarrantyIssueBreakdown = {
  issueType: string;
  count: number;
};

export type ProviderProductQualityRow = {
  shopProductId: string | null;
  shopProductName: string;
  externalProductId: string | null;
  providerProductName: string;
  deliveredOriginals: number;
  warrantyAffectedOriginals: number;
  replacementAffectedOriginals: number;
  warrantyRate: number;
  replacementRate: number;
  replacementCost: number;
  originalCost: number;
  effectiveCostPerSale: number | null;
  partialRecords: number;
};

export type ShopProductQualityRow = {
  shopProductId: string | null;
  shopProductName: string;
  deliveredOriginals: number;
  warrantyAffectedOriginals: number;
  replacementAffectedOriginals: number;
  warrantyRate: number;
  replacementRate: number;
  replacementCost: number;
  highestIssueProviderCode: string | null;
  highestIssueProviderName: string | null;
};

export type ShopProductSourceComparison = ProviderQualityRow & {
  currentProvider: boolean;
};

export type WarrantyAnalyticsFilterOption = {
  value: string;
  label: string;
};
