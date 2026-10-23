const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const PRODUCT_DESCRIPTION_HEADING = "THÔNG TIN SẢN PHẨM";

export function escapeTelegramHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatInline(source: string) {
  const links: string[] = [];
  let text = source.replace(/\[([^\]\n]{1,180})\]\(([^)\s]{1,1200})\)/g, (_match, label: string, href: string) => {
    const url = safeLink(href);
    if (!url) return label;
    const index = links.push(`<a href="${escapeTelegramHtml(url)}">${escapeTelegramHtml(label)}</a>`) - 1;
    return `\u0001${index}\u0002`;
  });

  text = escapeTelegramHtml(text)
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/__([^_\n]+)__/g, "<b>$1</b>")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "<i>$1</i>")
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, "<i>$1</i>")
    .replace(/[*_]{2,}/g, "")
    .replace(/\u0001(\d+)\u0002/g, (_match, index: string) => links[Number(index)] ?? "");
  return text;
}

export function truncateTelegramMultiline(value: string, maxLength: number) {
  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARACTERS, " ")
    .split("\n")
    .map((line) => line.replace(/[\t ]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(1, maxLength - 3)).trimEnd()}...`;
}

function normalizedHeading(value: string) {
  return value
    .replace(/^#{1,6}\s*/, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\s*_`~:.-]+/g, " ")
    .trim()
    .toLocaleUpperCase("vi-VN");
}

export function stripLeadingProductDescriptionHeading(source: string) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && (!lines[0]?.trim() || /^[*_`~\s-]+$/.test(lines[0] ?? ""))) {
    lines.shift();
  }
  if (lines[0] && normalizedHeading(lines[0]) === PRODUCT_DESCRIPTION_HEADING) {
    lines.shift();
  }
  while (lines.length && !lines[0]?.trim()) lines.shift();
  return lines.join("\n");
}

function formatDescriptionLine(rawLine: string) {
  const section = rawLine.match(/^\s*([✦✧✿❀◆◇])\s+(.+)$/);
  if (section) return `${section[1]} <b>${formatInline(section[2] ?? "")}</b>`;
  const heading = rawLine.match(/^#{1,6}\s+(.+)$/);
  if (heading) return `<b>${formatInline(heading[1] ?? "")}</b>`;

  const unordered = rawLine.match(/^\s*(?:[-+]|\*)\s+(.+)$/);
  if (unordered) return `&#8226; ${formatInline(unordered[1] ?? "")}`;

  const ordered = rawLine.match(/^\s*(\d{1,3})[.)]\s+(.+)$/);
  if (ordered) return `${ordered[1]}. ${formatInline(ordered[2] ?? "")}`;

  return formatInline(rawLine.replace(/^#{1,6}\s*/, ""));
}

function fitDescriptionLine(rawLine: string, maxLength: number) {
  if (maxLength < 4) return "";
  let low = 0;
  let high = rawLine.length;
  let best = "";
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = formatDescriptionLine(`${rawLine.slice(0, middle).trimEnd()}...`);
    if (candidate.length <= maxLength) {
      best = candidate;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return best;
}

export function formatTelegramDescription(source: string, maxLength = 900) {
  const clean = truncateTelegramMultiline(source, Math.max(maxLength * 2, maxLength));
  if (!clean) return "";

  const output: string[] = [];
  for (const rawLine of clean.split("\n")) {
    const formatted = formatDescriptionLine(rawLine);
    const separatorLength = output.length ? 1 : 0;
    const remaining = maxLength - output.join("\n").length - separatorLength;
    if (formatted.length <= remaining) {
      output.push(formatted);
      continue;
    }
    const fitted = fitDescriptionLine(rawLine, remaining);
    if (fitted) output.push(fitted);
    break;
  }
  return output.join("\n");
}
