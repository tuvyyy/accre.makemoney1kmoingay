import "server-only";
import { database, withDatabaseReadRetry, withTransaction } from "@/lib/database";
import { writeAuditLog } from "@/lib/security/audit";
import {
  decryptServerSecret,
  decryptTotpSecret,
  encryptServerSecret,
  encryptTotpSecret,
  type EncryptedValue,
} from "@/lib/security/crypto";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { sheetDate, sheetInstant } from "@/lib/otp/sheet-policy";
import { parseTotpInput } from "@/lib/otp/totp-service";

export const GOOGLE_SHEET_STAGING_KEY = "otp_google_sheet_staging_v1";

export type GoogleSheetGrantInput = {
  customerName?: string | null;
  phone?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
};

export type GoogleSheetAccountInput = {
  email: string;
  password?: string | null;
  totp?: string | null;
  accountType: string;
  status?: string | null;
  recordedOn?: string | null;
  purchasedOn?: string | null;
  grants: GoogleSheetGrantInput[];
};

export type GoogleSheetSyncPayload = {
  sheetName?: string;
  revokeMissingGrants?: boolean;
  accounts: GoogleSheetAccountInput[];
};

export type GoogleSheetSyncSummary = {
  accountsReceived: number;
  accountsIgnoredNonShare: number;
  accountsCreated: number;
  accountsUpdated: number;
  grantsSynced: number;
  grantsRevoked: number;
  skippedNoPhone: number;
  unmatchedCustomers: Array<{ email: string; phone: string; customerName: string | null }>;
  unapprovedCustomers: Array<{ email: string; phone: string; customerName: string | null; status: string }>;
  warnings: string[];
};

type SerializedSecret = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

type StagedGrantRecord = {
  customerName: string | null;
  rawPhone: string | null;
  normalizedPhone: string | null;
  startsOn: string | null;
  endsOn: string | null;
};

type StagedAccountRecord = {
  email: string;
  normalizedEmail: string;
  accountType: "ACC SHARE";
  status: "ACTIVE" | "DISABLED" | "DEAD";
  recordedOn: string;
  purchasedOn: string | null;
  passwordEncrypted: SerializedSecret | null;
  totpEncrypted: SerializedSecret | null;
  totpInvalid?: boolean;
  grants: StagedGrantRecord[];
};

type StagedSnapshot = {
  version: 1;
  sheetName: string;
  syncedAt: string;
  lastAppliedAt: string | null;
  accountsIgnoredNonShare: number;
  warnings: string[];
  accounts: StagedAccountRecord[];
};

export type StagedGrantMatchStatus =
  | "MATCHED"
  | "NO_PHONE"
  | "NOT_REGISTERED"
  | "UNAPPROVED"
  | "INVALID_DATE";

export type StagedGrantView = {
  customerName: string | null;
  phone: string | null;
  startsOn: string | null;
  endsOn: string | null;
  matchStatus: StagedGrantMatchStatus;
  matchedCustomerId: string | null;
  matchedCustomerName: string | null;
  alreadyGrantedLive: boolean;
};

export type StagedAccountView = {
  email: string;
  status: "ACTIVE" | "DISABLED" | "DEAD";
  recordedOn: string;
  purchasedOn: string | null;
  hasPassword: boolean;
  hasTotp: boolean;
  totpInvalid: boolean;
  existsInLive: boolean;
  grants: StagedGrantView[];
};

export type GoogleSheetStagingView = {
  hasData: boolean;
  sheetName: string | null;
  syncedAt: string | null;
  lastAppliedAt: string | null;
  accountsIgnoredNonShare: number;
  warnings: string[];
  counts: {
    accounts: number;
    newAccounts: number;
    totalGrants: number;
    matchedGrants: number;
    noPhoneGrants: number;
    notRegisteredGrants: number;
    unapprovedGrants: number;
  };
  accounts: StagedAccountView[];
  now: number;
};

export type GoogleSheetStageResult = {
  sheetName: string;
  syncedAt: string;
  accountsStaged: number;
  accountsIgnoredNonShare: number;
  totalGrantRows: number;
  rowsWithPhone: number;
  rowsWithoutPhone: number;
  warnings: string[];
};

export class GoogleSheetSyncInputError extends Error {}

const MAX_ACCOUNTS_PER_SYNC = 500;
const MAX_GRANTS_PER_ACCOUNT = 20;

