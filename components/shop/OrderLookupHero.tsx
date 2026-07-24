import { Badge } from "@/components/ui/Badge";

export function OrderLookupHero() {
  return (
    <div className="mx-auto max-w-3xl text-center">
      <Badge className="bg-white/80 shadow-sm" tone="green">
        Tra cứu đơn hàng
      </Badge>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
        Theo dõi đơn hàng của bạn
      </h1>
      <p className="mx-auto mt-3 max-w-2xl text-base leading-7 text-slate-600">
        Nhập mã đơn để kiểm tra tiến trình xử lý và xem tài khoản khi đơn đã
        giao.
      </p>
    </div>
  );
}
