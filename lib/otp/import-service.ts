import "server-only";
import { database, withTransaction } from "@/lib/database";
import { encryptTotpSecret } from "@/lib/security/crypto";
import { parseTotpInput } from "@/lib/otp/totp-service";

export type ImportRowError = {
  row: number;
  email: string;
  reason: string;
};

export type ImportPreviewRow = {
  row: number;
  email: string;
  label: string | null;
  status: string;
  result: "VALID" | "DUPLICATE" | "INVALID";
  reason?: string;
};

export type ImportPreviewResult = {
  total: number;
  valid: number;
  invalid: number;
  duplicate: number;
  errors: ImportRowError[];
  previewRows?: ImportPreviewRow[];
};

export type ImportCommitResult = {
  total: number;
  imported: number;
  skipped: number;
  invalid: number;
  errors: ImportRowError[];
};

export type ValidatedAccountRow = {
  rowNumber: number;
  email: string;
  normalizedEmail: string;
  label: string | null;
  externalId: string | null;
  maxUsers: number;
  status: string;
  totpSecretBase32: string;
  totpAlgorithm: string;
  totpDigits: number;
  totpPeriod: number;
};

/**
 * Standard RFC-compliant CSV line parser handling quotes, escaped quotes, and commas.
 */
export function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i++; // skip next quote
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ",") {
        currentRow.push(currentField.trim());
        currentField = "";
      } else if (char === "\r") {
        if (nextChar === "\n") i++;
        currentRow.push(currentField.trim());
        currentField = "";
        if (currentRow.some((field) => field.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else if (char === "\n") {
        currentRow.push(currentField.trim());
        currentField = "";
        if (currentRow.some((field) => field.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
      } else {
        currentField += char;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((field) => field.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseAndValidateRawRows(csvText: string): {
  validRows: ValidatedAccountRow[];
  errors: ImportRowError[];
  totalRawRows: number;
} {
  const lines = parseCsvLines(csvText);
  if (lines.length === 0) {
    return { validRows: [], errors: [], totalRawRows: 0 };
  }

  // Header detection
  const header = lines[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  const emailIdx = header.findIndex((h) => h.includes("email") || h === "account");
  const totpIdx = header.findIndex((h) => h.includes("totp") || h.includes("secret") || h.includes("2fa") || h.includes("otp"));
  const maxUsersIdx = header.findIndex((h) => h.includes("max") || h.includes("capacity") || h.includes("users"));
  const labelIdx = header.findIndex((h) => h === "label" || h === "name");
  const externalIdIdx = header.findIndex((h) => h.includes("external") || h === "id" || h === "code");
  const statusIdx = header.findIndex((h) => h === "status" || h === "state");

  if (emailIdx === -1 || totpIdx === -1) {
    throw new Error("File CSV cần có tiêu đề cột 'email' và 'totp_secret'");
  }

  const validRows: ValidatedAccountRow[] = [];
  const errors: ImportRowError[] = [];

  for (let i = 1; i < lines.length; i++) {
    const row = lines[i];
    const rowNumber = i + 1; // 1-indexed line in file

    const rawEmail = row[emailIdx]?.trim() || "";
    const normalizedEmail = rawEmail.toLowerCase();
    const rawSecret = row[totpIdx]?.trim() || "";
    const rawMaxUsers = maxUsersIdx !== -1 ? row[maxUsersIdx]?.trim() : "";
    const label = labelIdx !== -1 && row[labelIdx] ? row[labelIdx].trim() : null;
    const externalId = externalIdIdx !== -1 && row[externalIdIdx] ? row[externalIdIdx].trim() : null;

    let status = "ACTIVE";
    if (statusIdx !== -1 && row[statusIdx]) {
      const s = row[statusIdx].trim().toUpperCase();
      if (s === "ACTIVE" || s === "DISABLED" || s === "DEAD") {
        status = s;
      }
    }

    if (!rawEmail) {
      errors.push({ row: rowNumber, email: "(trống)", reason: "Email không được để trống" });
      continue;
    }

    if (!EMAIL_REGEX.test(rawEmail)) {
      errors.push({ row: rowNumber, email: rawEmail, reason: "Định dạng email không hợp lệ" });
      continue;
    }

    if (!rawSecret) {
      errors.push({ row: rowNumber, email: rawEmail, reason: "TOTP secret không được để trống" });
      continue;
    }

    let parsedTotp;
    try {
      parsedTotp = parseTotpInput(rawSecret);
    } catch {
      errors.push({
        row: rowNumber,
        email: rawEmail,
        reason: "Định dạng TOTP secret hoặc otpauth URI không hợp lệ",
      });
      continue;
    }

    let maxUsers = 6;
    if (rawMaxUsers) {
      const parsedNum = parseInt(rawMaxUsers, 10);
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        maxUsers = parsedNum;
      }
    }

    validRows.push({
      rowNumber,
      email: rawEmail,
      normalizedEmail,
      label,
      externalId,
      maxUsers,
      status,
      totpSecretBase32: parsedTotp.secretBase32,
      totpAlgorithm: parsedTotp.algorithm,
      totpDigits: parsedTotp.digits,
      totpPeriod: parsedTotp.period,
    });
  }

  return {
    validRows,
    errors,
    totalRawRows: lines.length - 1,
  };
}

/**
 * Previews account import results without modifying the database.
 */
export async function previewAccountImport(csvText: string): Promise<ImportPreviewResult> {
  const { validRows, errors, totalRawRows } = parseAndValidateRawRows(csvText);

  if (validRows.length === 0) {
    return {
      total: totalRawRows,
      valid: 0,
      invalid: errors.length,
      duplicate: 0,
      errors,
      previewRows: errors.slice(0, 100).map((err) => ({
        row: err.row,
        email: err.email,
        label: null,
        status: "—",
        result: "INVALID",
        reason: err.reason,
      })),
    };
  }

  const sql = database();
  const emails = Array.from(new Set(validRows.map((r) => r.normalizedEmail)));

  // Query existing emails in DB by indexed normalized_email
  const existingRows = await sql<{ normalized_email: string }[]>`
    select normalized_email from otp.accounts where normalized_email in ${sql(emails)}
  `;
  const existingEmailSet = new Set(existingRows.map((r) => r.normalized_email));

  // Also track internal duplicate emails in CSV
  const seenEmails = new Set<string>();
  let duplicateCount = 0;
  let finalValidCount = 0;
  const previewRows: ImportPreviewRow[] = [];

  // Add invalid rows first from initial validation errors
  for (const err of errors) {
    previewRows.push({
      row: err.row,
      email: err.email,
      label: null,
      status: "—",
      result: "INVALID",
      reason: err.reason,
    });
  }

  for (const row of validRows) {
    if (existingEmailSet.has(row.normalizedEmail) || seenEmails.has(row.normalizedEmail)) {
      duplicateCount++;
      const reason = seenEmails.has(row.normalizedEmail)
        ? "Trùng lặp với dòng khác trong cùng file import"
        : "Tài khoản đã tồn tại trong hệ thống";
      errors.push({
        row: row.rowNumber,
        email: row.email,
        reason,
      });
      previewRows.push({
        row: row.rowNumber,
        email: row.email,
        label: row.label,
        status: row.status,
        result: "DUPLICATE",
        reason,
      });
    } else {
      seenEmails.add(row.normalizedEmail);
      finalValidCount++;
      previewRows.push({
        row: row.rowNumber,
        email: row.email,
        label: row.label,
        status: row.status,
        result: "VALID",
      });
    }
  }

  previewRows.sort((a, b) => a.row - b.row);

  return {
    total: totalRawRows,
    valid: finalValidCount,
    invalid: errors.length - duplicateCount,
    duplicate: duplicateCount,
    errors,
    previewRows: previewRows.slice(0, 100),
  };
}

/**
 * Commits the valid accounts into the database with AES-256-GCM encryption.
 * Duplicates are skipped by default.
 */
export async function commitAccountImport(
  csvText: string,
  options: { overwriteDuplicates?: boolean } = {},
): Promise<ImportCommitResult> {
  const { validRows, errors, totalRawRows } = parseAndValidateRawRows(csvText);

  if (validRows.length === 0) {
    return {
      total: totalRawRows,
      imported: 0,
      skipped: 0,
      invalid: errors.length,
      errors,
    };
  }

  return withTransaction(async (tx) => {
    const emails = Array.from(new Set(validRows.map((r) => r.normalizedEmail)));
    const existingRows = await tx<{ normalized_email: string }[]>`
      select normalized_email from otp.accounts where normalized_email in ${tx(emails)}
    `;
    const existingEmailSet = new Set(existingRows.map((r) => r.normalized_email));

    const seenInBatch = new Set<string>();
    const rowsToInsert: Array<{
      email: string;
      normalized_email: string;
      label: string | null;
      external_id: string | null;
      max_users: number;
      totp_secret_ciphertext: Buffer;
      totp_secret_iv: Buffer;
      totp_secret_auth_tag: Buffer;
      totp_key_version: number;
      totp_algorithm: string;
      totp_digits: number;
      totp_period: number;
      status: string;
    }> = [];

    let skippedCount = 0;

    for (const row of validRows) {
      if (seenInBatch.has(row.normalizedEmail) || (!options.overwriteDuplicates && existingEmailSet.has(row.normalizedEmail))) {
        skippedCount++;
        errors.push({
          row: row.rowNumber,
          email: row.email,
          reason: seenInBatch.has(row.normalizedEmail)
            ? "Bỏ qua do trùng lặp trong file"
            : "Bỏ qua do tài khoản đã tồn tại (chính sách mặc định SKIP)",
        });
        continue;
      }

      seenInBatch.add(row.normalizedEmail);
      const encrypted = encryptTotpSecret(row.totpSecretBase32);

      rowsToInsert.push({
        email: row.email,
        normalized_email: row.normalizedEmail,
        label: row.label,
        external_id: row.externalId,
        max_users: row.maxUsers,
        totp_secret_ciphertext: encrypted.ciphertext,
        totp_secret_iv: encrypted.iv,
        totp_secret_auth_tag: encrypted.authTag,
        totp_key_version: encrypted.keyVersion,
        totp_algorithm: row.totpAlgorithm,
        totp_digits: row.totpDigits,
        totp_period: row.totpPeriod,
        status: row.status,
      });
    }

    // Insert in batches of 250
    const BATCH_SIZE = 250;
    for (let i = 0; i < rowsToInsert.length; i += BATCH_SIZE) {
      const batch = rowsToInsert.slice(i, i + BATCH_SIZE);
      if (batch.length > 0) {
        await tx`insert into otp.accounts ${tx(batch)}`;
      }
    }

    return {
      total: totalRawRows,
      imported: rowsToInsert.length,
      skipped: skippedCount,
      invalid: errors.length - skippedCount,
      errors,
    };
  });
}
