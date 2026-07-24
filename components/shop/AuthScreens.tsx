"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Gift,
  MessageCircle,
  Phone,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import {
  FigmaBrand,
  FigmaChrome,
  GRAIN,
  MONO,
  SANS,
  SERIF,
  SIG,
} from "@/components/shop/FigmaChrome";
import { preauthCsrfHeader } from "@/lib/client/csrf";
import { cn } from "@/lib/utils";
import type { PaymentSettings } from "@/types";

type Errors = Record<string, string>;

const PANEL_BG = "#0d1424";
const VINTAGE_SERIF = 'Georgia, "Times New Roman", serif';

// Login palette: warm beige, taupe, brown ink, and deep navy only.
const V_PAPER = "#CAAA98";

const registerPerks = [
  { n: "Thanh toán", u: "chuyển khoản nhanh chóng" },
  { n: "Đơn hàng", u: "cập nhật trạng thái trực tiếp" },
  { n: "Bảo hành", u: "thông tin rõ ràng theo sản phẩm" },
  { n: "Hỗ trợ", u: "liên hệ khi cần trợ giúp" },
];

function FieldError({ message, vintage = false }: { message?: string; vintage?: boolean }) {
  if (!message) {
    return null;
  }

  return (
    <div className={cn("mt-1.5 flex items-center gap-1.5 text-[11px]", vintage ? "text-[#CAAA98]" : "text-[#ff5c39]")} style={{ fontFamily: SANS }}>
      <AlertCircle size={11} />
      {message}
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  error,
  placeholder,
  type = "text",
  autoComplete,
  vintage = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder: string;
  type?: string;
  autoComplete?: string;
  vintage?: boolean;
}) {
  return (
    <div>
      {label ? <label className={cn("mb-2 block text-sm font-medium tracking-wide", vintage ? "text-[#CAAA98]" : "text-[#f4ecdc]/75")} style={{ fontFamily: SANS }}>{label}</label> : null}
      <input
        autoComplete={autoComplete}
        className={cn(
          "h-12 w-full rounded-md border px-4 text-[15px] outline-none transition",
          vintage
            ? "rounded-lg border-[#9A8678] bg-[#CAAA98] text-[#202940] shadow-[inset_0_1px_2px_rgba(75,64,56,0.18)] placeholder:text-[#4B4038]/65 focus:border-[#4B4038] focus:ring-2 focus:ring-[#9A8678]/35"
            : "bg-[#f4ecdc]/[0.07] text-[#f4ecdc] focus:border-[#ff5c39] focus:bg-[#f4ecdc]/[0.1] focus:ring-2 focus:ring-[#ff5c39]/15",
          error ? (vintage ? "border-[#CAAA98]" : "border-[#ff5c39]") : vintage ? "border-[#9A8678]" : "border-[#f4ecdc]/15",
        )}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        style={{ caretColor: SIG, fontFamily: SANS }}
        type={type}
        value={value}
      />
      <FieldError message={error} vintage={vintage} />
    </div>
  );
}

function PasswordInput({
  label,
  value,
  onChange,
  error,
  placeholder = "••••••••",
  confirm,
  vintage = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  confirm?: boolean;
  vintage?: boolean;
}) {
  const [show, setShow] = useState(false);

  return (
    <div>
      {label ? <label className={cn("mb-2 block text-sm font-medium tracking-wide", vintage ? "text-[#CAAA98]" : "text-[#f4ecdc]/75")} style={{ fontFamily: SANS }}>{label}</label> : null}
      <div className="relative">
        <input
          autoComplete={confirm ? "new-password" : "current-password"}
          className={cn(
            "h-12 w-full rounded-md border px-4 pr-12 text-[15px] outline-none transition",
            vintage
              ? "rounded-lg border-[#9A8678] bg-[#CAAA98] text-[#202940] shadow-[inset_0_1px_2px_rgba(75,64,56,0.18)] placeholder:text-[#4B4038]/65 focus:border-[#4B4038] focus:ring-2 focus:ring-[#9A8678]/35"
              : "bg-[#f4ecdc]/[0.07] text-[#f4ecdc] focus:border-[#ff5c39] focus:bg-[#f4ecdc]/[0.1] focus:ring-2 focus:ring-[#ff5c39]/15",
            error ? (vintage ? "border-[#CAAA98]" : "border-[#ff5c39]") : vintage ? "border-[#9A8678]" : "border-[#f4ecdc]/15",
          )}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          style={{ caretColor: SIG, fontFamily: SANS }}
          type={show ? "text" : "password"}
          value={value}
        />
        <button
          className={cn("absolute right-3 top-1/2 -translate-y-1/2 transition", vintage ? "text-[#4B4038]/65 hover:text-[#202940]" : "text-[#f4ecdc]/35 hover:text-[#f4ecdc]/80")}
          onClick={() => setShow((current) => !current)}
          type="button"
        >
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
      <FieldError message={error} vintage={vintage} />
    </div>
  );
}