function serializeSecret(value: EncryptedValue): SerializedSecret {
  return {
    ciphertext: value.ciphertext.toString("base64"),
    iv: value.iv.toString("base64"),
    authTag: value.authTag.toString("base64"),
    keyVersion: value.keyVersion,
  };
}

function deserializeSecret(value: SerializedSecret): EncryptedValue {
  return {
    ciphertext: Buffer.from(value.ciphertext, "base64"),
    iv: Buffer.from(value.iv, "base64"),
    authTag: Buffer.from(value.authTag, "base64"),
    keyVersion: value.keyVersion,
  };
}

export function isAccShareType(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  return raw.trim().replace(/\s+/g, " ").toUpperCase() === "ACC SHARE";
}

export function normalizeSheetAccountStatus(raw: unknown): "ACTIVE" | "DISABLED" | "DEAD" {
  if (typeof raw !== "string") return "ACTIVE";
  const value = raw.trim().toLocaleLowerCase("vi");
  if (!value || value === "sống" || value === "song" || value === "live" || value === "active") {
    return "ACTIVE";
  }
  if (value === "đi" || value === "di" || value === "die" || value === "dead") {
    return "DEAD";
  }
  if (value === "tạm dừng" || value === "tam dung" || value === "disabled" || value === "pause" || value === "khóa") {
    return "DISABLED";
  }
  return "ACTIVE";
}

