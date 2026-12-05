-- =====================================================================
-- Lista colaborativa da Ceia de Natal: estrutura do banco (Supabase)
-- Rode tudo de uma vez no SQL Editor do Supabase.
--
-- Ninguém faz login. Cada aparelho gera um ID anônimo (guardado no
-- localStorage) e o envia no cabeçalho HTTP "x-device-id". O banco guarda
-- só o HASH (sha256) desse ID em signups.device_id. Assim todo mundo pode
-- ler a lista sem conseguir se passar por outra pessoa.
-- O organizador envia o token secreto no cabeçalho "x-admin-token".
-- =====================================================================

-- ---------- Funções auxiliares ---------------------------------------
create or replace function public.req_header(h text)
returns text language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::json ->> h
$$;

-- hash do ID anônimo que veio no cabeçalho da requisição
create or replace function public.meu_device_hash()
returns text language sql stable as $$
  select encode(sha256(convert_to(public.req_header('x-device-id'), 'UTF8')), 'hex')
$$;

-- ---------- Tabelas ----------------------------------------------------
create table if not exists public.items (
  id             bigint generated always as identity primary key,
  categoria      text    not null,
  nome           text    not null check (char_length(btrim(nome)) between 1 and 80),
  permite_varios boolean not null default false,
  ordem          int     not null default 0,
  criado_por     text    -- hash do aparelho, só para itens da seção "Outro"
);

create table if not exists public.signups (
  id         bigint generated always as identity primary key,
  item_id    bigint      not null references public.items(id) on delete cascade,
  nome       text        not null check (char_length(btrim(nome)) between 1 and 40),
  observacao text        check (observacao is null or char_length(observacao) <= 80),
  device_id  text        not null,           -- sha256 do ID anônimo do aparelho
  criado_em  timestamptz not null default now(),
  unico      boolean     not null default false -- preenchido pelo gatilho
);

-- Item de escolha única: no máximo UMA assinatura. O índice único garante
-- que, se duas pessoas tocarem ao mesmo tempo, só a primeira entra.
create unique index if not exists signups_item_unico
  on public.signups (item_id) where unico;

create table if not exists public.event_info (
  id            int primary key default 1 check (id = 1),
  data          text not null default '',
  horario       text not null default '',
  endereco      text not null default '',
  atualizado_em timestamptz not null default now()
);

-- Token do organizador: sem nenhuma política = ninguém lê pela API.
create table if not exists public.admin_secret (
  token text primary key
);

-- ---------- Funções que dependem das tabelas ----------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_secret
                 where token = public.req_header('x-admin-token'))
$$;

-- usada pelo site para confirmar que o link de administração é válido
create or replace function public.verificar_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
$$;
grant execute on function public.verificar_admin() to anon, authenticated;

-- Gatilho: o device_id é SEMPRE calculado pelo servidor a partir do
-- cabeçalho (o que o navegador mandar no corpo é ignorado) e a flag
-- "unico" vem do item.
create or replace function public.signups_antes_de_inserir()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_varios boolean;
begin
  new.device_id := public.meu_device_hash();
  if new.device_id is null then
    raise exception 'ID do aparelho ausente' using errcode = '28000';
  end if;
  select permite_varios into v_varios from public.items where id = new.item_id;
  new.unico := not coalesce(v_varios, false);
  new.nome := btrim(new.nome);
  new.observacao := nullif(btrim(coalesce(new.observacao, '')), '');
  new.criado_em := now();
  return new;
end $$;

drop trigger if exists trg_signups_antes on public.signups;
create trigger trg_signups_antes before insert on public.signups
  for each row execute function public.signups_antes_de_inserir();

create or replace function public.signups_antes_de_alterar()
returns trigger language plpgsql as $$
begin
  new.observacao := nullif(btrim(coalesce(new.observacao, '')), '');
  return new;
end $$;

drop trigger if exists trg_signups_alterar on public.signups;
create trigger trg_signups_alterar before update on public.signups
  for each row execute function public.signups_antes_de_alterar();

create or replace function public.items_antes_de_inserir()
returns trigger language plpgsql as $$
begin
  new.criado_por := public.meu_device_hash();
  new.nome := btrim(new.nome);
  return new;
end $$;

drop trigger if exists trg_items_antes on public.items;
create trigger trg_items_antes before insert on public.items
  for each row execute function public.items_antes_de_inserir();

create or replace function public.event_info_antes_de_alterar()
returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;

drop trigger if exists trg_event_info on public.event_info;
create trigger trg_event_info before update on public.event_info
  for each row execute function public.event_info_antes_de_alterar();

-- ---------- Segurança (RLS) --------------------------------------------
alter table public.items        enable row level security;
alter table public.signups      enable row level security;
alter table public.event_info   enable row level security;
alter table public.admin_secret enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.items, public.signups to anon, authenticated;
grant select, update on public.event_info to anon, authenticated;
revoke all on public.admin_secret from anon, authenticated;
revoke update on public.signups, public.items from anon, authenticated;
-- Cada pessoa pode editar SÓ a observação da própria escolha (nome, item e
-- aparelho continuam travados).
grant update (observacao) on public.signups to anon, authenticated;

