"use client";

import { shortTerm, WARRANTY_OPTIONS } from "@/lib/warranty";

const durations = WARRANTY_OPTIONS.filter(option => option !== "Bảo hành full" && option !== "Bảo hành login");

export function WarrantyEditor({ className, original, value, onChange }: {
  className: string;
  original: string;
  value: string;
  onChange: (policy: string) => void;
}) {
  // Keep an existing custom or legacy policy selectable until the edit is saved.
  const keepOriginal = !durations.some(option => option === original);
  return <label className="block min-w-0">
    <span className="mb-1.5 block text-sm font-semibold text-ink">Bảo hành bao lâu?</span>
    <select className={className} value={value} onChange={event => onChange(event.target.value)}>
      {keepOriginal && <option value={original}>{original || "Chưa đặt"}</option>}
      {durations.map(option => <option key={option} value={option}>{shortTerm(option)}</option>)}
    </select>
  </label>;
}
