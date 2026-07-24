import { NextResponse } from "next/server";
import { getProductBySlug, toPublicProductResponse } from "@/lib/db";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    return NextResponse.json(
      {
        ok: false,
        message: "Product not found",
      },
      { status: 404 },
    );
  }

  return NextResponse.json({
    ok: true,
    data: toPublicProductResponse(product),
  });
}
