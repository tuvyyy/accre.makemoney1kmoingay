"use client";

import { AlertTriangle, RefreshCw, ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function AdminGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="max-w-2xl mx-auto my-12 p-8 bg-white border border-slate-200 rounded-2xl shadow-sm text-center">
      <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center mx-auto mb-4 text-amber-600">
        <AlertTriangle className="w-7 h-7" />
      </div>
      <h2 className="text-lg font-bold text-slate-900">
        Không thể tải dữ liệu trang quản trị
      </h2>
      <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto">
        Đã có sự cố kết nối hoặc gián đoạn dịch vụ tạm thời trong quá trình nạp dữ liệu. Bạn có thể nhấn thử lại bên dưới hoặc quay về tổng quan.
      </p>

      {error?.digest && (
        <div className="mt-4 px-3 py-1.5 bg-slate-50 border border-slate-100 rounded-lg inline-block text-[11px] font-mono text-slate-400">
          Mã lỗi hệ thống: {error.digest}
        </div>
      )}

      <div className="flex items-center justify-center gap-3 mt-6">
        <button
          onClick={reset}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Thử tải lại</span>
        </button>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Về trang chủ Admin</span>
        </Link>
      </div>
    </div>
  );
}