function SubmitButton({
  label,
  loadingLabel,
  successLabel,
  loading,
  success,
  vintage = false,
}: {
  label: string;
  loadingLabel: string;
  successLabel: string;
  loading: boolean;
  success: boolean;
  vintage?: boolean;
}) {
  return (
    <button
      className={cn(
        "mt-2 flex h-12 w-full items-center justify-between rounded-md px-5 text-[15px] font-bold transition hover:brightness-[1.04] active:brightness-95 disabled:cursor-not-allowed disabled:opacity-70",
        success
          ? vintage
            ? "rounded-lg border border-[#4B4038] bg-[#9A8678] text-[#202940]"
            : "rounded-[14px] bg-[#3f6b45] text-[#f0e6d6]"
          : vintage
            ? "rounded-lg border border-[#9A8678] bg-[#CAAA98] text-[#202940] shadow-[0_10px_24px_rgba(75,64,56,0.24)]"
            : "bg-[#ff5c39] text-white",
      )}
      disabled={loading || success}
      style={{ fontFamily: SANS }}
      type="submit"
    >
      <span className="inline-flex items-center gap-2">
        {success ? <Check size={18} /> : null}
        {success ? successLabel : loading ? loadingLabel : label}
      </span>
      {loading ? (
        <span className={cn("h-5 w-5 animate-spin rounded-full border-2", vintage ? "border-[#202940]/30 border-t-[#202940]" : "border-white/30 border-t-white")} />
      ) : success ? null : (
        <ArrowRight size={18} />
      )}
    </button>
  );
}

function AuthGrid({
  left,
  right,
  leftCols = "lg:col-span-6",
  rightCols = "lg:col-span-6",
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  leftCols?: string;
  rightCols?: string;
}) {
  return (
    <FigmaChrome>
      <main className="grid min-h-[calc(100vh-30px)] grid-cols-1 lg:grid-cols-12">
        <section
          className={cn(
            "relative hidden flex-col justify-between overflow-hidden border-r border-[#f4ecdc]/10 px-12 py-16 lg:flex",
            leftCols,
          )}
        >
          <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: GRAIN }} />
          {left}
        </section>
        <section className={cn("flex items-center justify-center px-6 py-24 lg:px-14 lg:py-12", rightCols)} style={{ background: PANEL_BG }}>
          {right}
        </section>
      </main>
    </FigmaChrome>
  );
}

function OrnamentalCorner({ position }: { position: "tl" | "tr" | "br" | "bl" }) {
  const placement = {
    tl: "left-0 top-0",
    tr: "right-0 top-0 rotate-90",
    br: "bottom-0 right-0 rotate-180",
    bl: "bottom-0 left-0 -rotate-90",
  }[position];

  return (
    <div className={cn("absolute h-16 w-16 origin-center", placement)}>
      <span className="absolute left-0 top-0 h-16 w-16 rounded-tl-[34px] border-l border-t border-current" />
      <span className="absolute left-2 top-2 h-11 w-11 rounded-tl-[25px] border-l border-t border-current opacity-70" />
      <span className="absolute left-[11px] top-[11px] h-5 w-5 rounded-tl-full border-l border-t border-current" />
      <span className="absolute left-[30px] top-[5px] h-px w-7 bg-current" />
      <span className="absolute left-[5px] top-[30px] h-7 w-px bg-current" />
      <span className="absolute left-[22px] top-[22px] h-2 w-2 rotate-45 border border-current bg-current" />
    </div>
  );
}

