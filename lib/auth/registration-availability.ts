import "server-only";
import { database } from "@/lib/database";

export type RegistrationAvailability = { phone: boolean | null; email: boolean | null };

export async function registrationAvailability(phone: string | null, email: string | null): Promise<RegistrationAvailability> {
  const [row] = await database()<{ phone_exists: boolean; email_exists: boolean }[]>`
    select exists(select 1 from private.customers where phone=${phone}) as phone_exists,
      exists(select 1 from private.customers where lower(email)=${email}) as email_exists`;
  return { phone: phone ? !row.phone_exists : null, email: email ? !row.email_exists : null };
}
