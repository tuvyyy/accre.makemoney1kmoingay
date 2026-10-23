begin;

alter table private.telegram_checkouts
  add column if not exists recipient_email text,
  add column if not exists awaiting_email boolean not null default false;

alter table private.telegram_checkouts
  add constraint telegram_checkout_email_length
    check (recipient_email is null or char_length(recipient_email) between 3 and 100),
  add constraint telegram_checkout_email_prompt_state
    check (not awaiting_email or status = 'PENDING');

create unique index telegram_checkout_one_email_prompt_idx
  on private.telegram_checkouts(telegram_user_id, chat_id)
  where awaiting_email;

comment on column private.telegram_checkouts.recipient_email is
  'Recipient email entered in private chat for EMAIL checkout products; not a Telegram identity.';

commit;
