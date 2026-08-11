import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type DescriptionBlock =
  | { kind: "paragraph"; lines: string[] }
  | { kind: "ordered-list" | "unordered-list"; items: string[] };

const INLINE_PATTERN = /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|\[[^\]\n]+\]\([^\s)]+\))/g;

function safeLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function inlineContent(value: string, keyPrefix: string): ReactNode[] {
  return value.split(INLINE_PATTERN).filter(Boolean).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong className="font-bold" key={key}>{part.slice(2, -2)}</strong>;
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em className="italic" key={key}>{part.slice(1, -1)}</em>;
    }
    const link = part.match(/^\[([^\]]+)\]\(([^\s)]+)\)$/);
    if (link) {
      const href = safeLink(link[2]);
      if (href) {
        return <a className="font-semibold underline underline-offset-2" href={href} key={key} rel="noreferrer noopener" target="_blank">{link[1]}</a>;
      }
    }
    return part;
  });
}

function blocks(value: string): DescriptionBlock[] {
  const result: DescriptionBlock[] = [];
  const paragraph: string[] = [];
  let list: DescriptionBlock | null = null;

  const flushParagraph = () => {
    if (paragraph.length) result.push({ kind: "paragraph", lines: paragraph.splice(0) });
  };
  const flushList = () => {
    if (list) result.push(list);
    list = null;
  };

  for (const rawLine of value.replace(/\r/g, "").split("\n")) {
    const line = rawLine.trimEnd();
    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const kind = ordered ? "ordered-list" : "unordered-list";
      if (!list || list.kind !== kind) flushList();
      if (!list) list = { kind, items: [] };
      list.items.push((ordered ?? unordered)![1]);
      continue;
    }
    flushList();
    if (!line.trim()) {
      flushParagraph();
      continue;
    }
    paragraph.push(line);
  }
  flushList();
  flushParagraph();
  return result;
}

export function FormattedProductDescription({ className, fallback, value }: { className?: string; fallback?: string; value?: string | null }) {
  const source = value?.trim() || fallback?.trim() || "";
  if (!source) return null;

  return <div className={cn("space-y-3", className)}>
    {blocks(source).map((block, blockIndex) => {
      if (block.kind === "paragraph") {
        return <p className="whitespace-pre-wrap" key={`paragraph-${blockIndex}`}>
          {block.lines.map((line, lineIndex) => <span key={`line-${lineIndex}`}>{lineIndex > 0 ? <br /> : null}{inlineContent(line, `p-${blockIndex}-${lineIndex}`)}</span>)}
        </p>;
      }
      const ListTag = block.kind === "ordered-list" ? "ol" : "ul";
      return <ListTag className={cn("space-y-1 pl-5", block.kind === "ordered-list" ? "list-decimal" : "list-disc")} key={`list-${blockIndex}`}>
        {block.items.map((item, itemIndex) => <li key={`item-${itemIndex}`}>{inlineContent(item, `li-${blockIndex}-${itemIndex}`)}</li>)}
      </ListTag>;
    })}
  </div>;
}
