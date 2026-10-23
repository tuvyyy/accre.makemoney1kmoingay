import "server-only";
import { randomUUID } from "node:crypto";
import { database, withDatabaseReadRetry, withTransaction, type DatabaseTransaction } from "@/lib/database";
import { decryptServerSecret, decryptTotpSecret, encryptServerSecret, encryptTotpSecret, type EncryptedValue } from "@/lib/security/crypto";
import { parseTotpInput } from "@/lib/otp/totp-service";
import { MonitorInputError, parseCredentialImport } from "./import";
import { isPlanLost } from "./plan-evidence";
import type { CheckResult, MonitorSummary } from "./types";

function encryptedMonitorCredential(accountId: string, email: string, password: string) {
  const credential = encryptServerSecret(JSON.stringify({ accountId, email, password }));
  return { account_id: accountId, credential_ciphertext: credential.ciphertext, credential_iv: credential.iv,
    credential_auth_tag: credential.authTag, credential_key_version: credential.keyVersion };
}

async function upsertMonitorCredentials(tx: DatabaseTransaction, rows: ReturnType<typeof encryptedMonitorCredential>[]) {
  await tx`insert into otp.chatgpt_monitors ${tx(rows)}
    on conflict(account_id) do update set
      credential_ciphertext=excluded.credential_ciphertext,credential_iv=excluded.credential_iv,
      credential_auth_tag=excluded.credential_auth_tag,credential_key_version=excluded.credential_key_version,
      revision=gen_random_uuid(),session_ciphertext=null,session_iv=null,session_auth_tag=null,session_key_version=null,
      enabled=true,status='UNKNOWN',error_code=null,next_check_at=now(),lease_token=null,locked_until=null,updated_at=now()`;
}

export async function saveMonitorPassword(tx: DatabaseTransaction, accountId: string, email: string, password: string) {
  await upsertMonitorCredentials(tx, [encryptedMonitorCredential(accountId, email, password)]);
}

