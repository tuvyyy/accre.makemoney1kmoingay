"use client";

import { Bold, Eye, Italic, Link, List, ListOrdered, Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { FormattedProductDescription } from "@/components/shop/FormattedProductDescription";
import { cn } from "@/lib/utils";

type Selection = { end: number; start: number };
type EditorAction = "bold" | "italic" | "link" | "ordered-list" | "unordered-list";

const TOOLS = [
  { action: "bold", icon: Bold, label: "In đậm" },
  { action: "italic", icon: Italic, label: "In nghiêng" },
  { action: "unordered-list", icon: List, label: "Danh sách" },
  { action: "ordered-list", icon: ListOrdered, label: "Danh sách đánh số" },
  { action: "link", icon: Link, label: "Liên kết" },
] satisfies Array<{ action: EditorAction; icon: typeof Bold; label: string }>;

export function ProductDescriptionEditor({ onChange, value }: { onChange: (value: string) => void; value: string }) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);

  function restoreSelection(selection: Selection) {
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(selection.start, selection.end);
    });
  }

  function wrap(before: string, after: string, placeholder: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const content = value.slice(start, end) || placeholder;
    onChange(`${value.slice(0, start)}${before}${content}${after}${value.slice(end)}`);
    restoreSelection({ start: start + before.length, end: start + before.length + content.length });
  }

  function formatList(ordered: boolean) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const lineStart = value.lastIndexOf("\n", Math.max(0, textarea.selectionStart - 1)) + 1;
    const nextBreak = value.indexOf("\n", textarea.selectionEnd);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const selected = value.slice(lineStart, lineEnd) || "Nội dung";
    const formatted = selected.split("\n").map((line, index) => `${ordered ? `${index + 1}.` : "-"} ${line.replace(/^\s*(?:[-*]|\d+\.)\s+/, "")}`).join("\n");
    onChange(`${value.slice(0, lineStart)}${formatted}${value.slice(lineEnd)}`);
    restoreSelection({ start: lineStart, end: lineStart + formatted.length });
  }

  function formatLink() {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const label = value.slice(start, end) || "văn bản liên kết";
    const url = "https://";
    onChange(`${value.slice(0, start)}[${label}](${url})${value.slice(end)}`);
    const urlStart = start + label.length + 3;
    restoreSelection({ start: urlStart, end: urlStart + url.length });
  }

  function applyAction(action: EditorAction) {
    if (action === "bold") return wrap("**", "**", "nội dung in đậm");
    if (action === "italic") return wrap("*", "*", "nội dung in nghiêng");
    if (action === "ordered-list") return formatList(true);
    if (action === "unordered-list") return formatList(false);
    return formatLink();
  }

  return <div className="overflow-hidden rounded-md border border-slate-200 bg-white focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-500/20">
    <div className="flex min-h-10 items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
      <div className="flex items-center gap-1">
        {TOOLS.map(({ action, icon: Icon, label }) => <button aria-label={label} className="grid h-8 w-8 place-items-center rounded text-slate-600 transition-colors hover:bg-white hover:text-ink disabled:opacity-40" disabled={preview} key={action} onClick={() => applyAction(action)} title={label} type="button"><Icon size={16} /></button>)}
      </div>
      <div className="flex rounded border border-slate-200 bg-white p-0.5">
        <button aria-label="Soạn thảo" className={cn("grid h-7 w-8 place-items-center rounded-sm", !preview ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100")} onClick={() => setPreview(false)} title="Soạn thảo" type="button"><Pencil size={14} /></button>
        <button aria-label="Xem trước" className={cn("grid h-7 w-8 place-items-center rounded-sm", preview ? "bg-slate-800 text-white" : "text-slate-500 hover:bg-slate-100")} onClick={() => setPreview(true)} title="Xem trước" type="button"><Eye size={14} /></button>
      </div>
    </div>
    {preview
      ? <div className="min-h-36 px-3 py-3 text-sm leading-6 text-ink"><FormattedProductDescription fallback="Chưa có mô tả." value={value} /></div>
      : <textarea className="min-h-36 w-full resize-y border-0 bg-white px-3 py-2.5 text-sm leading-6 text-ink outline-none" onChange={(event) => onChange(event.target.value)} placeholder="Thông tin khách cần biết trước khi mua…" ref={textareaRef} value={value} />}
  </div>;
}
