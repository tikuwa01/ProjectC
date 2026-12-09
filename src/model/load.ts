// JSON を型に変換し、必須項目と値の範囲を確かめる(docs/DESIGN.md 2章・3章)。
// 合わないときは、どのデータのどの項目かを書いたエラーにする。

import { SHAPE_PARAMS } from "./bodyShape";
import type {
  Appearance,
  CellShape,
  Check,
  DetailedGene,
  Gene,
  Position,
  Replicon,
  ShapeParams,
  Strain,
} from "./types";
import { isPresent } from "./types";

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataError";
  }
}

type Obj = Record<string, unknown>;

function obj(v: unknown, where: string): Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new DataError(`${where}: オブジェクトではありません`);
  return v as Obj;
}

function arr(v: unknown, where: string): unknown[] {
  if (!Array.isArray(v)) throw new DataError(`${where}: 配列ではありません`);
  return v;
}

function str(o: Obj, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== "string" || v === "") throw new DataError(`${where}.${key}: 空でない文字列が必要です`);
  return v;
}

function optStr(o: Obj, key: string, where: string): string | null {
  const v = o[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new DataError(`${where}.${key}: 文字列か null が必要です`);
  return v;
}

function bool(o: Obj, key: string, where: string): boolean {
  const v = o[key];
  if (typeof v !== "boolean") throw new DataError(`${where}.${key}: true か false が必要です`);
  return v;
}

function int(v: unknown, where: string): number {
  if (typeof v !== "number" || !Number.isInteger(v)) throw new DataError(`${where}: 整数が必要です`);
  return v;
}

function strList(o: Obj, key: string, where: string): string[] {
  const v = o[key];
  if (v === undefined || v === null) return [];
  return arr(v, `${where}.${key}`).map((x, i) => {
    if (typeof x !== "string") throw new DataError(`${where}.${key}[${i}]: 文字列が必要です`);
    return x;
  });
}

function check(o: Obj, key: string, where: string): Check {
  const v = o[key];
  if (v !== "verified" && v !== "unchecked") throw new DataError(`${where}.${key}: verified か unchecked が必要です`);
  return v;
}

function parseReplicon(v: unknown, where: string): Replicon {
  const o = obj(v, where);
  const kind = o.kind;
  if (kind !== "chromosome" && kind !== "plasmid")
    throw new DataError(`${where}.kind: chromosome か plasmid が必要です`);
  const present = bool(o, "present", where);
  const length = o.length === null || o.length === undefined ? null : int(o.length, `${where}.length`);
  if (present && (length === null || length < 1))
    throw new DataError(`${where}.length: present なら 1 以上の長さが必要です`);
  return {
    id: str(o, "id", where),
    kind,
    name: str(o, "name", where),
    length,
    circular: bool(o, "circular", where),
    present,
    refSeqAccession: optStr(o, "refSeqAccession", where),
  };
}

const COLOR_RE = /^#[0-9a-f]{6}$/;

/** appearance(体の形と色)。形態の出典(source)と照合(check)は必須。色は #rrggbb(小文字) */
function parseAppearance(v: unknown, where: string): Appearance | null {
  if (v === undefined || v === null) return null;
  const o = obj(v, where);
  const shape = o.shape;
  if (shape !== "rod" && shape !== "coccus" && shape !== "vibrio" && shape !== "spiral")
    throw new DataError(`${where}.shape: rod・coccus・vibrio・spiral のどれかが必要です`);
  const color = (key: string) => {
    const c = str(o, key, where);
    if (!COLOR_RE.test(c)) throw new DataError(`${where}.${key}: #rrggbb(小文字)が必要です`);
    return c;
  };
  str(o, "shapeSource", where);
  // verified(その株の項目で確認)・related_strain(近縁の株の項目で確認。2026-12-08)・unchecked
  if (o.shapeCheck !== "related_strain") check(o, "shapeCheck", where);
  // BacDive の cell shape の語(任意。[] は BacDive に記録なし。Q-32、SPEC.md 7章)
  const terms = o.bacdiveCellShape;
  if (terms !== undefined && (!Array.isArray(terms) || !terms.every((t) => typeof t === "string" && t !== "")))
    throw new DataError(`${where}.bacdiveCellShape: 文字の配列が必要です`);
  const shapeParams = parseShapeParams(o.shapeParams, shape, `${where}.shapeParams`);
  return {
    shape,
    fill: color("fill"),
    stroke: color("stroke"),
    ...(terms !== undefined ? { bacdiveCellShape: terms as string[] } : {}),
    ...(shapeParams ? { shapeParams } : {}),
  };
}

/** shapeParams(任意。SPEC.md 7章): 型に合う名前だけ、範囲の中の数だけ受け付ける */
function parseShapeParams(v: unknown, shape: CellShape, where: string): ShapeParams | undefined {
  if (v === undefined) return undefined;
  const o = obj(v, where);
  const specs = SHAPE_PARAMS[shape];
  if (!specs) throw new DataError(`${where}: ${shape} には書けません(vibrio・spiral だけ)`);
  const out: ShapeParams = {};
  for (const [key, value] of Object.entries(o)) {
    const spec = specs[key as keyof ShapeParams];
    if (!spec) throw new DataError(`${where}.${key}: ${shape} にはない名前です`);
    if (typeof value !== "number" || !Number.isFinite(value) || value < spec.min || value > spec.max)
      throw new DataError(`${where}.${key}: ${spec.min}〜${spec.max} の数が必要です`);
    out[key as keyof ShapeParams] = value;
  }
  return out;
}

function parseStrain(v: unknown, where: string): Strain {
  const o = obj(v, where);
  const id = str(o, "id", where);
  const w = `株 ${id}`;
  const available = bool(o, "available", w);
  const replicons = arr(o.replicons, `${w}.replicons`).map((r, i) => parseReplicon(r, `${w}.replicons[${i}]`));
  const strain: Strain = {
    id,
    scientificName: optStr(o, "scientificName", w),
    strainName: optStr(o, "strainName", w),
    displayName: str(o, "displayName", w),
    shortName: optStr(o, "shortName", w),
    displayOrder: int(o.displayOrder, `${w}.displayOrder`),
    available,
    locusTagLabel: optStr(o, "locusTagLabel", w),
    appearance: parseAppearance(o.appearance, `${w}.appearance`),
    replicons,
  };
  if (available) {
    if (!strain.scientificName || !strain.strainName) {
      throw new DataError(`${w}: available なら scientificName と strainName が必要です`);
    }
    if (!replicons.some(isPresent)) throw new DataError(`${w}: available なら present な DNA 分子が1本以上必要です`);
  }
  return strain;
}

/** `{ strains: [...] }` または株の配列を受け取る */
export function parseStrains(json: unknown): Strain[] {
  const list = Array.isArray(json) ? json : arr(obj(json, "株のデータ").strains, "株のデータ.strains");
  const strains = list.map((s, i) => parseStrain(s, `strains[${i}]`));
  const ids = new Set<string>();
  for (const s of strains) {
    for (const id of [s.id, ...s.replicons.map((r) => r.id)]) {
      if (ids.has(id)) throw new DataError(`id が重複しています: ${id}`);
      ids.add(id);
    }
  }
  return strains.sort((a, b) => a.displayOrder - b.displayOrder);
}

function parsePosition(v: unknown, where: string, length: number): Position | null {
  if (v === null || v === undefined) return null;
  const o = obj(v, `${where}.position`);
  const start = int(o.start, `${where}.position.start`);
  const end = int(o.end, `${where}.position.end`);
  for (const [k, x] of [
    ["start", start],
    ["end", end],
  ] as const) {
    if (x < 1 || x > length) throw new DataError(`${where}.position.${k}: 1〜${length} の範囲外です(${x})`);
  }
  const strand = o.strand;
  if (strand !== "+" && strand !== "-") throw new DataError(`${where}.position.strand: + か - が必要です`);
  return { start, end, strand };
}

export interface ParseGenesOptions {
  /** 遺伝子に repliconId がないときに使う DNA 分子(genes_initial.json は染色体だけなので持っていない) */
  defaultRepliconId?: string;
  /** 遺伝子に id がないときの付け方。既定は `init:<symbol>`(DESIGN.md 3章) */
  idPrefix?: string;
}

/**
 * `{ genes: [...] }` または遺伝子の配列を受け取る。
 * @param replicons 遺伝子が属せる DNA 分子(実在し、present であることを確かめる)
 */
export function parseGenes(json: unknown, replicons: Replicon[], opts: ParseGenesOptions = {}): Gene[] {
  const list = Array.isArray(json) ? json : arr(obj(json, "遺伝子のデータ").genes, "遺伝子のデータ.genes");
  const byId = new Map(replicons.map((r) => [r.id, r]));
  const prefix = opts.idPrefix ?? "init:";
  return list.map((v, i) => {
    const o = obj(v, `genes[${i}]`);
    const symbol = str(o, "symbol", `genes[${i}]`);
    const w = `遺伝子 ${symbol}`;
    const repliconId = optStr(o, "repliconId", w) ?? opts.defaultRepliconId;
    if (!repliconId) throw new DataError(`${w}.repliconId: ありません(defaultRepliconId も未指定)`);
    const rep = byId.get(repliconId);
    if (!rep) throw new DataError(`${w}.repliconId: 存在しない DNA 分子です(${repliconId})`);
    if (!isPresent(rep)) throw new DataError(`${w}.repliconId: この DNA 分子は present ではありません(${repliconId})`);
    const origin = o.origin;
    const base = {
      id: optStr(o, "id", w) ?? `${prefix}${symbol}`,
      repliconId,
      symbol,
      locusTag: optStr(o, "locusTag", w),
      refSeqLocusTag: optStr(o, "refSeqLocusTag", w),
      synonyms: strList(o, "synonyms", w),
      position: parsePosition(o.position, w, rep.length),
    };
    if (origin === "neighbor") return { ...base, origin };
    if (origin !== "initial" && origin !== "visitor") {
      throw new DataError(`${w}.origin: initial・visitor・neighbor のどれかが必要です`);
    }
    const gene: DetailedGene = {
      ...base,
      origin,
      proteinName: optStr(o, "proteinName", w),
      alias: optStr(o, "alias", w),
      roleTags: strList(o, "roleTags", w),
      description: optStr(o, "description", w),
      uniprotId: optStr(o, "uniprotId", w),
      uniprotCheck: check(o, "uniprotCheck", w),
      positionCheck: o.positionCheck === undefined || o.positionCheck === null ? null : check(o, "positionCheck", w),
    };
    return gene;
  });
}
