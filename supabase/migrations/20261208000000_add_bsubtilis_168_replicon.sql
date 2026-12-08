-- P5-2(2026-12-08): 枯草菌 168 の DNA 分子を replicons に足す。
-- gene_annotations は (strain_id, replicon_id) で replicons を参照するので、
-- data/annotations/sql/basic-bsubtilis-168/ の部品(001〜040)より先に流す。
-- 長さは NCBI NC_000964.3 の GenBank(LOCUS 4215606 bp、circular、2021-02-12 版)と要約で確認し、
-- data/strains.json・data/generated/NC_000964.3.genes.json の meta.length と同じ。
-- 何度流しても同じ結果になる(あれば長さを上書き)。プラスミドはない(strains.json で present: false)ので行を作らない。

insert into public.replicons (strain_id, replicon_id, length) values
  ('bsubtilis-168', 'bsubtilis-168:chr', 4215606)
on conflict (strain_id, replicon_id) do update set length = excluded.length;

-- 確かめ: 1行、length 4215606
select strain_id, replicon_id, length from public.replicons where strain_id = 'bsubtilis-168';
