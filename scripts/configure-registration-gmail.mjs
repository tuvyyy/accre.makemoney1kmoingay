// Run interactively on the shop owner's machine. Never prints credentials.
import { input, password } from "@inquirer/prompts";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const target = new URL("../.env.local", import.meta.url);
const address = (await input({ message: "Địa chỉ Gmail của shop:", validate: value =>
  /^[a-z0-9.!#$%&'*+/?^_`{|}~-]+@gmail\.com$/i.test(value.trim()) || "Nhập địa chỉ @gmail.com của shop." })).trim().toLowerCase();
const secret = (await password({ message: "Mật khẩu ứng dụng Google (16 ký tự, không phải mật khẩu Gmail):", mask: "*",
  validate: value => /^[a-z0-9]{16}$/i.test(value.replace(/\s/g, "")) || "Nhập mật khẩu ứng dụng 16 ký tự do Google cấp." })).replace(/\s/g, "");
const settings = { AUTH_EMAIL_FROM: `acc re <${address}>`, SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465", SMTP_USER: address, SMTP_PASS: secret };
let content = await readFile(target, "utf8").catch(error => { if (error.code === "ENOENT") return ""; throw error; });
for (const [key, value] of Object.entries(settings)) {
  const line = `${key}=${JSON.stringify(value)}`;
  const pattern = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=.*$`, "gm");
  content = pattern.test(content) ? content.replace(pattern, () => line) : `${content.trimEnd()}\n${line}\n`;
}
await writeFile(target, content, { mode: 0o600 });
console.log(`Đã lưu cấu hình gửi mã Gmail vào ${fileURLToPath(target)}. Không hiển thị mật khẩu.`);
console.log("Khởi động lại ứng dụng để nạp cấu hình. Preview gửi Gmail thật: node scripts/otp-portal-local.mjs --gmail (dừng preview cũ trước).");
console.log("Khi tự deploy Vercel, thêm 5 biến AUTH_EMAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS vào môi trường máy chủ rồi deploy lại.");
