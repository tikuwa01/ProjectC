-- P5-2(2026-12-08): 黄色ブドウ球菌 NCTC 8325 の DNA 分子を replicons に足す。
-- gene_annotations は (strain_id, replicon_id) で replicons を参照するので、
-- 役割タグの直しの SQL(retag)と data/annotations/sql/basic-saureus-nctc8325/ の部品より先に流す。
-- 長さは NCBI NC_007795.1 の要約(2,821,361 bp、circular、2016-08-03 版)で確認し、
-- data/strains.json・data/generated/NC_007795.1.genes.json の meta.length と同じ。
-- 何度流しても同じ結果になる(あれば長さを上書き)。プラスミドはない(strains.json で present: false)ので行を作らない。

insert into public.replicons (strain_id, replicon_id, length) values
  ('saureus-nctc8325', 'saureus-nctc8325:chr', 2821361)
on conflict (strain_id, replicon_id) do update set length = excluded.length;

-- 確かめ: 1行、length 2821361
select strain_id, replicon_id, length from public.replicons where strain_id = 'saureus-nctc8325';
