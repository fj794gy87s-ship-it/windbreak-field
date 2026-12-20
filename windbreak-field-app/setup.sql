-- Windbreak Field: run once in Supabase > SQL Editor > New query > Run
create table if not exists public.docs (
  collection text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
alter table public.docs enable row level security;
-- Only signed-in team members (people you add under Authentication > Users) can see or change anything.
create policy "team reads"   on public.docs for select to authenticated using (true);
create policy "team adds"    on public.docs for insert to authenticated with check (true);
create policy "team edits"   on public.docs for update to authenticated using (true) with check (true);
create policy "team deletes" on public.docs for delete to authenticated using (true);
-- Live updates between phones
alter publication supabase_realtime add table public.docs;