export function normalizeSheetDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;

  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
  if (ymd) {
    const candidate = `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
    return sheetInstant(candidate) ? candidate : null;
  }

  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(value);
  if (dmy) {
    const candidate = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return sheetInstant(candidate) ? candidate : null;
  }

  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) {
    const candidate = sheetDate(new Date(parsed).toISOString());
    return sheetInstant(candidate) ? candidate : null;
  }

  return null;
}

export function normalizeSheetPhone(raw: unknown): string | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return normalizeSheetPhone(String(Math.trunc(raw)));
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = normalizePhone(trimmed);
  if (direct) return direct;

  const compact = trimmed.replace(/[\s().-]/g, "");
  if (/^84\d{9,10}$/.test(compact)) {
    return normalizePhone(`0${compact.slice(2)}`);
  }
  if (/^[1-9]\d{8}$/.test(compact)) {
    return normalizePhone(`0${compact}`);
  }

  const embedded = trimmed.match(/(?:\+?84|0)(?:[\s().-]*\d){9,10}/);
  if (embedded) {
    return normalizePhone(embedded[0].replace(/^84/, "0"));
  }

  return null;
}

function cleanCustomerName(rawName: unknown, phone: string | null): string | null {
  if (typeof rawName !== "string") return null;
  let name = rawName.trim();
  if (!name) return null;
  if (phone) {
    name = name
      .replace(/(?:\+?84|0)(?:[\s().-]*\d){9,10}/g, "")
      .replace(/[-–—|•·()[\]]+\s*$/g, "")
      .replace(/^\s*[-–—|•·()[\]]+/g, "")
      .trim();
  }
  if (!name || name.length > 100 || /[\u0000-\u001f]/.test(name)) return null;
  return name;
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > max || /[\u0000-\u001f]/.test(trimmed)) return "";
  return trimmed;
}

export function parseGoogleSheetSyncPayload(raw: unknown): GoogleSheetSyncPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new GoogleSheetSyncInputError("Dữ liệu đồng bộ không đúng định dạng JSON object.");
  }
  const body = raw as Record<string, unknown>;
  if (!Array.isArray(body.accounts)) {
    throw new GoogleSheetSyncInputError("Thiếu danh sách tài khoản (accounts).");
  }
  if (body.accounts.length > MAX_ACCOUNTS_PER_SYNC) {
    throw new GoogleSheetSyncInputError(`Tối đa ${MAX_ACCOUNTS_PER_SYNC} tài khoản mỗi lần đồng bộ.`);
  }

  const accounts: GoogleSheetAccountInput[] = [];
  for (const item of body.accounts) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const email = cleanText(record.email, 254);
    const accountType = cleanText(record.accountType, 60);
    const rawGrants = Array.isArray(record.grants) ? record.grants.slice(0, MAX_GRANTS_PER_ACCOUNT) : [];
    const grants: GoogleSheetGrantInput[] = rawGrants
      .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object" && !Array.isArray(g)))
      .map((g) => ({
        customerName: typeof g.customerName === "string" ? g.customerName : null,
        phone: typeof g.phone === "string" || typeof g.phone === "number" ? String(g.phone) : null,
        startsOn: typeof g.startsOn === "string" ? g.startsOn : null,
        endsOn: typeof g.endsOn === "string" ? g.endsOn : null,
      }));

    accounts.push({
      email,
      password: typeof record.password === "string" ? record.password : null,
      totp: typeof record.totp === "string" ? record.totp : null,
      accountType,
      status: typeof record.status === "string" ? record.status : null,
      recordedOn: typeof record.recordedOn === "string" ? record.recordedOn : null,
      purchasedOn: typeof record.purchasedOn === "string" ? record.purchasedOn : null,
      grants,
    });
  }

  return {
    sheetName: cleanText(body.sheetName, 80) || "GPT PLUS",
    revokeMissingGrants: body.revokeMissingGrants === true,
    accounts,
  };
}

async function loadRawSnapshot(): Promise<StagedSnapshot | null> {
  const [row] = await withDatabaseReadRetry((sql) => sql<{ value: unknown }[]>`
    select value from private.settings
    where key = ${GOOGLE_SHEET_STAGING_KEY}
    limit 1
  `);
  const val = row?.value;
  if (!val || typeof val !== "object" || Array.isArray(val)) return null;
  const candidate = val as Partial<StagedSnapshot>;
  if (candidate.version !== 1 || !Array.isArray(candidate.accounts)) return null;
  return candidate as StagedSnapshot;
}

/**
 * Saves incoming Google Sheet ACC SHARE data into an isolated staging slot
 * inside private.settings. NEVER modifies live otp.accounts or otp_access_grants.
 */
export async function saveGoogleSheetStagingSnapshot(
  payload: GoogleSheetSyncPayload,
  meta?: { ip?: string | null; userAgent?: string | null },
): Promise<GoogleSheetStageResult> {
  const previous = await loadRawSnapshot().catch(() => null);
  const previousByEmail = new Map<string, StagedAccountRecord>();
  for (const prevAcc of previous?.accounts ?? []) {
    previousByEmail.set(prevAcc.normalizedEmail, prevAcc);
  }

  const today = sheetDate(new Date().toISOString());
  const syncedAt = new Date().toISOString();
  const stagedAccounts: StagedAccountRecord[] = [];
  const warnings: string[] = [];
  let accountsIgnoredNonShare = 0;
  let totalGrantRows = 0;
  let rowsWithPhone = 0;
  let rowsWithoutPhone = 0;

  for (const acc of payload.accounts) {
    if (!isAccShareType(acc.accountType)) {
      accountsIgnoredNonShare += 1;
      continue;
    }

    const email = acc.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      warnings.push(`Bỏ qua dòng có email không hợp lệ: "${email || "(trống)"}".`);
      continue;
    }

    const normalizedEmail = email.toLowerCase();
    const prev = previousByEmail.get(normalizedEmail);
    const status = normalizeSheetAccountStatus(acc.status);
    const recordedOn = normalizeSheetDate(acc.recordedOn) ?? prev?.recordedOn ?? today;
    const purchasedOn = normalizeSheetDate(acc.purchasedOn) ?? prev?.purchasedOn ?? null;

    const rawPassword = typeof acc.password === "string" && acc.password.length <= 1024 && !/[\u0000-\u001f]/.test(acc.password)
      ? acc.password.trim()
      : "";
    const rawTotp = typeof acc.totp === "string" && acc.totp.length <= 2048 && !/[\u0000-\u001f]/.test(acc.totp)
      ? acc.totp.trim()
      : "";

    let passwordEncrypted: SerializedSecret | null = prev?.passwordEncrypted ?? null;
    if (rawPassword) {
      passwordEncrypted = serializeSecret(encryptServerSecret(rawPassword));
    }

    let totpEncrypted: SerializedSecret | null = prev?.totpEncrypted ?? null;
    let totpInvalid = false;
    if (rawTotp) {
      try {
        const parsed = parseTotpInput(rawTotp);
        totpEncrypted = serializeSecret(encryptTotpSecret(parsed.secretBase32));
      } catch {
        totpInvalid = true;
        warnings.push(`Acc ${email}: mã 2FA chưa đúng định dạng.`);
      }
    }

    const grants: StagedGrantRecord[] = [];
    for (const grant of acc.grants) {
      const normalizedPhone = normalizeSheetPhone(grant.phone) ?? normalizeSheetPhone(grant.customerName);
      const customerName = cleanCustomerName(grant.customerName, normalizedPhone);
      if (!normalizedPhone && !customerName) continue;

      totalGrantRows += 1;
      if (normalizedPhone) rowsWithPhone += 1;
      else rowsWithoutPhone += 1;

      grants.push({
        customerName,
        rawPhone: typeof grant.phone === "string" ? grant.phone.trim() || null : null,
        normalizedPhone,
        startsOn: normalizeSheetDate(grant.startsOn),
        endsOn: normalizeSheetDate(grant.endsOn),
      });
    }

    stagedAccounts.push({
      email,
      normalizedEmail,
      accountType: "ACC SHARE",
      status,
      recordedOn,
      purchasedOn,
      passwordEncrypted,
      totpEncrypted,
      totpInvalid,
      grants,
    });
  }

  const snapshot: StagedSnapshot = {
    version: 1,
    sheetName: payload.sheetName || "GPT PLUS",
    syncedAt,
    lastAppliedAt: previous?.lastAppliedAt ?? null,
    accountsIgnoredNonShare,
    warnings: warnings.slice(0, 50),
    accounts: stagedAccounts,
  };

  await withTransaction(async (tx) => {
    await tx`
      insert into private.settings (key, value, description)
      values (${GOOGLE_SHEET_STAGING_KEY}, ${tx.json(snapshot as never)}, 'Isolated staging snapshot from Google Sheets ACC SHARE sync')
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
    await writeAuditLog({
      eventType: "GOOGLE_SHEET_OTP_STAGED",
      actorType: "SYSTEM",
      outcome: "SUCCESS",
      ip: meta?.ip,
      userAgent: meta?.userAgent,
      entityType: "SETTING",
      entityId: GOOGLE_SHEET_STAGING_KEY,
      metadata: {
        sheetName: snapshot.sheetName,
        accountsStaged: stagedAccounts.length,
        accountsIgnoredNonShare,
        totalGrantRows,
        rowsWithPhone,
        rowsWithoutPhone,
        warningCount: warnings.length,
      },
      sql: tx,
    });
  });

  return {
    sheetName: snapshot.sheetName,
    syncedAt,
    accountsStaged: stagedAccounts.length,
    accountsIgnoredNonShare,
    totalGrantRows,
    rowsWithPhone,
    rowsWithoutPhone,
    warnings: snapshot.warnings,
  };
}

