"use client";

import { useEffect, useState } from "react";
import {
  EnvelopeProductCard,
  type EnvelopeProduct,
} from "@/components/products/EnvelopeProductCard";

const products: EnvelopeProduct[] = [
  {
    id: "admin-google-18-months",
    name: "Admin Google 18 tháng",
    category: "DIGITAL ACCESS",
    duration: "18 tháng",
    price: 17760,
    image: "/catalog/google-cloud.svg",
    status: "available",
    warranty: "Bảo hành 12h",
    delivery: "Thời hạn 18 tháng",
  },
  {
    id: "capcut-pro-one-month",
    name: "Capcut Pro 1 Tháng",
    category: "DESIGN TOOL",
    duration: "1 tháng",
    price: 80000,
    image: "/catalog/capcut.svg",
    status: "available",
    warranty: "Bảo hành full",
    delivery: "Cloud chính hãng",
  },
  {
    id: "chatgpt-plus-one-month",
    name: "ChatGPT Plus",
    category: "AI SERVICE",
    duration: "1 tháng",
    price: 86000,
    image: "/catalog/openai.svg",
    status: "available",
    warranty: "Nâng cấp riêng",
    delivery: "GPT-4o",
  },
  {
    id: "gpt-plus-hotmail",
    name: "GPT PLUS HÀNG MAIL HOTMAIL",
    category: "DIGITAL MAIL",
    price: 31111,
    image: "/catalog/outlook.svg",
    status: "contact",
    warranty: "Bảo hành 12h",
    delivery: "Mail riêng",
  },
];

export default function EnvelopeCardTestPage() {
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <main className="min-h-screen overflow-x-clip bg-[#17130f] px-5 py-10 sm:px-7 lg:px-8">
      <section
        aria-label="Bốn mẫu card phong bì"
        className="mx-auto grid w-full max-w-[1480px] grid-cols-1 justify-center gap-5 min-[600px]:grid-cols-2 min-[1180px]:grid-cols-4"
      >
        {products.map((product) => (
          <EnvelopeProductCard
            key={product.id}
            onOpen={() =>
              setNotice("Giai đoạn mở thư sẽ được triển khai sau.")
            }
            product={product}
          />
        ))}
      </section>

      <div
        aria-live="polite"
        className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border border-[#b8955b]/60 bg-[#211a14] px-4 py-3 text-center text-sm text-[#ead9ba] shadow-2xl transition-opacity ${
          notice ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        role="status"
      >
        {notice}
      </div>
    </main>
  );
}
