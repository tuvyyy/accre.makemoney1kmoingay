import "server-only";
import { database } from "@/lib/database";
import { processFulfillmentJob } from "@/lib/services/fulfillment-job-service";

export type FulfillmentServiceResult = {
  success: boolean;
  status: string;
  orderCode: string;
  message: string;
};

export async function fulfillPaidOrder(orderCode: string, actor = "SYSTEM"): Promise<FulfillmentServiceResult> {
  const [job] = await database()<{ id: string }[]>`
    select j.id from private.fulfillment_jobs j
    join private.orders o on o.id = j.order_id
    where o.order_code = ${orderCode} and j.status = 'PENDING'
    order by j.created_at limit 1
  `;
  if (!job) return { success: false, status: "NO_JOB", orderCode, message: "No pending outbox job" };
  const result = await processFulfillmentJob(job.id, actor);
  const status = "status" in result ? result.status : "code" in result ? result.code : "UNKNOWN";
  return { success: result.ok === true, status: String(status), orderCode, message: result.message };
}