/**
 * Builds the admin-safe preview of the isolated Google Sheet staging snapshot,
 * cross-checked live against private.customers and otp.accounts without exposing secrets.
 */
export async function getGoogleSheetStagingView(): Promise<GoogleSheetStagingView> {
  const now = Date.now();
  const snapshot = await loadRawSnapshot();
  if (!snapshot) {
    return {
      hasData: false,
      sheetName: null,
      syncedAt: null,
      lastAppliedAt: null,
      accountsIgnoredNonShare: 0,
      warnings: [],
      counts: {
        accounts: 0,
        newAccounts: 0,
        totalGrants: 0,
        matchedGrants: 0,
        noPhoneGrants: 0,
        notRegisteredGrants: 0,
        unapprovedGrants: 0,
      },
      accounts: [],
      now,
    };
  }

  const [liveAccounts, liveCustomers, liveGrants] = await Promise.all([
    withDatabaseReadRetry((sql) => sql<{ id: string; normalized_email: string }[]>`
      select id, normalized_email from otp.accounts
    `),
    withDatabaseReadRetry((sql) => sql<{
      id: string;
      name: string | null;
      phone: string | null;
      contact: string | null;
      approval_status: string;
      is_active: boolean;
    }[]>`
      select id, name, phone, contact, approval_status, is_active
      from private.customers
      where password_hash is not null
    `),
    withDatabaseReadRetry((sql) => sql<{ account_id: string; customer_id: string }[]>`
      select account_id, customer_id
      from private.otp_access_grants
      where status = 'ACTIVE'
    `).catch(() => []),
  ]);

  const liveAccountIdByEmail = new Map(liveAccounts.map((a) => [a.normalized_email, a.id]));
  const customerByPhone = new Map<string, (typeof liveCustomers)[number]>();
  for (const c of liveCustomers) {
    const p1 = c.phone ? normalizePhone(c.phone) : null;
    const p2 = c.contact ? normalizePhone(c.contact) : null;
    if (p1) customerByPhone.set(p1, c);
    if (p2 && !customerByPhone.has(p2)) customerByPhone.set(p2, c);
  }
  const liveGrantPairs = new Set(liveGrants.map((g) => `${g.account_id}:${g.customer_id}`));

  let newAccounts = 0;
  let totalGrants = 0;
  let matchedGrants = 0;
  let noPhoneGrants = 0;
  let notRegisteredGrants = 0;
  let unapprovedGrants = 0;

  const accountsView: StagedAccountView[] = snapshot.accounts.map((acc) => {
    const liveAccountId = liveAccountIdByEmail.get(acc.normalizedEmail) ?? null;
    if (!liveAccountId) newAccounts += 1;

    const grantsView: StagedGrantView[] = acc.grants.map((grant) => {
      totalGrants += 1;
      const phone = grant.normalizedPhone;
      if (!phone) {
        noPhoneGrants += 1;
        return {
          customerName: grant.customerName,
          phone: null,
          startsOn: grant.startsOn,
          endsOn: grant.endsOn,
          matchStatus: "NO_PHONE",
          matchedCustomerId: null,
          matchedCustomerName: null,
          alreadyGrantedLive: false,
        };
      }

      const startIso = grant.startsOn ? sheetInstant(grant.startsOn, false) : null;
      const endIso = grant.endsOn ? sheetInstant(grant.endsOn, true) : null;
      const validDates = Boolean(startIso && endIso && Date.parse(startIso) < Date.parse(endIso));

      const customer = customerByPhone.get(phone);
      if (!customer) {
        notRegisteredGrants += 1;
        return {
          customerName: grant.customerName,
          phone,
          startsOn: grant.startsOn,
          endsOn: grant.endsOn,
          matchStatus: "NOT_REGISTERED",
          matchedCustomerId: null,
          matchedCustomerName: null,
          alreadyGrantedLive: false,
        };
      }

      if (customer.approval_status !== "APPROVED" || !customer.is_active) {
        unapprovedGrants += 1;
        return {
          customerName: grant.customerName,
          phone,
          startsOn: grant.startsOn,
          endsOn: grant.endsOn,
          matchStatus: "UNAPPROVED",
          matchedCustomerId: customer.id,
          matchedCustomerName: customer.name,
          alreadyGrantedLive: false,
        };
      }

      if (!validDates) {
        return {
          customerName: grant.customerName,
          phone,
          startsOn: grant.startsOn,
          endsOn: grant.endsOn,
          matchStatus: "INVALID_DATE",
          matchedCustomerId: customer.id,
          matchedCustomerName: customer.name,
          alreadyGrantedLive: Boolean(liveAccountId && liveGrantPairs.has(`${liveAccountId}:${customer.id}`)),
        };
      }

      matchedGrants += 1;
      return {
        customerName: grant.customerName,
        phone,
        startsOn: grant.startsOn,
        endsOn: grant.endsOn,
        matchStatus: "MATCHED",
        matchedCustomerId: customer.id,
        matchedCustomerName: customer.name,
        alreadyGrantedLive: Boolean(liveAccountId && liveGrantPairs.has(`${liveAccountId}:${customer.id}`)),
      };
    });

    return {
      email: acc.email,
      status: acc.status,
      recordedOn: acc.recordedOn,
      purchasedOn: acc.purchasedOn,
      hasPassword: Boolean(acc.passwordEncrypted),
      hasTotp: Boolean(acc.totpEncrypted),
      totpInvalid: Boolean(acc.totpInvalid),
      existsInLive: Boolean(liveAccountId),
      grants: grantsView,
    };
  });

  return {
    hasData: true,
    sheetName: snapshot.sheetName,
    syncedAt: snapshot.syncedAt,
    lastAppliedAt: snapshot.lastAppliedAt,
    accountsIgnoredNonShare: snapshot.accountsIgnoredNonShare,
    warnings: snapshot.warnings,
    counts: {
      accounts: accountsView.length,
      newAccounts,
      totalGrants,
      matchedGrants,
      noPhoneGrants,
      notRegisteredGrants,
      unapprovedGrants,
    },
    accounts: accountsView,
    now,
  };
}

