import { NextResponse } from "next/server";
import { getActiveProducts, toPublicProductResponse } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const products = await getActiveProducts();

  return NextResponse.json(
    {
      ok: true,
      data: products.map(toPublicProductResponse),
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}
