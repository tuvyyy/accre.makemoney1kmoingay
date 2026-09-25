"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import {
  UploadCloud,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  X,
  Download,
} from "lucide-react";
import { getAdminCsrfToken } from "@/lib/client/csrf";
import { AdminOtpTabs } from "@/components/admin/AdminOtpTabs";
import type { ImportPreviewResult, ImportCommitResult } from "@/lib/otp/import-service";

export default function AdminOtpImportPage() {
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = (file: File) => {
    if (!file.name.endsWith(".csv") && file.type !== "text/csv" && file.type !== "application/vnd.ms-excel") {
      setError("Vui lòng chọn file có định dạng .csv");
      return;
    }
    setFileName(file.name);
    setError(null);
    setCommitResult(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      setCsvText(content || "");
      await triggerPreview(content || "");
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const triggerPreview = async (text: string) => {
    if (!text.trim()) {
      setError("File CSV không có nội dung");
      return;
    }

    setPreviewLoading(true);
    setError(null);
    setCommitResult(null);

    try {
      const csrf = getAdminCsrfToken();
      const res = await fetch("/api/admin/otp/import/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrf,
        },
        body: JSON.stringify({ csvText: text }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Không thể phân tích dữ liệu CSV");
        setPreview(null);
        return;
      }

      setPreview(data.preview);
    } catch {
      setError("Lỗi kết nối máy chủ");
      setPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!csvText.trim()) return;

    setCommitLoading(true);
    setError(null);

    try {
      const csrf = getAdminCsrfToken();
      const res = await fetch("/api/admin/otp/import/commit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrf,
        },
        body: JSON.stringify({
          csvText,
          overwriteDuplicates: false,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Nhập tài khoản thất bại");
        return;
      }

      setCommitResult(data.result);
      setPreview(null);
    } catch {
      setError("Lỗi kết nối máy chủ");
    } finally {
      setCommitLoading(false);
    }
  };

  const handleCancel = () => {
    setCsvText("");
    setFileName(null);
    setPreview(null);
    setCommitResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const downloadErrorReport = () => {
    const errors = preview?.errors || commitResult?.errors;
    if (!errors || errors.length === 0) return;

    let csvContent = "data:text/csv;charset=utf-8,row,email,reason\n";
    errors.forEach((e) => {
      csvContent += `${e.row},"${(e.email || "").replace(/"/g, '""')}","${(e.reason || "").replace(/"/g, '""')}"\n`;
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `import_errors_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div>
      <AdminOtpTabs />

      <div className="space-y-5 max-w-4xl">
        {/* Header */}
        <div>
          <h2 className="text-base font-bold tracking-tight text-slate-900">Import Tài Khoản Hàng Loạt</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Nhập danh sách tài khoản qua file CSV. Hệ thống tự động mã hóa bảo mật TOTP Secret AES-256-GCM.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* COMMIT SUCCESS BANNER */}
        {commitResult && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-xs text-emerald-900 space-y-3">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>Nhập kho thành công {commitResult.imported.toLocaleString()} tài khoản!</span>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-2 text-center">
              <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-500 block">Tổng dòng</span>
                <span className="font-bold text-slate-900 text-sm">{commitResult.total}</span>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-500 block">Đã nhập</span>
                <span className="font-bold text-emerald-600 text-sm">{commitResult.imported}</span>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-500 block">Bỏ qua (Trùng)</span>
                <span className="font-bold text-amber-600 text-sm">{commitResult.skipped}</span>
              </div>
              <div className="bg-white p-2.5 rounded-lg border border-emerald-100">
                <span className="text-[10px] text-slate-500 block">Lỗi định dạng</span>
                <span className="font-bold text-rose-600 text-sm">{commitResult.invalid}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <Link
                href="/admin/otp/accounts"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition"
              >
                <span>Xem danh sách Accounts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                onClick={handleCancel}
                className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-emerald-200 hover:bg-emerald-100 rounded-lg transition cursor-pointer"
              >
                Nhập thêm file khác
              </button>
            </div>
          </div>
        )}

        {/* DROPZONE / FILE INPUT */}
        {!preview && !commitResult && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-2xs space-y-4">
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-8 text-center transition cursor-pointer ${
                isDragging
                  ? "border-slate-900 bg-slate-50"
                  : "border-slate-300 hover:border-slate-400 hover:bg-slate-50/50"
              }`}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2 text-slate-500">
                <UploadCloud className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">
                Kéo thả file CSV vào đây
              </h3>
              <p className="text-xs text-slate-400 mt-1">hoặc click để chọn file từ máy tính</p>
              <button
                type="button"
                className="mt-3 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shadow-2xs pointer-events-none"
              >
                Chọn File CSV
              </button>
            </div>

            {/* CSV Format Note */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 text-[11px] text-slate-500 space-y-1">
              <div className="font-semibold text-slate-700">Định dạng CSV được hỗ trợ:</div>
              <div className="font-mono text-slate-600 bg-white p-2 rounded border border-slate-200 overflow-x-auto text-[10px]">
                email,totp_secret,[label],[external_id],[status]
              </div>
              <p className="text-[10px] text-slate-400">
                * Cột <code className="text-slate-600">email</code> và <code className="text-slate-600">totp_secret</code> (Base32 hoặc otpauth:// URI) là bắt buộc. Cột <code className="text-slate-600">status</code> mặc định là ACTIVE.
              </p>
            </div>
          </div>
        )}

        {/* LOADING STATE */}
        {previewLoading && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto text-slate-500" />
            <div className="text-xs font-semibold text-slate-700">Đang phân tích file CSV...</div>
            <div className="text-[11px] text-slate-400">Kiểm tra định dạng email và đối chiếu trùng lặp</div>
          </div>
        )}

        {/* PREVIEW SECTION */}
        {preview && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden space-y-4 p-5">
            {/* Stats Bar */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Kết quả phân tích CSV</h3>
                  {fileName && <span className="text-xs text-slate-400 font-mono">File: {fileName}</span>}
                </div>
                {preview.errors.length > 0 && (
                  <button
                    onClick={downloadErrorReport}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 px-2.5 py-1 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tải báo cáo lỗi ({preview.errors.length})</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                  <span className="text-[11px] font-medium text-slate-500 block">Total rows</span>
                  <span className="text-xl font-bold text-slate-900">{preview.total.toLocaleString()}</span>
                </div>
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/40">
                  <span className="text-[11px] font-medium text-emerald-700 block">Valid (Hợp lệ)</span>
                  <span className="text-xl font-bold text-emerald-700">{preview.valid.toLocaleString()}</span>
                </div>
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/40">
                  <span className="text-[11px] font-medium text-amber-700 block">Duplicate (Trùng)</span>
                  <span className="text-xl font-bold text-amber-700">{preview.duplicate.toLocaleString()}</span>
                </div>
                <div className="p-3 rounded-lg border border-rose-200 bg-rose-50/40">
                  <span className="text-[11px] font-medium text-rose-700 block">Invalid (Lỗi định dạng)</span>
                  <span className="text-xl font-bold text-rose-700">{preview.invalid.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* Preview Table */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-2.5 bg-slate-50 text-[11px] font-semibold text-slate-600 border-b border-slate-200">
                Xem trước các dòng dữ liệu (Tối đa 100 dòng)
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider sticky top-0">
                    <tr>
                      <th className="py-2 px-3 w-12 text-center">Dòng</th>
                      <th className="py-2 px-3">Email</th>
                      <th className="py-2 px-3">Label</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(preview.previewRows || []).map((row, idx) => {
                      const isValid = row.result === "VALID";
                      const isDup = row.result === "DUPLICATE";
                      return (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                            {row.row}
                          </td>
                          <td className="py-2 px-3 font-mono font-medium text-slate-800">
                            {row.email}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {row.label || <span className="text-slate-400">—</span>}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            {row.status}
                          </td>
                          <td className="py-2 px-3">
                            {isValid ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/50">
                                HỢP LỆ
                              </span>
                            ) : isDup ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/50" title={row.reason}>
                                TRÙNG LẶP
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/50" title={row.reason}>
                                LỖI ĐỊNH DẠNG
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={handleCancel}
                disabled={commitLoading}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer"
              >
                Hủy bỏ
              </button>

              <button
                type="button"
                onClick={handleCommit}
                disabled={commitLoading || preview.valid === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition cursor-pointer"
              >
                {commitLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang mã hóa & lưu vào hệ thống...</span>
                  </>
                ) : (
                  <>
                    <span>Tiến hành Import ({preview.valid.toLocaleString()} tài khoản)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
