-- Passe do HQverso: pagamento único que libera a leitura. EM TESTE: só existe no ambiente de testes
-- do Asaas, sem dinheiro de verdade, e o banco recusa qualquer outro ambiente.
-- Só acrescenta. Não muda a mensalidade (billing_*, subscriptions), nem as regras da estante.
-- Ninguém perde acesso: toda conta é liberada, a não ser que o administrador ligue a tela de pagamento nela.

create function public.pass_price_cents() returns int language sql immutable set search_path = '' as $$ select 2490 $$;

-- 1) Contas que veem a tela de pagamento -----------------------------------------
create table public.pass_accounts (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 2) Pagamentos. Nome e CPF não ficam aqui: vão direto para o Asaas ---------------
create table public.pass_purchases (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  environment text not null default 'test' check (environment = 'test'),
  method      text not null check (method in ('PIX', 'CREDIT_CARD')),
  price_cents int  not null check (price_cents > 0),
  status      text not null default 'pending' check (status in ('pending', 'paid', 'canceled')),
  customer_id text,
  payment_id  text unique,
  pay_url     text,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);
create index pass_purchases_user_idx on public.pass_purchases (user_id, created_at desc);
-- dois toques em "Pagar" não viram duas cobranças
create unique index pass_purchases_one_pending_idx on public.pass_purchases (user_id) where status = 'pending';

alter table public.pass_accounts enable row level security;
alter table public.pass_purchases enable row level security;
-- nenhuma política: o navegador só chama my_pass()
revoke all on public.pass_accounts, public.pass_purchases from public, anon, authenticated;
grant all on public.pass_accounts, public.pass_purchases to service_role;

-- 3) Quem ainda não pode ler ------------------------------------------------------
create function public.pass_locked(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.pass_accounts a where a.user_id = p_user)
     and not exists (select 1 from public.pass_purchases p where p.user_id = p_user and p.status = 'paid')
$$;

create function public.my_pass()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('locked', public.pass_locked(auth.uid()), 'price_cents', public.pass_price_cents(),
    'pending', (select p.method from public.pass_purchases p where p.user_id = auth.uid() and p.status = 'pending' and p.payment_id is not null))
$$;

-- 4) Administração ----------------------------------------------------------------
create function public.admin_pass(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard(false);
  return jsonb_build_object(
    'on', exists (select 1 from public.pass_accounts a where a.user_id = p_user),
    'last', (select jsonb_build_object('status', p.status, 'method', p.method, 'price_cents', p.price_cents, 'created_at', p.created_at, 'paid_at', p.paid_at)
             from public.pass_purchases p where p.user_id = p_user order by p.created_at desc limit 1));
end $$;

-- Ligar começa do zero: um pagamento de teste anterior deixa de valer.
create function public.admin_set_pass(p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.admin_guard(true);
  if not exists (select 1 from public.accounts where user_id = p_user and app = 'copia')
     and not exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'Conta não encontrada.';
  end if;
  update public.pass_purchases set status = 'canceled' where user_id = p_user and status <> 'canceled';
  if p_on then insert into public.pass_accounts (user_id) values (p_user) on conflict do nothing;
  else delete from public.pass_accounts where user_id = p_user; end if;
  perform public.admin_note(case when p_on then 'passe_ligar' else 'passe_desligar' end, p_user);
end $$;

revoke all on function public.pass_price_cents(), public.pass_locked(uuid), public.my_pass(),
  public.admin_pass(uuid), public.admin_set_pass(uuid, boolean) from public, anon, authenticated;
grant execute on function public.pass_price_cents(), public.pass_locked(uuid) to service_role;
grant execute on function public.my_pass(), public.admin_pass(uuid), public.admin_set_pass(uuid, boolean) to authenticated;
