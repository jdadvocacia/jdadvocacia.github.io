-- ============================================================
-- JD Advocacia · Painel privado · estrutura do banco (Supabase)
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Este arquivo NÃO contém dados. Os dados ficam só no banco.
--
-- Segurança:
--  * Cada linha pertence a quem a criou (coluna "dono").
--  * RLS ligado em todas as tabelas: ninguém lê nada sem login.
--  * Exige verificação em duas etapas (aal2) para ler ou gravar.
-- ============================================================

create extension if not exists pgcrypto;

-- ---------- Tabelas ----------

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  nacionalidade text,
  estado_civil text,
  profissao text,
  cpf_cnpj text,
  rg text,
  endereco text,
  email text,
  telefone text,
  area text,
  origem text,
  primeiro_contato date,
  status text default 'Ativo',
  pasta_drive text,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.processos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  numero text not null,
  cliente_id uuid references public.clientes(id) on delete set null,
  parte_contraria text,
  area text,
  classe text,
  vara text,
  tribunal text,
  sistema text,
  polo text,
  status text default 'Em andamento',
  link text,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.prazos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  processo_id uuid references public.processos(id) on delete set null,
  cliente_id uuid references public.clientes(id) on delete set null,
  providencia text not null,
  data_intimacao date,
  prazo_final date not null,
  status text not null default 'Pendente',
  responsavel text default 'Jade',
  origem text default 'Manual',
  intimacao_id uuid,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Audiências, atendimentos e compromissos ficam juntos (campo "tipo").
create table if not exists public.agenda (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tipo text not null default 'Compromisso',
  titulo text not null,
  inicio timestamptz not null,
  fim timestamptz,
  local_link text,
  cliente_id uuid references public.clientes(id) on delete set null,
  processo_id uuid references public.processos(id) on delete set null,
  status text not null default 'Agendado',
  anotacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.protocolos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data_protocolo date not null default current_date,
  processo_id uuid references public.processos(id) on delete set null,
  peca text not null,
  sistema text,
  recibo text,
  link_comprovante text,
  prazo_id uuid references public.prazos(id) on delete set null,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.honorarios (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  processo_id uuid references public.processos(id) on delete set null,
  descricao text not null,
  parcela text,
  valor numeric(12,2),
  vencimento date,
  pago_em date,
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Intimações do DJEN (futuro: a rotina do computador grava aqui).
create table if not exists public.intimacoes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  djen_id bigint,
  oab text,
  data_disponibilizacao date,
  tribunal text,
  numero_processo text,
  orgao text,
  tipo text,
  texto text,
  link text,
  situacao text not null default 'Nova',
  observacoes text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (dono, djen_id)
);

alter table public.prazos
  drop constraint if exists prazos_intimacao_fk,
  add constraint prazos_intimacao_fk foreign key (intimacao_id) references public.intimacoes(id) on delete set null;

-- ---------- Índices ----------
create index if not exists prazos_final_idx on public.prazos (dono, prazo_final);
create index if not exists agenda_inicio_idx on public.agenda (dono, inicio);
create index if not exists processos_numero_idx on public.processos (dono, numero);
create index if not exists intimacoes_data_idx on public.intimacoes (dono, data_disponibilizacao);

-- ---------- atualizado_em automático ----------
create or replace function public.tocar_atualizado_em() returns trigger
language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['clientes','processos','prazos','agenda','protocolos','honorarios','intimacoes'] loop
    execute format('drop trigger if exists tocar on public.%I', t);
    execute format('create trigger tocar before update on public.%I for each row execute function public.tocar_atualizado_em()', t);
  end loop;
end $$;

-- ---------- Segurança (RLS) ----------
do $$
declare t text;
begin
  foreach t in array array['clientes','processos','prazos','agenda','protocolos','honorarios','intimacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    -- Só o dono vê e altera as próprias linhas.
    execute format('drop policy if exists dono_le on public.%I', t);
    execute format('create policy dono_le on public.%I for select to authenticated using (dono = (select auth.uid()))', t);
    execute format('drop policy if exists dono_insere on public.%I', t);
    execute format('create policy dono_insere on public.%I for insert to authenticated with check (dono = (select auth.uid()))', t);
    execute format('drop policy if exists dono_altera on public.%I', t);
    execute format('create policy dono_altera on public.%I for update to authenticated using (dono = (select auth.uid())) with check (dono = (select auth.uid()))', t);
    execute format('drop policy if exists dono_apaga on public.%I', t);
    execute format('create policy dono_apaga on public.%I for delete to authenticated using (dono = (select auth.uid()))', t);

    -- Restritiva: sem o código do autenticador (2FA), nada passa.
    execute format('drop policy if exists exige_2fa on public.%I', t);
    execute format('create policy exige_2fa on public.%I as restrictive for all to authenticated using ((select auth.jwt()->>''aal'') = ''aal2'') with check ((select auth.jwt()->>''aal'') = ''aal2'')', t);
  end loop;
end $$;
