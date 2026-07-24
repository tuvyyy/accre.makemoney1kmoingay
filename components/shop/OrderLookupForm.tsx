"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export function OrderLookupForm({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const router = useRouter();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedCode = code.trim();

    if (normalizedCode) {
      router.push(`/order/${encodeURIComponent(normalizedCode)}`);
    }
  }

  return (
    <form className="grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={handleSubmit}>
      <Input
        onChange={(event) => setCode(event.target.value)}
        placeholder="Nhập mã đơn hàng"
        value={code}
      />
      <Button className="h-11">
        <Search size={16} />
        Tra cứu
      </Button>
    </form>
  );
}