-- items: todos leem; qualquer um pode criar um item SÓ na seção "Outro";
-- quem criou (ou o organizador) pode apagar o item "Outro".
drop policy if exists items_ler on public.items;
create policy items_ler on public.items for select to anon, authenticated using (true);

drop policy if exists items_outro_inserir on public.items;
create policy items_outro_inserir on public.items for insert to anon, authenticated
  with check (categoria = 'Outro' and permite_varios = false
              and criado_por is not null and criado_por = public.meu_device_hash());

drop policy if exists items_outro_apagar on public.items;
create policy items_outro_apagar on public.items for delete to anon, authenticated
  using (categoria = 'Outro' and (criado_por = public.meu_device_hash() or public.is_admin()));

-- signups: leitura e inserção públicas; remoção só pelo mesmo aparelho
-- ou pelo organizador.
drop policy if exists signups_ler on public.signups;
create policy signups_ler on public.signups for select to anon, authenticated using (true);

drop policy if exists signups_inserir on public.signups;
create policy signups_inserir on public.signups for insert to anon, authenticated
  with check (device_id = public.meu_device_hash());

drop policy if exists signups_apagar on public.signups;
create policy signups_apagar on public.signups for delete to anon, authenticated
  using (device_id = public.meu_device_hash() or public.is_admin());

drop policy if exists signups_editar_obs on public.signups;
create policy signups_editar_obs on public.signups for update to anon, authenticated
  using (device_id = public.meu_device_hash())
  with check (device_id = public.meu_device_hash());

-- event_info: todos leem; só o organizador altera.
drop policy if exists event_ler on public.event_info;
create policy event_ler on public.event_info for select to anon, authenticated using (true);

drop policy if exists event_alterar on public.event_info;
create policy event_alterar on public.event_info for update to anon, authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Tempo real -------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.signups;    exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.items;      exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.event_info; exception when duplicate_object then null; end;
end $$;

-- ---------- Dados iniciais ---------------------------------------------
insert into public.event_info (id, data, horario, endereco)
values (1, 'Quinta-feira, 24 de dezembro', '20h', 'Endereço a definir')
on conflict (id) do nothing;

insert into public.items (categoria, nome, permite_varios, ordem)
select v.categoria, v.nome, v.varios, v.ordem
from (values
  ('Pratos principais','Frango inteiro com batata assado',false,1),
  ('Pratos principais','Chester / tender / pernil',false,2),
  ('Pratos principais','Bacalhau ao forno',false,3),
  ('Pratos principais','Coxa e sobrecoxa assada',false,4),
  ('Pratos principais','Salpicão de frango',false,5),
  ('Pratos principais','Arroz à grega',false,6),
  ('Pratos principais','Farofa natalina',false,7),
  ('Pratos principais','Maionese de batata',false,8),
  ('Pratos principais','Salada tropical',false,9),
  ('Pratos principais','Salame',false,10),
  ('Pratos principais','Torradinhas',false,11),
  ('Pratos principais','Pães',false,12),
  ('Sobremesas','Pavê de chocolate com morango',false,1),
  ('Sobremesas','Pavê de chocolate',false,2),
  ('Sobremesas','Torta de limão',false,3),
  ('Sobremesas','Gelado de abacaxi',false,4),
  ('Sobremesas','Torta de morango',false,5),
  ('Sobremesas','Bombom de uva',false,6),
  ('Sobremesas','Pudim',false,7),
  ('Sobremesas','Manjar',false,8),
  ('Doces de Natal','Rabanada tradicional',false,1),
  ('Doces de Natal','Rabanada recheada',false,2),
  ('Doces de Natal','Chocotone',false,3),
  ('Doces de Natal','Brownie',false,4),
  ('Doces de Natal','Camafeu',false,5),
  ('Doces de Natal','Frutas com chocolate',false,6),
  ('Frutas','Uvas',false,1),
  ('Frutas','Pêssegos',false,2),
  ('Frutas','Ameixas',false,3),
  ('Frutas','Abacaxi',false,4),
  ('Frutas','Melancia',false,5),
  ('Frutas','Frutas secas e castanhas',false,6),
  ('Bebidas','Refrigerantes',true,1),
  ('Bebidas','Sucos',true,2),
  ('Bebidas','Água com gás',true,3),
  ('Bebidas','Espumante',true,4),
  ('Bebidas','Vinho',true,5),
  ('Descartáveis','Guardanapos',true,1),
  ('Descartáveis','Pratos descartáveis',true,2),
  ('Descartáveis','Copos',true,3)
) as v(categoria, nome, varios, ordem)
where not exists (select 1 from public.items);

-- Token do organizador: troque o valor abaixo por um segredo seu.
-- O link de administração fica: https://SEU-SITE/?admin=SEU_TOKEN
-- insert into public.admin_secret (token) values ('TROQUE-POR-UM-SEGREDO');
