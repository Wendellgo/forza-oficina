create sequence if not exists public.linhas_versao;
create table if not exists public.linhas (
  tabela text not null, chave text not null, dados jsonb,
  apagado boolean not null default false, versao bigint not null default 0,
  primary key (tabela, chave));
create index if not exists linhas_por_versao on public.linhas (versao);
create or replace function public.marcar_versao() returns trigger language plpgsql set search_path = '' as $$
begin new.versao := nextval('public.linhas_versao'); return new; end $$;
drop trigger if exists linhas_versao on public.linhas;
create trigger linhas_versao before insert or update on public.linhas for each row execute function public.marcar_versao();
create table if not exists public.tentativas (id bigserial primary key, ip text not null, em timestamptz not null default now());
-- Ninguém acessa pela chave pública: RLS ligado e sem política nenhuma. Só o servidor (chave secreta).
alter table public.linhas enable row level security;
alter table public.tentativas enable row level security;
revoke all on public.linhas, public.tentativas from anon, authenticated;
revoke all on sequence public.linhas_versao, public.tentativas_id_seq from anon, authenticated;
revoke execute on function public.marcar_versao() from public, anon, authenticated;
-- Fila de gravação: um aparelho por vez.
create table if not exists public.travas (nome text primary key, dono text not null, ate timestamptz not null);
alter table public.travas enable row level security;
revoke all on public.travas from anon, authenticated;
