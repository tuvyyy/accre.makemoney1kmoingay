import { shortTerm } from "@/lib/warranty";
import type { Product } from "@/types/products";

type Listing = Pick<Product, "name" | "warranty_terms">;

// Legacy listings sometimes have the term embedded in the name, e.g. "[12 giờ]".
export const durationPattern = /(\d+(?:[.,]\d+)?)\s*(giờ|hours?|h|ngày|days?|d|tháng|thang|months?|năm|nam|years?)(?![\p{L}\d])/giu;

function nameWithoutWarranty(name: string) {
  return name.replace(/\b(?:bảo\s*hành|warranty|bhf|bh)(?=\b|\d).*$/iu, "");
}

export function getDurationLabel(product: Listing) {
  if (product.warranty_terms?.usage) return shortTerm(product.warranty_terms.usage);
  const [match] = nameWithoutWarranty(product.name).matchAll(durationPattern);
  if (!match) return undefined;
  const amount = match[1].replace(",", ".");
  const unit = match[2].toLocaleLowerCase("vi-VN");
  if (["giờ", "hour", "hours", "h"].includes(unit)) return `${amount} giờ`;
  if (["ngày", "day", "days", "d"].includes(unit)) return `${amount} ngày`;
  if (["tháng", "thang", "month", "months"].includes(unit)) return `${amount} tháng`;
  return `${amount} năm`;
}

export function detailTitle(product: Listing) {
  const usage = product.warranty_terms?.usage;
  if (!usage) return product.name;
  const term = shortTerm(usage);
  const [existing] = nameWithoutWarranty(product.name).matchAll(durationPattern);
  if (!existing) return `${product.name} · ${term}`;
  return product.name.slice(0, existing.index) + term + product.name.slice(existing.index + existing[0].length);
}