export async function importMonitorCredentials(raw: unknown) {
  const entries = parseCredentialImport(raw).map((entry) => {
    try { return { ...entry, totp: entry.totpInput ? parseTotpInput(entry.totpInput) : null }; }
    catch { throw new MonitorInputError(`Dòng ${entry.row}: mã 2FA không hợp lệ.`); }
  }).sort((a, b) => a.email.localeCompare(b.email));
  return withTransaction(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended('chatgpt-import:'||email,0))
      from (select unnest(${tx.array(entries.map((entry) => entry.email))}::text[]) as email order by email) ordered`;
    const existing = await tx<{ id: string; normalized_email: string }[]>`select id,normalized_email from otp.accounts
      where normalized_email in ${tx(entries.map((entry) => entry.email))} for update`;
    const accountMap = new Map(existing.map((account) => [account.normalized_email, account]));
    const accountsToSave = [];
    const monitorsToSave = [];
    for (const entry of entries) {
      const account = accountMap.get(entry.email) || { id: randomUUID() };
      const isNew = !accountMap.has(entry.email);
      if (isNew && !entry.totp) throw new MonitorInputError(`Dòng ${entry.row}: email chưa có trong danh sách OTP. Thêm 2FA ở cột thứ ba để tạo mới.`);
      if (entry.totp) {
        const encrypted = encryptTotpSecret(entry.totp.secretBase32);
        accountsToSave.push({ id: account.id, email: entry.email, normalized_email: entry.email,
          totp_secret_ciphertext: encrypted.ciphertext, totp_secret_iv: encrypted.iv,totp_secret_auth_tag: encrypted.authTag,
          totp_key_version: encrypted.keyVersion,totp_algorithm: entry.totp.algorithm,totp_digits: entry.totp.digits,totp_period: entry.totp.period,max_users: 6,status: "ACTIVE" });
      }
      monitorsToSave.push(encryptedMonitorCredential(account.id, entry.email, entry.password));
    }
    if (accountsToSave.length) await tx`insert into otp.accounts ${tx(accountsToSave)} on conflict(id) do update set
      totp_secret_ciphertext=excluded.totp_secret_ciphertext,totp_secret_iv=excluded.totp_secret_iv,
      totp_secret_auth_tag=excluded.totp_secret_auth_tag,totp_key_version=excluded.totp_key_version,
      totp_algorithm=excluded.totp_algorithm,totp_digits=excluded.totp_digits,totp_period=excluded.totp_period,updated_at=now()`;
    await upsertMonitorCredentials(tx, monitorsToSave);
    return { imported: entries.length };
  });
}

export async function listMonitorSummaries(ids: string[]) {
  return withDatabaseReadRetry(async (sql) => {
    const items = ids.length ? await sql<MonitorSummary[]>`
      select account_id,enabled,status,last_known_plan,period_end::text,period_kind,last_checked_at::text,
        attempted_at::text,next_check_at::text,lost_plus_at::text,error_code,
        coalesce(locked_until>now(),false) as checking,
        case when period_end is not null then greatest(0,ceil(extract(epoch from (period_end-now()))/86400))::int end as days_until_period_end
      from otp.chatgpt_monitors where account_id in ${sql(ids)}` : [];
    const [worker] = await sql<{ online: boolean; status: string; last_seen_at: string }[]>`
      select (last_seen_at>now()-interval '90 seconds' and status!='STOPPED') as online,status,last_seen_at::text
      from otp.chatgpt_monitor_workers order by last_seen_at desc limit 1`;
    const [counts] = await sql<{ monitored: number; lost: number; needs_attention: number; queued: number }[]>`
      select count(*)::int as monitored,
        count(*) filter(where last_known_plan='FREE' and lost_plus_at is not null)::int as lost,
        count(*) filter(where status in ('AUTH_REQUIRED','ERROR'))::int as needs_attention,
        count(*) filter(where enabled and next_check_at<=now())::int as queued from otp.chatgpt_monitors`;
    return { items, worker: worker || null, counts };
  });
}

export async function queueMonitorChecks() {
  const rows = await database()`update otp.chatgpt_monitors m set next_check_at=now(),updated_at=now()
    from otp.accounts a where a.id=m.account_id and a.status='ACTIVE' and m.enabled
      and (m.locked_until is null or m.locked_until<=now())
      and (m.attempted_at is null or m.attempted_at<now()-interval '5 minutes') returning m.account_id`;
  return rows.length;
}

export async function setMonitorEnabled(accountId: string, enabled: boolean) {
  await database()`update otp.chatgpt_monitors set enabled=${enabled},revision=gen_random_uuid(),
    next_check_at=now(),lease_token=null,locked_until=null,updated_at=now() where account_id=${accountId}`;
}

export async function monitorHeartbeat(id: string, status: "READY" | "BUSY" | "BROWSER_UNAVAILABLE" | "STOPPED") {
  await database()`insert into otp.chatgpt_monitor_workers(id,status) values(${id},${status})
    on conflict(id) do update set last_seen_at=now(),status=excluded.status`;
}

type JobRow = {
  account_id: string; email: string; revision: string; lease_token: string;
  credential_ciphertext: Buffer; credential_iv: Buffer; credential_auth_tag: Buffer; credential_key_version: number;
  session_ciphertext: Buffer | null; session_iv: Buffer; session_auth_tag: Buffer; session_key_version: number;
  totp_secret_ciphertext: Buffer; totp_secret_iv: Buffer; totp_secret_auth_tag: Buffer; totp_key_version: number;
  totp_algorithm: string; totp_digits: number; totp_period: number;
};
export type MonitorJob = {
  accountId: string; revision: string; leaseToken: string; email: string; password: string;
  totp: { secret: string; algorithm: string; digits: number; period: number };
  storageState: unknown;
};

export async function claimMonitorJob(): Promise<MonitorJob | null> {
  const token = randomUUID();
  const [row] = await database()<JobRow[]>`with candidate as (
    select m.account_id from otp.chatgpt_monitors m join otp.accounts a on a.id=m.account_id
    where m.enabled and a.status='ACTIVE' and m.next_check_at<=now() and (m.locked_until is null or m.locked_until<=now())
    order by m.next_check_at,m.account_id for update of m skip locked limit 1
  ), claimed as (
    update otp.chatgpt_monitors m set lease_token=${token},locked_until=now()+interval '3 minutes',attempted_at=now()
    from candidate where m.account_id=candidate.account_id returning m.*
  ) select claimed.*,a.normalized_email as email,a.totp_secret_ciphertext,a.totp_secret_iv,a.totp_secret_auth_tag,
    a.totp_key_version,a.totp_algorithm,a.totp_digits,a.totp_period from claimed join otp.accounts a on a.id=claimed.account_id`;
  return decodeMonitorJob(row);
}

// The owner completes authentication in a dedicated visible browser. The longer
// lease keeps scheduled checks from racing with that explicit handoff.
export async function claimInteractiveMonitorJob(accountId: string): Promise<MonitorJob | null> {
  const token = randomUUID();
  const [row] = await database()<JobRow[]>`update otp.chatgpt_monitors m set
      lease_token=${token},revision=gen_random_uuid(),locked_until=now()+interval '20 minutes',
      attempted_at=now(),next_check_at=now()+interval '20 minutes',enabled=true
    from otp.accounts a where m.account_id=${accountId} and a.id=m.account_id
      and (m.locked_until is null or m.locked_until<=now())
    returning m.*,a.normalized_email as email,a.totp_secret_ciphertext,a.totp_secret_iv,a.totp_secret_auth_tag,
      a.totp_key_version,a.totp_algorithm,a.totp_digits,a.totp_period`;
  return decodeMonitorJob(row);
}

async function decodeMonitorJob(row: JobRow | undefined): Promise<MonitorJob | null> {
  if (!row) return null;
  const reference = { accountId: row.account_id, revision: row.revision, leaseToken: row.lease_token };
  try {
    const secret = JSON.parse(decryptServerSecret({ ciphertext: row.credential_ciphertext, iv: row.credential_iv, authTag: row.credential_auth_tag, keyVersion: row.credential_key_version }));
    if (secret.accountId !== row.account_id || secret.email !== row.email || typeof secret.password !== "string") throw new Error("Credential binding mismatch");
    let storageState: unknown = undefined;
    if (row.session_ciphertext) {
      const session = JSON.parse(decryptServerSecret({ ciphertext: row.session_ciphertext, iv: row.session_iv, authTag: row.session_auth_tag, keyVersion: row.session_key_version }));
      if (session.accountId !== row.account_id) throw new Error("Session binding mismatch");
      storageState = session.storageState;
    }
    return { ...reference, email: row.email, password: secret.password, storageState,
      totp: { secret: decryptTotpSecret({ ciphertext: row.totp_secret_ciphertext,iv: row.totp_secret_iv,authTag: row.totp_secret_auth_tag,keyVersion: row.totp_key_version }),
        algorithm: row.totp_algorithm, digits: row.totp_digits, period: row.totp_period } };
  } catch {
    await finishMonitorJob(reference, { ok: false, error: "KEY_UNAVAILABLE" });
    return null;
  }
}

export async function finishMonitorJob(job: Pick<MonitorJob, "accountId" | "revision" | "leaseToken">, result: CheckResult) {
  return withTransaction(async (tx) => {
    const [current] = await tx<{ last_known_plan: string | null }[]>`select last_known_plan from otp.chatgpt_monitors
      where account_id=${job.accountId} and revision=${job.revision} and lease_token=${job.leaseToken}
        and locked_until>now() and enabled for update`;
    if (!current) return false; // Discard stale results after a password update, pause or lease timeout.
    if (!result.ok) {
      const auth = result.error === "VERIFICATION_REQUIRED" || result.error === "LOGIN_FAILED";
      await tx`update otp.chatgpt_monitors set status=${auth ? "AUTH_REQUIRED" : "ERROR"},error_code=${result.error},
        next_check_at=now()+interval '6 hours',lease_token=null,locked_until=null,updated_at=now() where account_id=${job.accountId}`;
      return true;
    }
    const { observation } = result;
    const lost = isPlanLost(current.last_known_plan, observation.plan);
    const encrypted: EncryptedValue = encryptServerSecret(JSON.stringify({ accountId: job.accountId, storageState: result.storageState }));
    await tx`update otp.chatgpt_monitors set status=${observation.plan},last_known_plan=${observation.plan},
      period_end=${observation.periodEnd},period_kind=${observation.periodKind},last_checked_at=now(),error_code=null,
      lost_plus_at=case when ${lost} then now() when ${observation.plan}!='FREE' then null else lost_plus_at end,
      next_check_at=now()+interval '6 hours',lease_token=null,locked_until=null,updated_at=now(),
      session_ciphertext=${encrypted.ciphertext},session_iv=${encrypted.iv},session_auth_tag=${encrypted.authTag},session_key_version=${encrypted.keyVersion}
      where account_id=${job.accountId}`;
    return true;
  });
}
