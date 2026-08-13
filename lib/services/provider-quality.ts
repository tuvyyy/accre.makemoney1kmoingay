import type { ProviderQualityLabel } from "@/types";

export const MIN_PROVIDER_SAMPLE = 20;
export const WAITING_PROVIDER_ALERT_HOURS = 24;

export const PROVIDER_QUALITY_THRESHOLDS = {
  watchWarrantyRate: 0.05,
  highRiskWarrantyRate: 0.1,
  watchReplacementRate: 0.025,
  highRiskReplacementRate: 0.06,
} as const;

export type ProviderQualityInput = {
  deliveredOriginals: number;
  warrantyRate: number;
  replacementRate: number;
};

export function deriveProviderQuality(input: ProviderQualityInput): {
  label: ProviderQualityLabel;
  reasons: string[];
} {
  if (input.deliveredOriginals < MIN_PROVIDER_SAMPLE) {
    return { label: "INSUFFICIENT_DATA", reasons: [`Cần tối thiểu ${MIN_PROVIDER_SAMPLE} đơn đã giao để đánh giá.`] };
  }

  const reasons: string[] = [];
  if (input.warrantyRate >= PROVIDER_QUALITY_THRESHOLDS.highRiskWarrantyRate) {
    reasons.push("Tỷ lệ bảo hành vượt mức rủi ro cao.");
  }
  if (input.replacementRate >= PROVIDER_QUALITY_THRESHOLDS.highRiskReplacementRate) {
    reasons.push("Tỷ lệ đổi hàng vượt mức rủi ro cao.");
  }
  if (reasons.length) return { label: "HIGH_RISK", reasons };

  if (input.warrantyRate >= PROVIDER_QUALITY_THRESHOLDS.watchWarrantyRate) {
    reasons.push("Tỷ lệ bảo hành cao hơn mức cần theo dõi.");
  }
  if (input.replacementRate >= PROVIDER_QUALITY_THRESHOLDS.watchReplacementRate) {
    reasons.push("Tỷ lệ đổi hàng cao hơn mức cần theo dõi.");
  }
  return reasons.length ? { label: "WATCH", reasons } : { label: "STABLE", reasons: ["Các tỷ lệ đang dưới ngưỡng theo dõi."] };
}

export function safeRate(numerator: number, denominator: number) {
  return denominator > 0 ? numerator / denominator : 0;
}

export function nullableMoneySum(values: Array<number | null>) {
  const knownValues = values.filter((value): value is number => value !== null && Number.isFinite(value));
  return {
    amount: knownValues.reduce((sum, value) => sum + value, 0),
    missing: values.length - knownValues.length,
  };
}