export async function revealGoogleSheetStagingSecret(
  email: string,
  field: "password" | "totp",
): Promise<string> {
  const snapshot = await loadRawSnapshot();
  if (!snapshot) throw new GoogleSheetSyncInputError("Chưa có dữ liệu đồng bộ.");
  const target = email.trim().toLowerCase();
  const acc = snapshot.accounts.find((item) => item.normalizedEmail === target);
  if (!acc) throw new GoogleSheetSyncInputError("Không tìm thấy tài khoản trong bản đồng bộ.");
  if (field === "password") {
    return acc.passwordEncrypted
      ? decryptServerSecret(deserializeSecret(acc.passwordEncrypted))
      : "";
  }
  return acc.totpEncrypted
    ? decryptTotpSecret(deserializeSecret(acc.totpEncrypted))
    : "";
}

/**
 * Applies either one selected staged account or all staged accounts into live
 * otp.accounts / private.otp_sheet_accounts / private.otp_access_grants.
 */
export async function applyGoogleSheetStagingToLive(options: {
  accountEmail?: string | null;
  revokeMissingGrants?: boolean;
  actorId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<GoogleSheetSyncSummary> {
  const snapshot = await loadRawSnapshot();
  if (!snapshot || snapshot.accounts.length === 0) {
    throw new GoogleSheetSyncInputError("Chưa có dữ liệu đồng bộ từ Google Sheets để áp dụng.");
  }

  const targetEmail = options.accountEmail?.trim().toLowerCase() || null;
  const selected = targetEmail
    ? snapshot.accounts.filter((acc) => acc.normalizedEmail === targetEmail)
    : snapshot.accounts;

  if (selected.length === 0) {
    throw new GoogleSheetSyncInputError("Không tìm thấy tài khoản cần áp dụng trong bản đồng bộ.");
  }

  const accountsInput: GoogleSheetAccountInput[] = selected.map((acc) => {
    let password: string | null = null;
    let totp: string | null = null;
    if (acc.passwordEncrypted) {
      try {
        password = decryptServerSecret(deserializeSecret(acc.passwordEncrypted));
      } catch {
        password = null;
      }
    }
    if (acc.totpEncrypted) {
      try {
        totp = decryptTotpSecret(deserializeSecret(acc.totpEncrypted));
      } catch {
        totp = null;
      }
    }
    return {
      email: acc.email,
      password,
      totp,
      accountType: "ACC SHARE",
      status: acc.status,
      recordedOn: acc.recordedOn,
      purchasedOn: acc.purchasedOn,
      grants: acc.grants.map((g) => ({
        customerName: g.customerName,
        phone: g.normalizedPhone ?? g.rawPhone,
        startsOn: g.startsOn,
        endsOn: g.endsOn,
      })),
    };
  });

  const summary = await syncGoogleSheetOtpAccounts(
    {
      sheetName: snapshot.sheetName,
      revokeMissingGrants: options.revokeMissingGrants === true,
      accounts: accountsInput,
    },
    { actorId: options.actorId, ip: options.ip, userAgent: options.userAgent },
  );

  // Record lastAppliedAt on the staging snapshot
  const updatedSnapshot: StagedSnapshot = {
    ...snapshot,
    lastAppliedAt: new Date().toISOString(),
  };
  await database()`
    update private.settings
    set value = ${database().json(updatedSnapshot as never)}, updated_at = now()
    where key = ${GOOGLE_SHEET_STAGING_KEY}
  `.catch(() => undefined);

  return summary;
}

export async function syncGoogleSheetOtpAccounts(
  payload: GoogleSheetSyncPayload,
  meta?: { actorId?: string | null; ip?: string | null; userAgent?: string | null },
): Promise<GoogleSheetSyncSummary> {
  const summary: GoogleSheetSyncSummary = {
    accountsReceived: payload.accounts.length,
    accountsIgnoredNonShare: 0,
    accountsCreated: 0,
    accountsUpdated: 0,
    grantsSynced: 0,
    grantsRevoked: 0,
    skippedNoPhone: 0,
    unmatchedCustomers: [],
    unapprovedCustomers: [],
    warnings: [],
  };

  const today = sheetDate(new Date().toISOString());

  for (const acc of payload.accounts) {
    if (!isAccShareType(acc.accountType)) {
      summary.accountsIgnoredNonShare += 1;
      continue;
    }

    const email = acc.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      summary.warnings.push(`Bỏ qua dòng có email không hợp lệ: "${email || "(trống)"}".`);
      continue;
    }

    const normalizedEmail = email.toLowerCase();
    const accountStatus = normalizeSheetAccountStatus(acc.status);
    const recordedOn = normalizeSheetDate(acc.recordedOn) ?? today;
    const purchasedOn = normalizeSheetDate(acc.purchasedOn);
    const rawPassword = typeof acc.password === "string" && acc.password.length <= 1024 && !/[\u0000-\u001f]/.test(acc.password)
      ? acc.password.trim()
      : "";
    const rawTotp = typeof acc.totp === "string" && acc.totp.length <= 2048 && !/[\u0000-\u001f]/.test(acc.totp)
      ? acc.totp.trim()
      : "";

    let parsedTotp: ReturnType<typeof parseTotpInput> | null = null;
    if (rawTotp) {
      try {
        parsedTotp = parseTotpInput(rawTotp);
      } catch {
        summary.warnings.push(`Acc ${email}: mã 2FA không hợp lệ, giữ nguyên 2FA cũ (nếu có).`);
      }
    }

    const encryptedTotp = parsedTotp ? encryptTotpSecret(parsedTotp.secretBase32) : null;
    const encryptedPassword = rawPassword ? encryptServerSecret(rawPassword) : null;

    await withTransaction(async (tx) => {
      const [existing] = await tx<{ id: string; max_users: number }[]>`
        select id, max_users from otp.accounts
        where normalized_email = ${normalizedEmail}
        for update
      `;

      let accountId: string;
      const desiredCapacity = Math.max(6, acc.grants.length);

      if (existing) {
        accountId = existing.id;
        await tx`
          update otp.accounts
          set email = ${email},
              status = ${accountStatus},
              max_users = greatest(max_users, ${desiredCapacity}),
              updated_at = now()
          where id = ${accountId}
        `;
        summary.accountsUpdated += 1;
      } else {
        if (!encryptedTotp || !parsedTotp) {
          summary.warnings.push(`Acc mới ${email}: chưa có mã 2FA hợp lệ nên chưa thể tạo mới.`);
          return;
        }
        const [inserted] = await tx<{ id: string }[]>`
          insert into otp.accounts (
            email, normalized_email, status, max_users,
            totp_secret_ciphertext, totp_secret_iv, totp_secret_auth_tag, totp_key_version,
            totp_algorithm, totp_digits, totp_period
          ) values (
            ${email}, ${normalizedEmail}, ${accountStatus}, ${desiredCapacity},
            ${encryptedTotp.ciphertext}, ${encryptedTotp.iv}, ${encryptedTotp.authTag}, ${encryptedTotp.keyVersion},
            ${parsedTotp.algorithm}, ${parsedTotp.digits}, ${parsedTotp.period}
          )
          returning id
        `;
        accountId = inserted.id;
        summary.accountsCreated += 1;
      }

      if (existing && encryptedTotp && parsedTotp) {
        await tx`
          update otp.accounts
          set totp_secret_ciphertext = ${encryptedTotp.ciphertext},
              totp_secret_iv = ${encryptedTotp.iv},
              totp_secret_auth_tag = ${encryptedTotp.authTag},
              totp_key_version = ${encryptedTotp.keyVersion},
              totp_algorithm = ${parsedTotp.algorithm},
              totp_digits = ${parsedTotp.digits},
              totp_period = ${parsedTotp.period},
              updated_at = now()
          where id = ${accountId}
        `;
      }

      await tx`
        insert into private.otp_sheet_accounts (account_id, account_type, recorded_on, purchased_on)
        values (${accountId}, 'ACC SHARE', ${recordedOn}::date, ${purchasedOn}::date)
        on conflict (account_id) do update
          set account_type = 'ACC SHARE',
              recorded_on = excluded.recorded_on,
              purchased_on = coalesce(excluded.purchased_on, private.otp_sheet_accounts.purchased_on)
      `;

      if (encryptedPassword) {
        await tx`
          update private.otp_sheet_accounts
          set password_ciphertext = ${encryptedPassword.ciphertext},
              password_iv = ${encryptedPassword.iv},
              password_auth_tag = ${encryptedPassword.authTag},
              password_key_version = ${encryptedPassword.keyVersion}
          where account_id = ${accountId}
        `;
      }

      const matchedCustomerIds = new Set<string>();
      let accountHasUnresolvedRows = false;

      for (const grant of acc.grants) {
        const phone = normalizeSheetPhone(grant.phone) ?? normalizeSheetPhone(grant.customerName);
        const nameFromSheet = cleanCustomerName(grant.customerName, phone);

        if (!phone && !nameFromSheet) continue;

        if (!phone) {
          summary.skippedNoPhone += 1;
          accountHasUnresolvedRows = true;
          continue;
        }

        const startsOn = normalizeSheetDate(grant.startsOn);
        const endsOn = normalizeSheetDate(grant.endsOn);
        const startIso = startsOn ? sheetInstant(startsOn, false) : null;
        const endIso = endsOn ? sheetInstant(endsOn, true) : null;

        if (!startIso || !endIso || Date.parse(startIso) >= Date.parse(endIso)) {
          accountHasUnresolvedRows = true;
          summary.warnings.push(`Acc ${email} · ${phone}: ngày bắt đầu/hết hạn chưa hợp lệ.`);
          continue;
        }

        const [customer] = await tx<{
          id: string;
          name: string | null;
          phone: string | null;
          approval_status: string;
          is_active: boolean;
        }[]>`
          select id, name, phone, approval_status, is_active
          from private.customers
          where phone = ${phone} or contact = ${phone}
          limit 1
        `;

        if (!customer) {
          accountHasUnresolvedRows = true;
          summary.unmatchedCustomers.push({ email, phone, customerName: nameFromSheet });
          continue;
        }

        if (customer.approval_status !== "APPROVED" || !customer.is_active) {
          accountHasUnresolvedRows = true;
          summary.unapprovedCustomers.push({
            email,
            phone,
            customerName: nameFromSheet ?? customer.name,
            status: !customer.is_active ? "SUSPENDED" : customer.approval_status,
          });
          continue;
        }

        if (nameFromSheet && (!customer.name?.trim() || customer.name.trim() === phone)) {
          await tx`
            update private.customers
            set name = ${nameFromSheet}, updated_at = now()
            where id = ${customer.id}
          `;
        }

        await tx`
          insert into private.otp_access_grants (account_id, customer_id, status, assigned_at, expires_at, revoked_at)
          values (${accountId}, ${customer.id}, 'ACTIVE', ${startIso}, ${endIso}, null)
          on conflict (customer_id, account_id) do update
            set status = 'ACTIVE',
                assigned_at = excluded.assigned_at,
                expires_at = excluded.expires_at,
                revoked_at = null
        `;

        matchedCustomerIds.add(customer.id);
        summary.grantsSynced += 1;
      }

      if (payload.revokeMissingGrants && !accountHasUnresolvedRows) {
        const keepIds = Array.from(matchedCustomerIds);
        const revoked = keepIds.length > 0
          ? await tx<{ id: string }[]>`
              update private.otp_access_grants
              set status = 'REVOKED', revoked_at = now()
              where account_id = ${accountId}
                and status = 'ACTIVE'
                and customer_id not in ${tx(keepIds)}
              returning id
            `
          : await tx<{ id: string }[]>`
              update private.otp_access_grants
              set status = 'REVOKED', revoked_at = now()
              where account_id = ${accountId}
                and status = 'ACTIVE'
              returning id
            `;
        summary.grantsRevoked += revoked.length;
      }
    });
  }

  await writeAuditLog({
    eventType: "GOOGLE_SHEET_OTP_APPLIED",
    actorType: meta?.actorId ? "ADMIN" : "SYSTEM",
    actorId: meta?.actorId,
    outcome: "SUCCESS",
    ip: meta?.ip,
    userAgent: meta?.userAgent,
    entityType: "SETTING",
    entityId: GOOGLE_SHEET_STAGING_KEY,
    metadata: {
      sheetName: payload.sheetName,
      revokeMissingGrants: Boolean(payload.revokeMissingGrants),
      accountsCreated: summary.accountsCreated,
      accountsUpdated: summary.accountsUpdated,
      accountsIgnoredNonShare: summary.accountsIgnoredNonShare,
      grantsSynced: summary.grantsSynced,
      grantsRevoked: summary.grantsRevoked,
      skippedNoPhone: summary.skippedNoPhone,
      unmatchedCount: summary.unmatchedCustomers.length,
      unapprovedCount: summary.unapprovedCustomers.length,
      warningCount: summary.warnings.length,
    },
  }).catch(() => undefined);

  return summary;
}
