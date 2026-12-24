-- Vane: one-time setup. In Supabase, open SQL Editor, New query, paste all of this, press Run.
-- It only adds new tables. Nothing in your other apps' tables is changed. Running it twice is safe.

create table if not exists public.vane_docs (
  kind text not null,
  id text not null,
  data jsonb not null,
  rev integer not null default 1,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (kind, id)
);
create index if not exists vane_docs_updated on public.vane_docs (updated_at, id);
create table if not exists public.vane_photos (
  id text primary key,
  job text not null default '',
  img text not null,
  created_at timestamptz not null default now()
);

-- The database counts versions itself, so two phones can never silently overwrite each other.
create or replace function public.vane_stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.rev := 1; else new.rev := old.rev + 1; new.kind := old.kind; new.id := old.id; end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists vane_stamp on public.vane_docs;
create trigger vane_stamp before insert or update on public.vane_docs for each row execute function public.vane_stamp();

-- Who is asking? Matches the signed-in email to the team list.
-- Until an owner's email in the app matches a real sign-in, someone who signs in with an email that isn't on the list
-- counts as the owner, so nobody gets locked out while you set things up. After that, only people on the team list get in.
create or replace function public.vane_me() returns table (tid text, role text) language sql stable security definer set search_path = '' as $$
  with everyone as (
    select d.id, d.data->>'role' as role, lower(trim(d.data->>'email')) as email,
      coalesce(d.data->>'deleted', '') <> 'true' and coalesce(d.data->>'active', '') <> 'false' as works_here
    from public.vane_docs d where d.kind = 'team' and coalesce(trim(d.data->>'email'), '') <> ''
  ), asking as (
    select lower(coalesce(auth.jwt()->>'email', '')) as email
  ), door as (
    select exists (select 1 from everyone t join auth.users u on lower(u.email) = t.email where t.works_here and t.role = 'Owner')
        or (exists (select 1 from everyone t where t.works_here and t.role = 'Owner') and exists (select 1 from everyone t, asking a where t.email = a.email)) as locked
  ), mine as (
    select t.id, t.role from everyone t, asking a where t.works_here and t.email = a.email order by array_position(array['Owner', 'Office'], t.role) nulls last limit 1
  )
  select m.id, m.role from mine m, door d where d.locked
  union all
  select '', 'Owner' from door d where not d.locked and auth.uid() is not null
$$;
create or replace function public.vane_role() returns text language sql stable security definer set search_path = '' as $$ select m.role from public.vane_me() m limit 1 $$;
create or replace function public.vane_tid() returns text language sql stable security definer set search_path = '' as $$ select m.tid from public.vane_me() m limit 1 $$;
revoke all on function public.vane_me(), public.vane_role(), public.vane_tid() from public, anon;
grant execute on function public.vane_me(), public.vane_role(), public.vane_tid() to authenticated;

-- Only an owner can change an owner, or make someone one. And the last owner who can sign in can't be removed by accident,
-- because that would leave the shop's door open.
create or replace function public.vane_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  was_owner boolean := tg_op = 'UPDATE' and old.kind = 'team' and coalesce(old.data->>'role', '') = 'Owner';
  can_enter boolean;
begin
  if tg_op = 'UPDATE' then new.kind := old.kind; new.id := old.id; end if;
  if new.kind <> 'team' or auth.uid() is null then return new; end if; -- the SQL Editor can always fix things
  if (was_owner or coalesce(new.data->>'role', '') = 'Owner') and public.vane_role() is distinct from 'Owner' then
    raise exception 'Only an owner can change an owner.';
  end if;
  if was_owner then
    select exists (
      select 1 from (
        select d.data from public.vane_docs d where d.kind = 'team' and d.id <> new.id union all select new.data
      ) t join auth.users u on lower(u.email) = lower(trim(t.data->>'email'))
      where t.data->>'role' = 'Owner' and coalesce(t.data->>'deleted', '') <> 'true' and coalesce(t.data->>'active', '') <> 'false'
    ) into can_enter;
    if not can_enter and exists (
      select 1 from public.vane_docs d join auth.users u on lower(u.email) = lower(trim(d.data->>'email'))
      where d.kind = 'team' and d.data->>'role' = 'Owner' and coalesce(d.data->>'deleted', '') <> 'true' and coalesce(d.data->>'active', '') <> 'false'
    ) then
      raise exception 'That would leave no owner who can sign in. Create the new sign-in in Supabase first.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.vane_guard() from public, anon, authenticated;
drop trigger if exists vane_guard on public.vane_docs;
create trigger vane_guard before insert or update on public.vane_docs for each row execute function public.vane_guard();

alter table public.vane_docs enable row level security;
alter table public.vane_photos enable row level security;
revoke all on public.vane_docs, public.vane_photos from anon, authenticated;
grant select, insert, update on public.vane_docs to authenticated;
grant select, insert, update, delete on public.vane_photos to authenticated;

-- Owners and office see everything. Techs and helpers can't see pay, payroll, or bills that aren't for a job.
drop policy if exists vane_read on public.vane_docs;
create policy vane_read on public.vane_docs for select to authenticated using (
  (select public.vane_role()) in ('Owner', 'Office')
  or ((select public.vane_role()) is not null and kind not in ('pay', 'payroll')
      and (kind <> 'expenses' or coalesce(data->>'job', '') <> '' or data->>'by' = (select public.vane_tid())))
);
-- Techs and helpers can't change settings, the team list, prices or pay, and can only change their own hours.
drop policy if exists vane_add on public.vane_docs;
create policy vane_add on public.vane_docs for insert to authenticated with check (
  (select public.vane_role()) in ('Owner', 'Office')
  or ((select public.vane_role()) is not null and kind not in ('settings', 'team', 'items', 'pay', 'payroll')
      and (kind <> 'punches' or data->>'tech' = (select public.vane_tid()))
      and (kind <> 'expenses' or coalesce(data->>'job', '') <> '' or data->>'by' = (select public.vane_tid())))
);
drop policy if exists vane_edit on public.vane_docs;
create policy vane_edit on public.vane_docs for update to authenticated using (
  (select public.vane_role()) in ('Owner', 'Office')
  or ((select public.vane_role()) is not null and kind not in ('settings', 'team', 'items', 'pay', 'payroll')
      and (kind <> 'punches' or data->>'tech' = (select public.vane_tid())))
) with check (
  (select public.vane_role()) in ('Owner', 'Office')
  or ((select public.vane_role()) is not null and kind not in ('settings', 'team', 'items', 'pay', 'payroll')
      and (kind <> 'punches' or data->>'tech' = (select public.vane_tid()))
      and (kind <> 'expenses' or coalesce(data->>'job', '') <> '' or data->>'by' = (select public.vane_tid())))
);
drop policy if exists vane_photo_all on public.vane_photos;
create policy vane_photo_all on public.vane_photos for all to authenticated using ((select public.vane_role()) is not null) with check ((select public.vane_role()) is not null);

-- Live updates between phones
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vane_docs') then
    alter publication supabase_realtime add table public.vane_docs;
  end if;
end $$;
notify pgrst, 'reload schema';
