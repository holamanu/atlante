-- Atlante: progressi dei giocatori, una riga per account.
-- Da eseguire una volta nel progetto Supabase (SQL Editor > New query > Run).

create table if not exists public.progressi (
  user_id uuid primary key references auth.users (id) on delete cascade,
  dati jsonb not null,
  aggiornato timestamptz not null default now()
);

alter table public.progressi enable row level security;

-- Ognuno legge e scrive solo la propria riga.
create policy "leggo i miei progressi" on public.progressi
  for select using (auth.uid() = user_id);
create policy "creo i miei progressi" on public.progressi
  for insert with check (auth.uid() = user_id);
create policy "aggiorno i miei progressi" on public.progressi
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "cancello i miei progressi" on public.progressi
  for delete using (auth.uid() = user_id);

-- Nei progetti Supabase recenti le tabelle nuove non hanno permessi automatici:
-- gli utenti con accesso (ruolo "authenticated") devono poter leggere e scrivere la propria riga.
grant select, insert, update, delete on public.progressi to authenticated;
