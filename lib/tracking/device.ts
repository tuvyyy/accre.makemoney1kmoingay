import type { VisitorSession } from "@/types/tracking";

export type ParsedDevice = Pick<VisitorSession, "device_type" | "browser" | "os" | "is_bot">;

const BOT_PATTERN = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|headlesschrome|lighthouse/i;

export function parseUserAgent(userAgent: string | null | undefined): ParsedDevice {
  const ua = userAgent?.slice(0, 1024) ?? "";
  const isBot = BOT_PATTERN.test(ua);

  let deviceType: ParsedDevice["device_type"] = "UNKNOWN";
  if (/ipad|tablet|kindle|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) deviceType = "TABLET";
  else if (/mobile|iphone|ipod|android/i.test(ua)) deviceType = "MOBILE";
  else if (/windows|macintosh|linux|cros/i.test(ua)) deviceType = "DESKTOP";

  let browser = "Unknown";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\//i.test(ua)) browser = "Opera";
  else if (/firefox\//i.test(ua)) browser = "Firefox";
  else if (/chrome\//i.test(ua) || /crios\//i.test(ua)) browser = "Chrome";
  else if (/safari\//i.test(ua)) browser = "Safari";

  let os = "Unknown";
  if (/windows nt/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/cros/i.test(ua)) os = "ChromeOS";
  else if (/linux/i.test(ua)) os = "Linux";

  return { device_type: deviceType, browser, os, is_bot: isBot };
}
