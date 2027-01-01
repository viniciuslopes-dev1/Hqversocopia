-- Balões por conta: cada pessoa arruma os balões de uma HQ só para ela.
-- comic_bubbles continua como está: é a detecção (com as correções antigas do dono) que vale
-- para quem não mudou nada. Só acrescenta; nenhuma tabela, linha ou política existente é alterada.
create table public.comic_bubbles_user (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  comic_id   uuid not null references public.comics (id) on delete cascade,
  page       int  not null check (page between 0 and 20000),
  boxes      jsonb not null check (octet_length(boxes::text) <= 300000), -- mesmo formato de comic_bubbles; a maior página hoje tem 73 mil
  updated_at timestamptz not null default now(),
  primary key (user_id, comic_id, page)
);
comment on table public.comic_bubbles_user is 'Balões que cada conta arrumou à mão. Têm preferência sobre comic_bubbles só para a própria conta.';
create index comic_bubbles_user_comic_idx on public.comic_bubbles_user (comic_id);

alter table public.comic_bubbles_user enable row level security;
revoke all on public.comic_bubbles_user from public, anon, authenticated;
grant select, insert, update, delete on public.comic_bubbles_user to authenticated;
grant all on public.comic_bubbles_user to service_role;

create policy "meus baloes: so os proprios" on public.comic_bubbles_user for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- só de HQ que a pessoa enxerga (a busca em comics respeita as políticas de lá)
create policy "meus baloes: so de HQ visivel (cria)" on public.comic_bubbles_user as restrictive for insert to authenticated
  with check (exists (select 1 from public.comics c where c.id = comic_id));
create policy "meus baloes: so de HQ visivel (altera)" on public.comic_bubbles_user as restrictive for update to authenticated
  using (true) with check (exists (select 1 from public.comics c where c.id = comic_id));
-- conta bloqueada lê e apaga o que é seu, mas não grava
create policy "meus baloes: bloqueado nao cria" on public.comic_bubbles_user as restrictive for insert to authenticated
  with check (not (select public.account_blocked()));
create policy "meus baloes: bloqueado nao altera" on public.comic_bubbles_user as restrictive for update to authenticated
  using (not (select public.account_blocked()));
