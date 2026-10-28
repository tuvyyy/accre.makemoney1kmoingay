import "server-only";
import nodemailer from "nodemailer";

export class RegistrationEmailUnavailable extends Error {
  constructor() {
    super("Chưa gửi được email xác thực. Vui lòng thử lại sau hoặc liên hệ shop.");
  }
}

export function registrationEmailPreview() {
  try {
    const db = new URL(process.env.DATABASE_URL || "");
    return process.env.NODE_ENV === "development" && process.env.OTP_LOCAL_PREVIEW === "true"
      && db.hostname === "127.0.0.1" && db.pathname === "/accre_otp_preview"
      && process.env.SMTP_HOST === "127.0.0.1";
  } catch { return false; }
}

function cleanEnv(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  return (trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ? trimmed.slice(1, -1).trim()
    : trimmed;
}

export async function sendRegistrationEmail(email: string, code: string, deliveryId: string) {
  const user = cleanEnv(process.env.SMTP_USER);
  const rawPass = cleanEnv(process.env.SMTP_PASS);
  const host = cleanEnv(process.env.SMTP_HOST) || (user.toLowerCase().endsWith("@gmail.com") && rawPass ? "smtp.gmail.com" : "");
  const pass = host === "smtp.gmail.com" ? rawPass.replace(/\s+/g, "") : rawPass;
  const apiKey = cleanEnv(process.env.RESEND_API_KEY);
  const rawFrom = cleanEnv(process.env.AUTH_EMAIL_FROM);
  const from = (rawFrom.includes("@") ? rawFrom : "")
    || (user.includes("@") && rawPass ? `acc re <${user}>` : "")
    || (apiKey ? cleanEnv(process.env.ADMIN_ALERT_EMAIL_FROM) : "");
  if (!from || (!host && !apiKey)) throw new RegistrationEmailUnavailable();
  const subject = "Mã xác thực đăng ký acc re";
  const text = `Mã xác thực đăng ký acc re\n\nOTP: ${code}\n\nMã có hiệu lực trong 10 phút và chỉ dùng một lần. Không chia sẻ mã cho người khác. Nếu không đăng ký tài khoản, bạn có thể bỏ qua email này.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;background:#211a14;color:#f1e5cf;border-radius:16px"><p style="color:#d0ae72">acc re</p><h1 style="font-size:22px">Xác thực email đăng ký</h1><p>Mã xác thực của bạn:</p><p style="font-size:32px;letter-spacing:8px;color:#e5c68e;font-weight:bold">${code}</p><p>Mã có hiệu lực trong 10 phút và chỉ dùng một lần.</p><p style="font-size:12px;color:#b7a58c">Không chia sẻ mã cho người khác. Nếu không đăng ký tài khoản, bạn có thể bỏ qua email này.</p></div>`;
  try {
    if (host) {
      const local = registrationEmailPreview();
      if (!local && (!user || !pass)) throw new RegistrationEmailUnavailable();
      const port = Number(cleanEnv(process.env.SMTP_PORT) || "465");
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RegistrationEmailUnavailable();
      const transport = nodemailer.createTransport({
        host, port, secure: port === 465,
        requireTLS: !local,
        ...(local ? { ignoreTLS: true } : { auth: { user, pass } }),
        connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
        disableFileAccess: true, disableUrlAccess: true,
      });
      try {
        const sent = await transport.sendMail({ from, to: email, subject, text, html,
          textEncoding: "quoted-printable", headers: { "X-Entity-Ref-ID": deliveryId } });
        if (!sent.accepted?.length) throw new RegistrationEmailUnavailable();
      } finally { transport.close(); }
    } else {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000),
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json",
          "Idempotency-Key": `registration/${deliveryId}` },
        body: JSON.stringify({ from, to: [email], subject, text, html }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.id) throw new RegistrationEmailUnavailable();
    }
  } catch {
    // Provider errors can contain addresses, SMTP credentials or message content.
    // Never put them (or the OTP) into responses or logs.
    throw new RegistrationEmailUnavailable();
  }
}
