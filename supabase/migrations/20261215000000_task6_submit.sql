-- P3 タスク6-1: 訪問者の送り口(新しい遺伝子と補足)。docs/DESIGN.md 5.3、SPEC.md 6章・Q-49・Q-53〜Q-55。
-- Supabase の管理画面の SQL Editor に貼って、1回流す。何度流しても同じ結果になるように書いてある。
-- 最後の表に「合言葉」が一度だけ出る。それを Cloudflare の Worker の秘密 SUBMIT_TOKEN に入れる(チャット・リポジトリには書かない)。
-- 書くのは、下の関数だけ。関数は合言葉を確かめ、回数の上限と中身を確かめてから書く。
-- Worker は Supabase の秘密のキーを持たない(公開用のキーで関数を呼ぶ)。合言葉が漏れても、できるのはフォームと同じ追加だけ。

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- 1. 外から読めない場所(合言葉の崩した形と、回数の記録)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.submit_token (
  id integer primary key default 1 check (id = 1),
  token_sha256 text not null check (token_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

-- 接続元はそのまま残さない(Worker が HMAC-SHA256(合言葉, IP) にして渡す)。2日で消す
create table if not exists private.submit_log (
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('gene', 'note')),
  created_at timestamptz not null default now()
);
create index if not exists submit_log_created on private.submit_log (created_at);
create index if not exists submit_log_ip on private.submit_log (ip_hash, created_at);

-- ---------------------------------------------------------------------------
-- 2. 補足(Q-07・Q-54)。宛先は、番号のある遺伝子(locus_tag)か、訪問者の追加した遺伝子(visitor_gene_id)のどちらか1つ
-- ---------------------------------------------------------------------------
create table if not exists public.visitor_notes (
  id uuid primary key default gen_random_uuid(),
  strain_id text not null,
  locus_tag text,
  visitor_gene_id uuid references public.visitor_genes (id) on delete cascade,
  note text not null,
  source_note text,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  constraint locus_tag_format check (locus_tag ~ '^[A-Za-z0-9_.-]{1,40}$'),
  constraint note_len check (char_length(note) between 1 and 1000),
  constraint note_source_len check (source_note is null or char_length(source_note) between 1 and 300),
  -- リンクは出典の欄だけに許す(Q-02)
  constraint note_no_links check (note !~* '(https?://|www\.)')
);
-- (この SQL の前の版を流したあとでも同じ形になるように、列と制約を足し直す。2026-12-15 Q-54 の変更)
alter table public.visitor_notes add column if not exists visitor_gene_id uuid
  references public.visitor_genes (id) on delete cascade;
alter table public.visitor_notes alter column locus_tag drop not null;
alter table public.visitor_notes drop constraint if exists one_target;
alter table public.visitor_notes add constraint one_target check ((locus_tag is null) <> (visitor_gene_id is null));
create index if not exists visitor_notes_gene on public.visitor_notes (strain_id, locus_tag) where not hidden;
create index if not exists visitor_notes_visitor_gene on public.visitor_notes (visitor_gene_id) where not hidden;

alter table public.visitor_notes enable row level security;
drop policy if exists "visitor_notes: 隠していない行を読める" on public.visitor_notes;
create policy "visitor_notes: 隠していない行を読める" on public.visitor_notes
  for select to anon, authenticated using (hidden = false);
revoke insert, update, delete, truncate on public.visitor_notes from anon, authenticated;
grant select on public.visitor_notes to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. 訪問者の遺伝子のタグは1〜3個(Q-09)、1つ30字まで。今ある行は確かめない(not valid)
-- ---------------------------------------------------------------------------
-- (CHECK には副問い合わせを書けないので、関数にする)
create or replace function public.visitor_role_tags_ok(p_tags text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(p_tags) between 1 and 3
    and array_position(p_tags, '未分類') is null
    and not exists (select 1 from unnest(p_tags) as t where t is null or char_length(t) not between 1 and 30);
$$;
alter table public.visitor_genes drop constraint if exists role_tags_count_3;
alter table public.visitor_genes add constraint role_tags_count_3 check (public.visitor_role_tags_ok(role_tags)) not valid;

-- ---------------------------------------------------------------------------
-- 4. 合言葉と回数を確かめる(関数の中だけで使う)
-- ---------------------------------------------------------------------------
create or replace function private.token_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.submit_token t
    where p_token is not null
      and t.token_sha256 = encode(extensions.digest(p_token, 'sha256'), 'hex')
  );
$$;

-- 日本時間のその日の始まり
create or replace function private.jst_day_start() returns timestamptz
language sql stable set search_path = '' as $$
  select (date_trunc('day', now() at time zone 'Asia/Tokyo')) at time zone 'Asia/Tokyo';
$$;

-- 上限に当たれば 'limit_ip' か 'limit_site'、当たらなければ null(Q-49・Q-55)
create or replace function private.limit_code(p_ip_hash text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.submit_log where created_at < now() - interval '2 days';
  if (select count(*) from private.submit_log where created_at >= private.jst_day_start()) >= 200 then
    return 'limit_site';
  end if;
  if (select count(*) from private.submit_log
        where ip_hash = p_ip_hash and created_at >= now() - interval '1 hour') >= 5
     or (select count(*) from private.submit_log
        where ip_hash = p_ip_hash and created_at >= private.jst_day_start()) >= 20 then
    return 'limit_ip';
  end if;
  return null;
end;
$$;

revoke all on function private.token_ok(text), private.jst_day_start(), private.limit_code(text)
  from public, anon, authenticated;

-- 空白だけの文字は null に
create or replace function private.clean(p jsonb, k text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(p ->> k), '');
$$;
revoke all on function private.clean(jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. 公開する関数(Worker が公開用のキーで呼ぶ)。答えは {"ok": true, "id": …} か {"ok": false, "code": …}
--    code: token(合言葉が違う)・limit_ip・limit_site・invalid(中身)・duplicate(訪問者の遺伝子と重なる)
-- ---------------------------------------------------------------------------
create or replace function public.submit_visitor_gene(p_token text, p_ip_hash text, p_gene jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
  v_id uuid;
  v_dup uuid;
  v_symbol text := private.clean(p_gene, 'symbol');
  v_alias text := private.clean(p_gene, 'alias');
  v_tags text[];
begin
  if not private.token_ok(p_token) then
    return jsonb_build_object('ok', false, 'code', 'token');
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_gene) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- 同時に来た送信で上限を超えないように、1つずつ通す
  perform pg_advisory_xact_lock(hashtext('projectc.submit'));
  v_code := private.limit_code(p_ip_hash);
  if v_code is not null then
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;
  if jsonb_typeof(p_gene -> 'role_tags') is distinct from 'array'
     or jsonb_typeof(p_gene -> 'pos_start') is distinct from 'number'
     or jsonb_typeof(p_gene -> 'pos_end') is distinct from 'number'
     or v_symbol is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select coalesce(array_agg(btrim(t)), '{}') into v_tags from jsonb_array_elements_text(p_gene -> 'role_tags') as t;
  -- 名前・別名が、同じ株の隠していない訪問者の遺伝子と重なる(Q-54)
  select g.id into v_dup from public.visitor_genes g
    where g.strain_id = private.clean(p_gene, 'strain_id') and not g.hidden
      and (lower(g.symbol) in (lower(v_symbol), lower(coalesce(v_alias, v_symbol)))
        or lower(coalesce(g.alias, '')) in (lower(v_symbol), lower(coalesce(v_alias, v_symbol))))
    limit 1;
  if v_dup is not null then
    return jsonb_build_object('ok', false, 'code', 'duplicate', 'id', v_dup);
  end if;
  begin
    insert into public.visitor_genes
      (strain_id, replicon_id, symbol, protein_name, alias, role_tags, description, uniprot_id,
       pos_start, pos_end, strand, source_note)
    values (
      private.clean(p_gene, 'strain_id'), private.clean(p_gene, 'replicon_id'), v_symbol,
      private.clean(p_gene, 'protein_name'), v_alias, v_tags, private.clean(p_gene, 'description'),
      private.clean(p_gene, 'uniprot_id'),
      (p_gene ->> 'pos_start')::integer, (p_gene ->> 'pos_end')::integer, private.clean(p_gene, 'strand'),
      private.clean(p_gene, 'source_note'))
    returning id into v_id;
  exception when check_violation or foreign_key_violation or not_null_violation
    or invalid_text_representation or numeric_value_out_of_range or raise_exception then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end;
  insert into private.submit_log (ip_hash, kind) values (p_ip_hash, 'gene');
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.submit_visitor_note(p_token text, p_ip_hash text, p_note jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
  v_id uuid;
  v_strain text := private.clean(p_note, 'strain_id');
  v_vg_text text := private.clean(p_note, 'visitor_gene_id');
  v_vg uuid;
begin
  if not private.token_ok(p_token) then
    return jsonb_build_object('ok', false, 'code', 'token');
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_note) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtext('projectc.submit'));
  v_code := private.limit_code(p_ip_hash);
  if v_code is not null then
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;
  if not exists (select 1 from public.replicons r where r.strain_id = v_strain) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- 訪問者の遺伝子が宛先なら、同じ株の隠していない行があること(Q-54)
  if v_vg_text is not null then
    if v_vg_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    v_vg := v_vg_text::uuid;
    if not exists (select 1 from public.visitor_genes g where g.id = v_vg and g.strain_id = v_strain and not g.hidden) then
      return jsonb_build_object('ok', false, 'code', 'unknown_gene');
    end if;
  end if;
  begin
    insert into public.visitor_notes (strain_id, locus_tag, visitor_gene_id, note, source_note)
    values (v_strain, private.clean(p_note, 'locus_tag'), v_vg, private.clean(p_note, 'note'),
      private.clean(p_note, 'source_note'))
    returning id into v_id;
  exception when check_violation or not_null_violation or foreign_key_violation then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end;
  insert into private.submit_log (ip_hash, kind) values (p_ip_hash, 'note');
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- 受付の様子(/api/status)。合言葉が合っているか、その日のサイト全体の上限に達したか
create or replace function public.submit_status(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.token_ok(p_token) then
    return jsonb_build_object('token_ok', false);
  end if;
  return jsonb_build_object(
    'token_ok', true,
    'site_full', (select count(*) from private.submit_log where created_at >= private.jst_day_start()) >= 200
  );
end;
$$;

-- 呼べるのは公開用のキー(anon)だけ。合言葉がなければ何もできない
revoke all on function public.submit_visitor_gene(text, text, jsonb), public.submit_visitor_note(text, text, jsonb),
  public.submit_status(text) from public, authenticated;
grant execute on function public.submit_visitor_gene(text, text, jsonb), public.submit_visitor_note(text, text, jsonb),
  public.submit_status(text) to anon;

-- ---------------------------------------------------------------------------
-- 6. 合言葉を作る。まだなければ作って一度だけ表に出す。作り直すときは: select private.issue_submit_token(true);
--    (作り直したら、Cloudflare の SUBMIT_TOKEN も入れ替える)
-- ---------------------------------------------------------------------------
create or replace function private.issue_submit_token(p_reissue boolean default false) returns text
language plpgsql set search_path = '' as $$
declare
  v_token text;
begin
  if exists (select 1 from private.submit_token) and not p_reissue then
    return '(作成済み。作り直すときは select private.issue_submit_token(true); を流す)';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.submit_token (id, token_sha256)
    values (1, encode(extensions.digest(v_token, 'sha256'), 'hex'))
    on conflict (id) do update set token_sha256 = excluded.token_sha256, created_at = now();
  return v_token;
end;
$$;
revoke all on function private.issue_submit_token(boolean) from public, anon, authenticated;

select private.issue_submit_token() as "SUBMIT_TOKEN(チャットに書かない)";
