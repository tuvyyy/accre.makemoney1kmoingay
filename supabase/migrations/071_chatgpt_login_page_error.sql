begin;
alter table otp.chatgpt_monitors drop constraint chatgpt_monitors_error_code_check;
alter table otp.chatgpt_monitors add constraint chatgpt_monitors_error_code_check check (
  error_code in ('VERIFICATION_REQUIRED','LOGIN_FAILED','LOGIN_PAGE_UNAVAILABLE','UNRECOGNIZED_PLAN','ACCOUNT_MISMATCH','TIMEOUT','CHECK_FAILED','KEY_UNAVAILABLE','BROWSER_UNAVAILABLE')
);
commit;
