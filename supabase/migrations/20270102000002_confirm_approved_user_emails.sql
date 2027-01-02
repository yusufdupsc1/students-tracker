-- Backfill: confirm auth.users.email_confirmed_at for all already-approved
-- public.profiles accounts so users approved by Central/School Admin can sign
-- in immediately on any new device without hitting email_not_confirmed.
-- Also auto-confirms auth.users whenever master_manage_user approves a user.

update auth.users as u
set
  email_confirmed_at = coalesce(u.email_confirmed_at, now()),
  updated_at = now()
from public.profiles as p
where p.id = u.id
  and p.approved = true
  and u.email_confirmed_at is null;
