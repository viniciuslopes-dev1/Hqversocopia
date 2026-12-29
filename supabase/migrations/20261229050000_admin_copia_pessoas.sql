-- Área de administrador da cópia pessoal: criar conta, dar uma senha nova e ver quanto cada pessoa lê.
-- Só funções novas. Nenhuma tabela, política, gatilho ou função existente muda, e o compartilhamento
-- automático da biblioteca continua como está.
-- Publique antes a função "admin": o app só mostra estas opções quando admin_reading existe.

-- Quanto cada conta leu, sem dizer quais HQs.
create function public.admin_reading(p_app text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard(false);
  if p_app is null or p_app not in ('venda', 'copia') then raise exception 'App inválido.'; end if;
  return (select coalesce(jsonb_object_agg(x.user_id, jsonb_build_object('lidas', x.lidas, 'lendo', x.lendo, 'ultima', x.ultima)), '{}')
    from (select p.user_id, count(*) filter (where p.finished) as lidas,
                 count(*) filter (where not p.finished and p.current_page > 0) as lendo, max(p.last_read_at) as ultima
          from public.comic_progress p join public.comics c on c.id = p.comic_id
          where c.app = p_app group by p.user_id) x);
end $$;

-- Libera o e-mail para a cópia. Quem cria a conta em seguida é a função "admin".
create function public.admin_allow_copy(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  perform public.admin_guard(true);
  if exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then
    raise exception 'Já existe uma conta com este e-mail.';
  end if;
  v := public.convidar_para_copia(p_email);
  if v <> 'ok' then raise exception 'Não deu para liberar este e-mail. Confira se foi digitado certo.'; end if;
end $$;

-- Confere se dá para trocar a senha desta conta: só conta comum da cópia, nunca a de um administrador.
create function public.admin_check_password_reset(p_user uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_guard(true);
  if not exists (select 1 from public.accounts where user_id = p_user and app = 'copia' and deleting_at is null) then
    raise exception 'Conta não encontrada.';
  end if;
  if exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'A senha de um administrador só muda em Minha conta.';
  end if;
end $$;

revoke all on function public.admin_reading(text), public.admin_allow_copy(text), public.admin_check_password_reset(uuid) from public, anon, authenticated;
grant execute on function public.admin_reading(text), public.admin_allow_copy(text), public.admin_check_password_reset(uuid) to authenticated;