function OrnamentalFrame() {
  return (
    <div className="pointer-events-none absolute inset-4 z-30 text-[#9A8678] sm:inset-6" aria-hidden="true">
      <div className="absolute inset-0 rounded-[30px] border border-current" />
      <div className="absolute inset-2 rounded-[24px] border border-current opacity-60" />
      <span className="absolute left-20 right-20 top-2 h-px bg-current opacity-75" />
      <span className="absolute bottom-2 left-20 right-20 h-px bg-current opacity-75" />
      <span className="absolute bottom-20 left-2 top-20 w-px bg-current opacity-75" />
      <span className="absolute bottom-20 right-2 top-20 w-px bg-current opacity-75" />
      <OrnamentalCorner position="tl" />
      <OrnamentalCorner position="tr" />
      <OrnamentalCorner position="br" />
      <OrnamentalCorner position="bl" />
    </div>
  );
}

export function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!email.trim() || !email.includes("@")) next.email = "Email không hợp lệ";
    if (pass.length < 12) next.pass = "Mật khẩu tối thiểu 12 ký tự";
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", ...await preauthCsrfHeader() },
      body: JSON.stringify({ email, password: pass }),
    });
    const result = await response.json().catch(() => ({ message: "Đăng nhập thất bại" }));
    setLoading(false);
    if (!response.ok) {
      setErrors({ pass: result.message ?? "Email hoặc mật khẩu không đúng" });
      return;
    }
    setSuccess(true);
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="relative grid min-h-screen overflow-hidden bg-[#202940] lg:grid-cols-2" style={{ fontFamily: SANS }}>
      <OrnamentalFrame />
        {/* LEFT — restrained editorial welcome */}
        <section
          className="relative hidden min-h-screen overflow-hidden px-16 py-14 text-[#4B4038] lg:flex lg:flex-col xl:px-24 xl:py-20"
          style={{ backgroundColor: V_PAPER }}
        >
          <div className="pointer-events-none absolute inset-0 opacity-[0.08]" style={{ backgroundImage: GRAIN, backgroundSize: "260px 260px", mixBlendMode: "multiply" }} />

          <div className="relative z-10 animate-[storeFadeUp_0.5s_ease-out]">
            <Link className="text-[26px] font-medium italic text-[#4B4038]" href="/" style={{ fontFamily: VINTAGE_SERIF }}>acc re</Link>
            <span className="mt-3 block h-px w-16 bg-[#4B4038]/45" />
          </div>

          <div className="relative z-10 my-auto max-w-2xl pb-6 animate-[storeFadeUp_0.65s_ease-out]">
            <p className="mb-7 text-[11px] font-semibold uppercase tracking-[0.3em] text-[#4B4038]/65" style={{ fontFamily: MONO }}>Tài khoản khách hàng</p>
            <h1 className="text-[clamp(58px,6.2vw,96px)] font-medium leading-[0.94] text-[#4B4038]" style={{ fontFamily: VINTAGE_SERIF }}>
              Chào mừng
              <br />
              <span className="italic text-[#9A8678]">trở lại.</span>
            </h1>
            <div className="mt-8 flex max-w-md items-center gap-3" aria-hidden="true">
              <span className="h-px w-28 bg-[#4B4038]/30" />
              <span className="h-1.5 w-1.5 rotate-45 bg-[#4B4038]" />
              <span className="h-px flex-1 bg-[#4B4038]/30" />
            </div>
            <p className="mt-7 max-w-md text-[17px] leading-8 text-[#4B4038]/85">
              Đăng nhập để xem lịch sử mua, theo dõi đơn hàng và quản lý tài khoản.
            </p>
          </div>
        </section>

        {/* RIGHT — deep navy authentication panel */}
        <section className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#202940] px-6 py-24 sm:px-12 lg:px-16 xl:px-24">
          <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: GRAIN, backgroundSize: "240px 240px", mixBlendMode: "soft-light" }} />

          <nav className="absolute right-16 top-12 z-20 hidden items-center gap-3 lg:flex xl:right-24 xl:top-16" aria-label="Điều hướng đăng nhập">
            <Link className="rounded-lg border border-[#9A8678] px-6 py-2.5 text-sm font-medium text-[#CAAA98] transition hover:bg-[#4B4038]/25" href="/#products">Sản phẩm</Link>
            <Link aria-current="page" className="rounded-lg border border-[#9A8678] bg-[#CAAA98] px-6 py-2.5 text-sm font-semibold text-[#202940] transition hover:bg-[#9A8678]" href="/login">Đăng nhập</Link>
          </nav>

          <Link className="absolute left-12 top-10 z-20 text-xl font-medium italic text-[#CAAA98] lg:hidden" href="/" style={{ fontFamily: VINTAGE_SERIF }}>
            acc re
          </Link>

          <div className="relative z-10 w-full max-w-[520px] animate-[storeFadeUp_0.5s_ease-out]">
            <Link className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-[#9A8678] transition hover:text-[#CAAA98] lg:hidden" href="/">
              <ArrowLeft size={16} />
              Về cửa hàng
            </Link>

            <div className="mb-9">
              <h2 className="text-[clamp(48px,5vw,70px)] font-medium leading-none text-[#CAAA98]" style={{ fontFamily: VINTAGE_SERIF }}>Đăng nhập</h2>
              <p className="mt-4 text-[15px] text-[#CAAA98]/70">
                Chưa có tài khoản?{" "}
                <Link className="font-semibold text-[#CAAA98] underline decoration-[#9A8678] underline-offset-4 transition hover:text-[#9A8678]" href="/register">Đăng ký ngay</Link>
              </p>
            </div>

            <form className="space-y-5" onSubmit={submit}>
              <TextInput autoComplete="email" error={errors.email} label="Email" onChange={(value) => { setEmail(value); setErrors((current) => ({ ...current, email: "" })); }} placeholder="Nhập email của bạn" type="email" value={email} vintage />
              <div>
                <PasswordInput error={errors.pass} label="Mật khẩu" onChange={(value) => { setPass(value); setErrors((current) => ({ ...current, pass: "" })); }} placeholder="Nhập mật khẩu của bạn" value={pass} vintage />
                <div className="mt-2.5 flex justify-end">
                  <Link className="text-sm font-medium text-[#CAAA98] transition hover:text-[#9A8678]" href="/forgot-password">Quên mật khẩu?</Link>
                </div>
              </div>
              <SubmitButton label="Đăng nhập" loading={loading} loadingLabel="Đang xác thực..." success={success} successLabel="Đăng nhập thành công" vintage />
            </form>

            <div className="my-7 flex items-center gap-4" aria-hidden="true">
              <span className="h-px flex-1 bg-[#9A8678]/45" />
              <span className="h-1.5 w-1.5 rotate-45 border border-[#9A8678]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-[#9A8678]" style={{ fontFamily: MONO }}>Hoặc</span>
              <span className="h-1.5 w-1.5 rotate-45 border border-[#9A8678]" />
              <span className="h-px flex-1 bg-[#9A8678]/45" />
            </div>

            <p className="text-center text-sm text-[#CAAA98]/55">
              Đăng nhập bằng <span className="font-medium text-[#CAAA98]">Telegram</span> · <span className="font-medium text-[#CAAA98]">Zalo</span> · <span className="text-[#9A8678]">Sắp ra mắt</span>
            </p>
          </div>
        </section>
    </main>
  );
}

