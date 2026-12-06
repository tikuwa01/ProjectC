-- P3 タスク5: 訪問者の遺伝子と、全遺伝子の詳細の器(docs/DESIGN.md 5.1・5.2、SPEC.md 6章・7章)。
-- Supabase の管理画面の SQL Editor に貼って、1回だけ流す。何度流しても同じ結果になるように書いてある。
-- 守りは、Row Level Security(RLS)とテーブルの制約だけで行う(公開用のキーはだれでも使えるため)。

-- ---------------------------------------------------------------------------
-- 1. DNA 分子(座標の範囲を確かめるため。data/strains.json の present なものと同じ)
-- ---------------------------------------------------------------------------
create table if not exists public.replicons (
  strain_id text not null,
  replicon_id text not null,
  length integer not null check (length > 0),
  primary key (strain_id, replicon_id)
);

insert into public.replicons (strain_id, replicon_id, length) values
  ('ecoli-k12-mg1655', 'ecoli-k12-mg1655:chr', 4641652),
  ('synechocystis-pcc6803', 'synechocystis-pcc6803:chr', 3573470),
  ('synechocystis-pcc6803', 'synechocystis-pcc6803:pSYSM', 119895),
  ('synechocystis-pcc6803', 'synechocystis-pcc6803:pSYSX', 106004),
  ('synechocystis-pcc6803', 'synechocystis-pcc6803:pSYSA', 103307),
  ('synechocystis-pcc6803', 'synechocystis-pcc6803:pSYSG', 44343)
on conflict (strain_id, replicon_id) do update set length = excluded.length;

alter table public.replicons enable row level security;
drop policy if exists "replicons: だれでも読める" on public.replicons;
create policy "replicons: だれでも読める" on public.replicons for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 2. 訪問者の遺伝子(F-09。Q-02: 承認制なし、隠す印、追加は関数経由)
-- ---------------------------------------------------------------------------
create table if not exists public.visitor_genes (
  id uuid primary key default gen_random_uuid(),
  strain_id text not null,
  replicon_id text not null,
  symbol text not null,
  protein_name text,
  alias text,
  role_tags text[] not null,
  description text,
  uniprot_id text,
  pos_start integer,
  pos_end integer,
  strand text,
  source_note text,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (strain_id, replicon_id) references public.replicons (strain_id, replicon_id),
  constraint symbol_len check (char_length(symbol) between 1 and 20),
  constraint protein_name_len check (protein_name is null or char_length(protein_name) between 1 and 100),
  constraint alias_len check (alias is null or char_length(alias) between 1 and 50),
  constraint description_len check (description is null or char_length(description) between 1 and 1000),
  constraint source_note_len check (source_note is null or char_length(source_note) between 1 and 300),
  constraint role_tags_count check (cardinality(role_tags) between 1 and 5),
  constraint uniprot_format check (
    uniprot_id is null
    or uniprot_id ~ '^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})$'
  ),
  -- 位置は3つとも入れるか、3つとも空
  constraint position_all_or_none check (
    (pos_start is null and pos_end is null and strand is null)
    or (pos_start >= 1 and pos_end >= 1 and strand in ('+', '-'))
  ),
  -- リンクは出典の欄だけに許す(Q-02)
  constraint no_links check (
    concat_ws(' ', symbol, protein_name, alias, description, array_to_string(role_tags, ' ')) !~* '(https?://|www\.)'
  )
);

-- 座標が DNA 分子の長さを超えないこと(CHECK では別の表を見られないので、トリガーで確かめる)
create or replace function public.visitor_genes_check_position() returns trigger
language plpgsql set search_path = public as $$
declare
  len integer;
begin
  if new.pos_start is null then
    return new;
  end if;
  select r.length into len from public.replicons r
    where r.strain_id = new.strain_id and r.replicon_id = new.replicon_id;
  if new.pos_start > len or new.pos_end > len then
    raise exception '位置が DNA 分子の長さ(%)を超えています', len;
  end if;
  return new;
end;
$$;

drop trigger if exists visitor_genes_check_position on public.visitor_genes;
create trigger visitor_genes_check_position
  before insert or update on public.visitor_genes
  for each row execute function public.visitor_genes_check_position();

create index if not exists visitor_genes_strain on public.visitor_genes (strain_id) where not hidden;

alter table public.visitor_genes enable row level security;
-- 読めるのは、隠していない行だけ。追加・編集・削除のポリシーは作らない(=公開用のキーではできない)
drop policy if exists "visitor_genes: 隠していない行を読める" on public.visitor_genes;
create policy "visitor_genes: 隠していない行を読める" on public.visitor_genes
  for select to anon, authenticated using (hidden = false);
-- 念のため、書く権限そのものも外す(RLS が無効にされても書けないように)
revoke insert, update, delete, truncate on public.visitor_genes from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. 全遺伝子の詳細の器(タスク5.5 で中身を入れる。DESIGN.md 5.2)
-- ---------------------------------------------------------------------------
create table if not exists public.gene_annotations (
  strain_id text not null,
  locus_tag text not null,
  replicon_id text not null,
  tier text not null default 'auto' check (tier in ('auto')),
  batch_id text not null,
  updated_at timestamptz not null default now(),
  primary key (strain_id, locus_tag),
  foreign key (strain_id, replicon_id) references public.replicons (strain_id, replicon_id)
);

create table if not exists public.gene_annotation_fields (
  strain_id text not null,
  locus_tag text not null,
  field text not null,
  value jsonb not null,
  source_db text not null check (source_db in ('uniprot', 'ncbi', 'go', 'derived')),
  source_id text,
  source_release text,
  retrieved_at timestamptz not null,
  method text not null check (method in ('verbatim', 'mapped', 'auto_summary')),
  derived_from text,
  "check" text not null default 'unchecked' check ("check" in ('unchecked', 'spot_checked', 'flagged')),
  primary key (strain_id, locus_tag, field),
  foreign key (strain_id, locus_tag) references public.gene_annotations (strain_id, locus_tag) on delete cascade
);

alter table public.gene_annotations enable row level security;
alter table public.gene_annotation_fields enable row level security;
drop policy if exists "gene_annotations: だれでも読める" on public.gene_annotations;
create policy "gene_annotations: だれでも読める" on public.gene_annotations
  for select to anon, authenticated using (true);
drop policy if exists "gene_annotation_fields: だれでも読める" on public.gene_annotation_fields;
create policy "gene_annotation_fields: だれでも読める" on public.gene_annotation_fields
  for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.replicons, public.gene_annotations, public.gene_annotation_fields
  from anon, authenticated;

-- 公開用のキーで読めるように、読む権限を付ける(新しい表を自動で公開しない設定のプロジェクトでも動くように)
grant usage on schema public to anon, authenticated;
grant select on public.replicons, public.visitor_genes, public.gene_annotations, public.gene_annotation_fields
  to anon, authenticated;
