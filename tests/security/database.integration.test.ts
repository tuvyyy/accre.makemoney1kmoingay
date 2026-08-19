import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.SECURITY_TEST_DATABASE_URL;
const sql = databaseUrl ? postgres(databaseUrl, { max: 1, prepare: false }) : null;

describe.skipIf(!databaseUrl)("deployed database isolation", () => {
  afterAll(async () => { await sql?.end(); });

  it("keeps sensitive tables in private only", async () => {
    const rows = await sql!<{ table_schema: string; table_name: string }[]>`
      select table_schema, table_name from information_schema.tables
      where table_name in ('orders','customers','customer_sessions','admin_users','admin_sessions','payment_events','order_events','api_logs','audit_logs','fulfillment_jobs','providers','provider_products','settings','visitors','visitor_sessions','activity_events','product_inventory_items')
    `;
    expect(rows.every((row) => row.table_schema === "private")).toBe(true);
  });

  it("gives anon and authenticated no private privileges", async () => {
    const [row] = await sql!<{ leaked: boolean }[]>`
      select exists (
        select 1 from information_schema.role_table_grants
        where table_schema = 'private' and grantee in ('anon', 'authenticated')
      ) as leaked
    `;
    expect(row.leaked).toBe(false);
  });

  it("has no plaintext delivery column", async () => {
    const [row] = await sql!<{ plaintext_column: boolean }[]>`
      select exists (
        select 1 from information_schema.columns
        where table_schema = 'private' and table_name = 'orders' and column_name = 'delivery_data'
      ) as plaintext_column
    `;
    expect(row.plaintext_column).toBe(false);
  });

  it("keeps local inventory encrypted and private", async () => {
    const columns = await sql!<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'private' and table_name = 'product_inventory_items'
    `;
    const names = columns.map((column) => column.column_name);
    expect(names).toContain("delivery_ciphertext");
    expect(names).toContain("delivery_iv");
    expect(names).toContain("delivery_auth_tag");
    expect(names).not.toContain("password");
    expect(names).not.toContain("two_factor");
    expect(names).not.toContain("delivery_data");
  });

  it("uses UTF8 and has no mojibake in public catalog text", async () => {
    const mojibakePattern = [
      "\u00c2[\u0080-\u00bf]", "\u00c3[\u0080-\u00bf]",
      "\u00c4[\u0080-\u00bf\u2018\u2019\u201a\u201e]", "\u00c5[\u0080-\u00bf]",
      "\u00c6[\u0080-\u00bf]", "\u00e1[\u00ba\u00bb]",
      "\u00e2[\u20ac\u2020\u2022\u2122\u0153\u017e\u2013\u2014\u2018\u2019\u201c\u201d]",
      "\u0102[\u00a0\u00a1\u00aa\u00ac\u00b2\u00b3\u00b4\u00ba\u00bd]",
    ].join("|");
    const [row] = await sql!<{ encoding: string; mojibake_rows: number }[]>`
      select current_setting('server_encoding') as encoding,
        (select count(*)::int from public.shop_products
          where coalesce(name, '') ~ ${mojibakePattern}
             or coalesce(description, '') ~ ${mojibakePattern}) as mojibake_rows
    `;
    expect(row.encoding).toBe("UTF8");
    expect(row.mojibake_rows).toBe(0);
  });
});
