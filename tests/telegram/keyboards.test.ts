import { describe, expect, it } from "vitest";
import { mainMenuKeyboard } from "@/lib/telegram/keyboards";

function websiteUrl(value?: string) {
  return mainMenuKeyboard(value).inline_keyboard
    .flat()
    .find((button) => "url" in button)?.url;
}

describe("Telegram main menu website URL", () => {
  it.each([
    undefined,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "not a url",
  ])("does not include a website button for %s", (value) => {
    expect(websiteUrl(value)).toBeUndefined();
  });

  it("includes the website button for a public HTTPS URL", () => {
    expect(websiteUrl("https://example.com/products")).toBe("https://example.com/products");
  });
});
