-- P5-2(2026-12-08): S. elongatus PCC 7942 の DNA 分子を replicons に足す(染色体と pANL の2行)。
-- gene_annotations は (strain_id, replicon_id) で replicons を参照するので、
-- data/annotations/sql/basic-synechococcus-pcc7942/ の部品より先に流す。
-- 長さは NCBI の要約と GenBank の LOCUS(NC_007604.1 2,695,903 bp・NC_007595.1 46,366 bp、どちらも circular)で確認し、
-- data/strains.json・data/generated/<番号>.genes.json の meta.length と同じ。
-- pANS(NZ_KT751091.1)はアセンブリ GCF_000012525.1 になく、strains.json に入れていないので行を作らない。
-- 何度流しても同じ結果になる(あれば長さを上書き)。

insert into public.replicons (strain_id, replicon_id, length) values
  ('synechococcus-pcc7942', 'synechococcus-pcc7942:chr', 2695903),
  ('synechococcus-pcc7942', 'synechococcus-pcc7942:pANL', 46366)
on conflict (strain_id, replicon_id) do update set length = excluded.length;

-- 確かめ: 2行、length 2695903 と 46366
select strain_id, replicon_id, length from public.replicons where strain_id = 'synechococcus-pcc7942' order by replicon_id;
