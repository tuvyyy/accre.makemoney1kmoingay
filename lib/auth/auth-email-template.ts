// HTML for the 6-digit auth code emails (register, email link, password reset).
// Email clients ignore <style> and modern CSS, so this uses tables and inline styles.

const SERIF = "Georgia,'Times New Roman',serif";
const SANS = "Arial,Helvetica,sans-serif";
const MONO = "'Courier New',Courier,monospace";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

function codeCells(code: string) {
  const digits = code.replace(/\D/g, "").slice(0, 8).split("");
  const half = Math.ceil(digits.length / 2);
  const cell = (digit: string) =>
    `<td style="padding:0 3px"><div style="width:42px;height:54px;line-height:54px;text-align:center;background:#fffaf0;border:1px solid #c9a977;border-bottom:3px solid #b89463;border-radius:8px;font-family:${MONO};font-size:30px;font-weight:bold;color:#3a2817">${digit}</div></td>`;
  const gap = `<td style="padding:0 5px"><div style="width:10px;height:2px;background:#c9a977;border-radius:2px"></div></td>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr>${
    digits.map((digit, index) => (index === half ? gap : "") + cell(digit)).join("")
  }</tr></table>`;
}

export function authCodeEmailHtml(input: { title: string; intro: string; code: string; ignoreNote: string }) {
  const code = input.code.replace(/\D/g, "");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:#14100c">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Mã của bạn: ${code} · hiệu lực 10 phút</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#14100c">
<tr><td align="center" style="padding:36px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:460px;background:#f3e6cc;border:1px solid #b89463;border-radius:14px">
    <tr><td style="padding:6px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #d9c199;border-radius:10px">
        <tr><td align="center" style="padding:30px 28px 0">
          <div style="font-family:${SERIF};font-size:28px;font-style:italic;color:#3a2817;line-height:1">acc re<span style="color:#a3392a">.</span></div>
          <div style="margin-top:6px;font-family:${SANS};font-size:10px;letter-spacing:3px;color:#8a6a45">TIỆM TÀI KHOẢN SỐ</div>
        </td></tr>
        <tr><td style="padding:22px 28px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td style="border-top:1px dashed #c9a977;font-size:0;line-height:0">&nbsp;</td>
            <td width="24" align="center" style="font-family:${SERIF};font-size:12px;color:#a3392a;line-height:1">&#10022;</td>
            <td style="border-top:1px dashed #c9a977;font-size:0;line-height:0">&nbsp;</td>
          </tr></table>
        </td></tr>
        <tr><td align="center" style="padding:22px 28px 0">
          <h1 style="margin:0;font-family:${SERIF};font-size:23px;font-weight:bold;color:#7e3b2d">${escapeHtml(input.title)}</h1>
          <p style="margin:8px 0 0;font-family:${SANS};font-size:14px;line-height:1.6;color:#5a4128">${escapeHtml(input.intro)}</p>
        </td></tr>
        <tr><td align="center" style="padding:24px 16px 0">${codeCells(code)}</td></tr>
        <tr><td align="center" style="padding:18px 28px 0">
          <span style="display:inline-block;padding:6px 14px;border:1px solid #d9c199;border-radius:999px;background:#fbf3e2;font-family:${SANS};font-size:12px;color:#7a5a3a">Hiệu lực 10 phút · chỉ dùng một lần</span>
        </td></tr>
        <tr><td align="center" style="padding:26px 28px 28px">
          <p style="margin:0;padding-top:18px;border-top:1px solid #e2cfa9;font-family:${SANS};font-size:12px;line-height:1.6;color:#8a6a45">Không chia sẻ mã này cho ai. ${escapeHtml(input.ignoreNote)}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
  <p style="margin:18px 0 0;font-family:${SANS};font-size:11px;color:#6f5a43">acc re · Tài khoản số. Trải nghiệm thật.</p>
</td></tr>
</table>
</body></html>`;
}
