import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const detail = readFileSync("components/admin/AdminOrderDetail.tsx", "utf8");

it("shows the supplier order code with a copy button on the admin order page", () => {
  expect(detail).toContain("fulfillmentJobs.find((job) => job.provider_order_id)?.provider_order_id");
  expect(detail).toContain('label="Mã đơn tại nguồn"');
  expect(detail).toContain("<CopyButton label=\"Copy\" value={providerOrderId} />");
});