export function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  function clear(key: string) {
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Vui lòng nhập họ tên";
    if (!email.includes("@")) next.email = "Email không hợp lệ";
    if (pass.length < 12) next.pass = "Tối thiểu 12 ký tự";
    if (confirm !== pass) next.confirm = "Mật khẩu không khớp";
    if (!agreed) next.agree = "Vui lòng đồng ý điều khoản";
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", ...await preauthCsrfHeader() },
      body: JSON.stringify({ name, email, password: pass }),
    });
    const result = await response.json().catch(() => ({ message: "Đăng ký thất bại" }));
    setLoading(false);
    if (!response.ok) {
      setErrors({ email: result.message ?? "Không thể đăng ký" });
      return;
    }
    setSuccess(true);
    window.setTimeout(() => router.replace("/login"), 1200);
  }

  const left = (
    <>
      <div className="relative z-10 animate-[storeFadeUp_0.45s_ease-out]">
        <div className="flex items-baseline gap-3">
          <span className="text-xl font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
            —
          </span>
          <span className="text-[10px] uppercase tracking-[0.35em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
            08 / Đăng ký
          </span>
        </div>
      </div>
      <div className="relative z-10 animate-[storeFadeUp_0.65s_ease-out]">
        <h1 className="text-[clamp(52px,6vw,96px)] font-normal leading-[0.88] tracking-[-0.04em] text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
          Tham gia
          <br />
          <span className="font-light italic text-[#ff5c39]">cộng đồng</span>
          <br />
          acc re.
        </h1>
        <div className="mt-12 space-y-5">
          {registerPerks.map((item, index) => (
            <div className="flex items-center gap-4" key={item.u} style={{ animation: `storeFadeUp 0.45s ease-out ${0.45 + index * 0.08}s both` }}>
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#ff5c39]/40 bg-[#ff5c39]/20">
                <Check className="text-[#ff5c39]" size={13} />
              </div>
              <div>
                <span className="text-xl font-normal text-[#ff5c39]" style={{ fontFamily: SERIF }}>
                  {item.n}
                </span>{" "}
                <span className="text-sm text-[#f4ecdc]/60" style={{ fontFamily: SERIF }}>
                  {item.u}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="relative z-10 animate-[storeFadeUp_0.9s_ease-out] rounded-2xl border border-[#ff5c39]/30 bg-[#ff5c39]/15 p-4">
        <div className="flex items-center gap-3">
          <Gift className="shrink-0 text-[#ff5c39]" size={20} />
          <div>
            <div className="text-sm font-semibold text-[#f4ecdc]" style={{ fontFamily: SANS }}>
              Ưu đãi tân thành viên
            </div>
            <div className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-[#f4ecdc]/55" style={{ fontFamily: MONO }}>
              Thưởng 10% nạp tiền lần đầu
            </div>
          </div>
        </div>
      </div>
    </>
  );

  const right = (
    <div className="w-full max-w-[460px] animate-[storeFadeUp_0.6s_ease-out]">
      <FigmaBrand className="mb-10 block" />
      <div className="mb-7">
        <h2 className="text-[32px] font-normal leading-none tracking-[-0.02em] text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
          Tạo tài khoản
        </h2>
        <p className="mt-2 text-sm text-[#f4ecdc]/45" style={{ fontFamily: SANS }}>
          Đã có tài khoản?{" "}
          <Link className="font-medium text-[#ff5c39]" href="/login">
            Đăng nhập
          </Link>
        </p>
      </div>
      <form className="space-y-4" onSubmit={submit}>
        <TextInput error={errors.name} label="Họ và tên" onChange={(value) => { setName(value); clear("name"); }} placeholder="Nguyễn Văn A" value={name} />
        <TextInput error={errors.email} label="Email" onChange={(value) => { setEmail(value); clear("email"); }} placeholder="email@gmail.com" type="email" value={email} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <PasswordInput error={errors.pass} label="Mật khẩu" onChange={(value) => { setPass(value); clear("pass"); }} value={pass} />
          <PasswordInput confirm error={errors.confirm} label="Xác nhận" onChange={(value) => { setConfirm(value); clear("confirm"); }} value={confirm} />
        </div>
        <div className="pt-1">
          <button
            className="flex cursor-pointer items-start gap-3 text-left"
            onClick={() => {
              setAgreed((current) => !current);
              clear("agree");
            }}
            type="button"
          >
            <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition", agreed ? "border-[#ff5c39] bg-[#ff5c39]" : errors.agree ? "border-[#ff5c39]" : "border-[#f4ecdc]/30")}>
              {agreed ? <Check className="text-[#0a0f1c]" size={11} /> : null}
            </span>
            <span className="text-[13px] leading-5 text-[#f4ecdc]/55" style={{ fontFamily: SANS }}>
              Tôi đồng ý với <span className="text-[#ff5c39]">Điều khoản dịch vụ</span> và <span className="text-[#ff5c39]">Chính sách bảo mật</span>
            </span>
          </button>
          <FieldError message={errors.agree} />
        </div>
        <SubmitButton label="Tạo tài khoản" loading={loading} loadingLabel="Đang gửi đăng ký..." success={success} successLabel="Đã gửi, chờ admin duyệt" />
        {success ? <p className="text-center text-sm text-emerald-300">Admin cần duyệt tài khoản trước khi bạn có thể đăng nhập.</p> : null}
      </form>
    </div>
  );

  return <AuthGrid left={left} leftCols="lg:col-span-5" right={right} rightCols="lg:col-span-7" />;
}

export function ForgotPasswordScreen({ support }: { support: PaymentSettings }) {
  const [copied, setCopied] = useState(false);
  const phone = support.support_zalo_phone.trim();
  const rawPhone = phone.replace(/\s+/g, "");
  const zaloHref = support.support_zalo_url || support.support_zalo_qr_image;

  function copyPhone() {
    void navigator.clipboard?.writeText(rawPhone);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <FigmaChrome>
      <main className="relative flex min-h-[calc(100vh-30px)] flex-col items-center justify-center overflow-hidden px-6 py-20">
        <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: GRAIN }} />
        <Link className="absolute left-6 top-20 z-10 flex items-center gap-2 text-sm text-[#f4ecdc]/50 transition hover:text-[#f4ecdc] sm:left-14" href="/login">
          <ArrowLeft size={15} />
          Quay lại đăng nhập
        </Link>
        <div className="relative z-10 w-full max-w-[540px] text-center">
          <div className="mb-10 flex items-center justify-center gap-3 animate-[storeFadeUp_0.45s_ease-out]">
            <span className="text-lg font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              —
            </span>
            <span className="text-[10px] uppercase tracking-[0.35em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
              09 / Quên mật khẩu
            </span>
            <span className="text-lg font-light italic text-[#ff5c39]" style={{ fontFamily: SERIF }}>
              —
            </span>
          </div>
          <FigmaBrand className="mb-8 block animate-[storeFadeUp_0.5s_ease-out]" />
          <div className="animate-[storeFadeUp_0.6s_ease-out]">
            <h1 className="text-[clamp(44px,8vw,88px)] font-normal leading-[0.9] tracking-[-0.04em] text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
              Quên
              <br />
              <span className="font-light italic text-[#ff5c39]">mật khẩu?</span>
            </h1>
            <p className="mx-auto mt-6 max-w-sm text-base italic leading-7 text-[#f4ecdc]/50" style={{ fontFamily: SERIF }}>
              Shop chưa bật reset qua email. Nhắn trực tiếp admin qua Zalo để xác minh và hỗ trợ trong vài phút.
            </p>
          </div>
          <div className="mt-12 animate-[storeFadeUp_0.75s_ease-out] overflow-hidden rounded-2xl">
            <div className="border-b border-[#f4ecdc]/10 bg-[#0d1424] px-8 pb-6 pt-8">
              <div className="relative mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-[linear-gradient(135deg,#0068FF_0%,#00C4FF_100%)] shadow-[0_0_40px_rgba(0,104,255,0.25)]">
                <MessageCircle className="text-white" size={36} strokeWidth={1.5} />
                <div className="absolute inset-0 animate-ping rounded-full border-2 border-[#0068FF]/60" />
              </div>
              <div className="text-[22px] font-normal text-[#f4ecdc]" style={{ fontFamily: SERIF }}>
                {support.support_zalo_name || "Zalo Admin"}
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.2em] text-[#f4ecdc]/40" style={{ fontFamily: MONO }}>
                Hỗ trợ quên mật khẩu
              </div>
            </div>
            <div className="bg-[#0d1424] px-8 py-6">
              {phone ? (
                <>
                  <div className="mb-3 text-left text-[10px] uppercase tracking-[0.3em] text-[#f4ecdc]/35" style={{ fontFamily: MONO }}>
                    Số điện thoại Zalo
                  </div>
                  <div className="mb-5 flex items-center justify-between rounded-2xl border border-[#f4ecdc]/12 bg-[#f4ecdc]/[0.08] p-5">
                    <div className="flex items-center gap-3">
                      <Phone className="text-[#ff5c39]" size={18} />
                      <span className="text-[22px] tracking-[0.08em] text-[#f4ecdc]" style={{ fontFamily: MONO }}>
                        {phone}
                      </span>
                    </div>
                    <button
                      className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] uppercase tracking-[0.1em]", copied ? "border-[#ff5c39]/40 bg-[#ff5c39]/20 text-[#ff5c39]" : "border-[#f4ecdc]/15 bg-[#f4ecdc]/12 text-[#f4ecdc]/70")}
                      onClick={copyPhone}
                      style={{ fontFamily: MONO }}
                      type="button"
                    >
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? "Đã sao chép" : "Sao chép"}
                    </button>
                  </div>
                </>
              ) : null}
              {zaloHref ? (
                <a className="mb-4 flex w-full items-center justify-center gap-3 rounded-xl bg-[#0068FF] py-4 text-[15px] font-bold text-white transition hover:scale-[1.02]" href={zaloHref} rel="noreferrer" target="_blank">
                  <MessageCircle size={18} />
                  {support.support_zalo_qr_image && !support.support_zalo_url ? "Mở mã QR Zalo" : "Mở Zalo nhắn ngay"}
                </a>
              ) : (
                <div className="mb-4 flex w-full items-center justify-center gap-3 rounded-xl border border-[#0068FF]/40 bg-[#0068FF]/15 py-4 text-[15px] font-bold text-[#75aaff]">
                  <MessageCircle size={18} />
                  Liên hệ bằng QR Zalo của shop
                </div>
              )}
              <div className="flex items-start gap-3 rounded-xl border border-[#ff5c39]/20 bg-[#ff5c39]/10 p-4 text-left">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ff5c39]" />
                <p className="text-sm italic leading-6 text-[#f4ecdc]/70" style={{ fontFamily: SERIF }}>
                  Nhắn nội dung: <strong className="not-italic text-[#f4ecdc]">&quot;Quên mật khẩu — [email của bạn]&quot;</strong>. Admin sẽ xác minh và hỗ trợ trong vài phút.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-6 border-t border-[#f4ecdc]/8 bg-[#f4ecdc]/[0.05] px-8 py-4">
              {[
                ["Giờ hỗ trợ", "6:00 - 23:00"],
                ["Ngày hoạt động", "Tất cả các ngày"],
                ["Thời gian phản hồi", "< 5 phút"],
              ].map(([label, value]) => (
                <div className="text-center" key={label}>
                  <div className="mb-1 text-[9px] uppercase tracking-[0.15em] text-[#f4ecdc]/35" style={{ fontFamily: MONO }}>
                    {label}
                  </div>
                  <div className="text-[13px] text-[#f4ecdc]/75" style={{ fontFamily: SERIF }}>
                    {value}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-10 flex items-center justify-center gap-6 animate-[storeFadeUp_0.9s_ease-out]">
            <Link className="text-[11px] uppercase tracking-[0.15em] text-[#f4ecdc]/40 transition hover:text-[#f4ecdc]" href="/login" style={{ fontFamily: MONO }}>
              ← Đăng nhập
            </Link>
            <span className="text-[#f4ecdc]/20">·</span>
            <Link className="text-[11px] uppercase tracking-[0.15em] text-[#f4ecdc]/40 transition hover:text-[#f4ecdc]" href="/register" style={{ fontFamily: MONO }}>
              Đăng ký →
            </Link>
          </div>
        </div>
      </main>
    </FigmaChrome>
  );
}
