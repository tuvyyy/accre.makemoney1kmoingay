import "server-only";
import { database } from "@/lib/database";

export type RegistrationAvailability = { phone: boolean | null; email: boolean | null };

export async function registrationAvailability(phone: string | null, email: string | null): Promise<RegistrationAvailability> {
  const sql = database();
  let row: { phone_exists: boolean; email_exists: boolean } | undefined;
  try {
    [row] = await sql<{ phone_exists: boolean; email_exists: boolean }[]>`
      select exists(select 1 from private.customers where phone=${phone} or contact=${phone}) as phone_exists,
        exists(select 1 from private.customers where lower(email)=${email}) as email_exists`;
  } catch (error) {
    if ((error as { code?: string })?.code !== "42703") throw error;
    [row] = await sql<{ phone_exists: boolean; email_exists: boolean }[]>`
      select exists(select 1 from private.customers where contact=${phone}) as phone_exists,
        exists(select 1 from private.customers where lower(email)=${email}) as email_exists`;
  }
  return { phone: phone ? !row?.phone_exists : null, email: email ? !row?.email_exists : null };
}
