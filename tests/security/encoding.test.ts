import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function filesUnder(root: string): string[] {
  return readdirSync(root).flatMap((name) => {
    const target = path.join(root, name);
    return statSync(target).isDirectory() ? filesUnder(target) : [target];
  });
}

describe("UTF-8 UI source", () => {
  it("contains no known mojibake or replacement characters", () => {
    const files = ["app", "components", "lib"]
      .flatMap(filesUnder)
      .filter((file) => /\.(ts|tsx)$/.test(file));
    const content = files.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(content).not.toMatch(/�|Ã|Â·|Ä[\u0080-\u00bfƒ]|Æ[\u0080-\u00bf]|á[º»]|Ă[´ ¡ª¬²³º½]|â[€†€¢]|Å[\u0080-\u00bf©]/u);
  });

  it("declares UTF-8 in the root layout", () => {
    expect(readFileSync("app/layout.tsx", "utf8")).toContain('<meta charSet="utf-8" />');
  });
});
