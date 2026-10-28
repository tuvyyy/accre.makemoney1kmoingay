// Disposable PostgreSQL only. Does not read .env files or contact production.
// node --conditions=react-server --import=tsx scripts/check-otp-schema-repair-local.mjs
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';

const container = `accre-otp-schema-test-${randomBytes(5).toString('hex')}`;
const password = randomBytes(24).toString('hex');
let started = false;
let owner;
function docker(args, options = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true, timeout: 30000, ...options });
  if (result.status !== 0) throw new Error(`Docker ${args[0]} failed`);
  return result.stdout.trim();
}
try {
  docker(['run','--detach','--name',container,'--publish','127.0.0.1::5432',
    '--tmpfs','/var/lib/postgresql/data','--env','POSTGRES_PASSWORD','postgres:17-alpine'],
    { env: { ...process.env, POSTGRES_PASSWORD: password } });
  started = true;
  const binding = docker(['port',container,'5432/tcp']);
  assert.match(binding,/^127\.0\.0\.1:\d+$/);
  owner = postgres(`postgres://postgres:${password}@${binding}/postgres`, { max: 1, onnotice: () => {} });
  let ready = false;
  for (let attempt=0; attempt<40; attempt++) {
    try { await owner`select 1`; ready = true; break; }
    catch { await new Promise(resolve => setTimeout(resolve,250)); }
  }
  assert.ok(ready,'Disposable database ready');
  await owner.unsafe(await readFile(new URL('./fixtures/otp-portal-local.sql',import.meta.url),'utf8'));
  await owner.unsafe(`
    alter table private.customers drop column approval_status,drop column approved_at,
      drop column approved_by,drop column rejected_at;
    alter table private.admin_users add password_hash text,add mfa_enabled boolean,
      add totp_secret_ciphertext bytea;
    insert into private.admin_users(email,role,password_hash,mfa_enabled,totp_secret_ciphertext)
      values('admin@example.test','OWNER','fake-admin-hash',true,decode('abcd','hex'));
    insert into private.customers(name,email,password_hash,is_active) values
      ('Legacy active','active@example.test','fake-customer-hash',true),
      ('Legacy inactive','inactive@example.test','fake-customer-hash',false),
      ('No password','no-password@example.test',null,true);
    insert into otp.accounts(email,normalized_email,totp_secret_ciphertext)
      values('otp@example.test','otp@example.test',decode('1234','hex'));
    create role otp_schema_test_runtime login password '${password}' in role app_runtime;
  `);
  // Override any inherited DB URL before importing application modules.
  process.env.DATABASE_URL = `postgres://otp_schema_test_runtime:${password}@${binding}/postgres`;
  process.env.DATABASE_POOL_SIZE = '1';
  const { hasCustomerApprovalSchema } = await import('../lib/auth/customer-approval-schema.ts');
  const { getPortalAdminData, listPortalAccountOptions, updatePortalGrant } = await import('../lib/otp/portal-service.ts');
  assert.equal(await hasCustomerApprovalSchema(),false);
  await assert.rejects(getPortalAdminData({}),error => error.code==='42703');
  const repair = await readFile(new URL('../docs/repair-otp-portal-production.sql',import.meta.url),'utf8');
  await owner.unsafe(repair);
  assert.equal(await hasCustomerApprovalSchema(),true);
  const initial = await owner`select name,approval_status,is_active from private.customers order by name`;
  assert.deepEqual(initial.map(row=>[row.name,row.approval_status,row.is_active]),[
    ['Legacy active','APPROVED',true],['Legacy inactive','PENDING',false],['No password','PENDING',true],
  ]);
  // Existing decisions must survive subsequent repair runs.
  await owner.unsafe(`
    insert into private.customers(name,email,password_hash,is_active,approval_status) values
      ('Pending','pending@example.test','fake-customer-hash',true,'PENDING'),
      ('Rejected','rejected@example.test','fake-customer-hash',false,'REJECTED');
    insert into private.otp_access_grants(customer_id,account_id,expires_at)
      select c.id,a.id,now()+interval '1 day' from private.customers c cross join otp.accounts a
      where c.email='active@example.test';
    insert into private.customer_sessions(customer_id,token_hash,csrf_token_hash,expires_at,absolute_expires_at)
      select id,'fake-session-hash','fake-csrf-hash',now()+interval '1 day',now()+interval '1 day'
      from private.customers where email='active@example.test';
    insert into private.otp_browser_devices(customer_id,token_hash,label)
      select id,'fake-device-hash','Test browser' from private.customers where email='active@example.test';
    insert into private.otp_session_details(session_id,device_id,browser,os,device_type,user_agent)
      select s.id,d.id,'Chrome','Windows','desktop','Test agent'
      from private.customer_sessions s join private.otp_browser_devices d using(customer_id);
    insert into private.otp_access_events(customer_id,session_id,event_type,outcome)
      select customer_id,id,'WEB_LOGIN','SUCCESS' from private.customer_sessions;
  `);
  const before = await owner`select * from private.customers order by id`;
  await owner.unsafe(repair);
  assert.deepEqual(await owner`select * from private.customers order by id`,before);
  const [customer] = await owner`select id from private.customers where email='active@example.test'`;
  const result = await getPortalAdminData({ customerId: customer.id });
  assert.equal(result.customers.length,1);
  assert.equal(result.grants.length,1);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].device_label,'Test browser');
  const [pending] = await owner`select id from private.customers where email='pending@example.test'`;
  const filtered = await getPortalAdminData({customerId:pending.id});
  assert.equal(filtered.grants.length,0);
  assert.equal(filtered.events.length,0);
  const [admin] = await owner`select password_hash,mfa_enabled,encode(totp_secret_ciphertext,'hex') as secret from private.admin_users`;
  assert.deepEqual(admin,{password_hash:'fake-admin-hash',mfa_enabled:true,secret:'abcd'});
  const [account] = await owner`select encode(totp_secret_ciphertext,'hex') as secret from otp.accounts`;
  assert.equal(account.secret,'1234');
  const [{database}] = await Promise.all([import('../lib/database.ts')]);
  await assert.rejects(database()`update private.otp_access_events set reason='edited'`,/append-only/);
  const secured = await owner`select relrowsecurity from pg_class where oid in (
    'private.otp_access_grants'::regclass,'private.otp_browser_devices'::regclass,
    'private.otp_session_details'::regclass,'private.otp_access_events'::regclass,
    'private.registration_email_challenges'::regclass)`;
  assert.equal(secured.length,5);
  assert.ok(secured.every(row=>row.relrowsecurity));
  // The picker must filter at the database, not just hide inactive UI options.
  await owner.unsafe(`insert into otp.accounts(email,normalized_email,status) values
    ('disabled@example.test','disabled@example.test','DISABLED'),
    ('dead@example.test','dead@example.test','DEAD'),
    ('literal_match@example.test','literal_match@example.test','ACTIVE')`);
  const options = await listPortalAccountOptions();
  assert.deepEqual(options.items.map(item=>item.email),['literal_match@example.test','otp@example.test']);
  assert.deepEqual(Object.keys(options.items[0]).sort(),['email','id','label']);
  assert.equal((await listPortalAccountOptions('OTP@EXAMPLE')).items[0].email,'otp@example.test');
  assert.equal((await listPortalAccountOptions('%')).items.length,0);
  assert.equal((await listPortalAccountOptions('_')).items.length,1);
  await owner`update otp.accounts set status='DISABLED' where email='otp@example.test'`;
  await assert.rejects(updatePortalGrant({customerId:customer.id,email:'otp@example.test',
    expiresAt:new Date(Date.now()+86400000).toISOString()}),/ngừng hoạt động/);
  await owner`insert into otp.accounts(email,normalized_email)
    select 'batch'||n||'@example.test','batch'||n||'@example.test' from generate_series(1,35) n`;
  const capped = await listPortalAccountOptions();
  assert.equal(capped.items.length,30);
  assert.equal(capped.hasMore,true);
  assert.equal((await listPortalAccountOptions('batch35@')).items.length,1);
  console.log('PASS: account picker returns only ACTIVE emails, matches each typed substring literally, caps results, exposes no secrets, and saving rechecks current account status.');
  console.log('PASS: reproduces 42703; repair restores real admin queries under runtime role; rerun preserves decisions, passwords, MFA and OTP ciphertext; audit append-only and RLS enforced.');
} finally {
  if(globalThis.__appSql) await globalThis.__appSql.end({timeout:1}).catch(()=>{});
  if(owner) await owner.end({timeout:1}).catch(()=>{});
  if(started) docker(['rm','-f',container]); // Only this disposable test container.
}
