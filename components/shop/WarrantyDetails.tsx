import { shortTerm, type WarrantyTerms } from "@/lib/warranty";

export function WarrantyDetails({ terms, policy }: { terms?: WarrantyTerms | null; policy?: string | null }) {
  if (!terms) return null;
  const covered = policy && policy !== "Không bảo hành";
  if (!terms.usage && !(covered && (terms.conditions || terms.remedies.length))) return null;
  return <div className="my-2 space-y-1 break-words text-left text-sm leading-6">
    {terms.usage && <p><strong>Thời hạn sử dụng</strong> · {shortTerm(terms.usage)}</p>}
    {covered && terms.remedies.length > 0 && <p><strong>Phương án xử lý</strong> · {terms.remedies.join(" · ")}</p>}
    {covered && terms.conditions && <p className="whitespace-pre-wrap"><strong>Điều kiện bảo hành</strong> · {terms.conditions}</p>}
  </div>;
}
