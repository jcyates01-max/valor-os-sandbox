// =============================================================================
// jacket.ts — HDPE insulated-jacket matching (selection-time helper).
// -----------------------------------------------------------------------------
// On an hdpe_composite job EVERY gas grill / gas griddle needs a matching insulated
// jacket (framed jobs never do). The catalog does NOT name jackets uniformly:
//   * Blaze            → by burner count + product line ("4-Burner LUX"); model stems
//                        align (grill BLZ-4PRO-LP ↔ jacket BLZ-4PRO-IJ).
//   * Twin Eagles / DH → by INCHES ("(36\")"); model stems do NOT align.
// So a single deterministic match is unreliable. This RANKS same-brand jacket
// candidates as a best-guess and flags whether the top is a strong, unambiguous match
// (`confident`). The UI auto-suggests the top when confident, otherwise prompts the
// owner to pick — the owner always confirms the actual jacket. Pure, dependency-free.
// =============================================================================

export interface JacketProduct {
  id: string;
  brand?: string | null;
  itemName: string;
  modelNumber?: string | null;
  retailPriceMap?: number | null;
}
export interface GrillRef {
  brand?: string | null;
  itemName: string;
  modelNumber?: string | null;
}
export interface JacketRanking {
  ranked: { jacket: JacketProduct; score: number }[];
  confident: boolean;   // top candidate is a strong, unambiguous match → safe to auto-suggest
}

const FUEL = /-(?:LP|NG)$/i;
const JKT = /-?IJ\d*$/i;
/** Strip fuel (-LP/-NG) and jacket (-IJ/-IJ2) suffixes so a grill model and its jacket compare. */
export function modelStem(model?: string | null): string {
  if (!model) return "";
  return model.toUpperCase().replace(FUEL, "").replace(JKT, "").replace(/-+$/, "");
}
export function extractInches(name: string): number | null {
  const m = name.match(/(\d+(?:\.\d+)?)\s*["”]/);
  return m ? parseFloat(m[1]) : null;
}
export function extractBurners(name: string): number | null {
  const m = name.match(/(\d+)\s*-?\s*burner/i);
  return m ? parseInt(m[1], 10) : null;
}
const LINES = ["LTE PRO", "LTE+", "LTE", "LUX", "Marine"];
/** Product-line token (order matters: "LTE PRO" before "LTE"). */
export function extractLine(name: string): string | null {
  const up = name.toUpperCase();
  for (const l of LINES) if (up.includes(l.toUpperCase())) return l;
  return null;
}
const TYPES = ["Griddle", "Side Burner", "Power Burner", "Outdoor Oven", "Pizza Oven", "Oven"];
/** Non-standard-grill type token (Griddle, Side Burner, …). */
export function extractType(name: string): string | null {
  for (const t of TYPES) if (name.toLowerCase().includes(t.toLowerCase())) return t;
  return null;
}

/** Rank insulated-jacket candidates for a grill. Same-brand only; best-guess sorted. */
export function rankJacketCandidates(grill: GrillRef, jackets: JacketProduct[]): JacketRanking {
  const brand = (grill.brand ?? "").toLowerCase();
  const pool = brand ? jackets.filter((j) => (j.brand ?? "").toLowerCase() === brand) : jackets.slice();

  const gInch = extractInches(grill.itemName);
  const gBurn = extractBurners(grill.itemName);
  const gLine = extractLine(grill.itemName);
  const gType = extractType(grill.itemName);
  const gStem = modelStem(grill.modelNumber);

  const scored = pool
    .map((j) => {
      let score = 0;
      if (gStem && modelStem(j.modelNumber) === gStem) score += 100;   // strongest signal
      const jInch = extractInches(j.itemName);
      if (gInch != null && jInch != null && gInch === jInch) score += 50;
      const jBurn = extractBurners(j.itemName);
      if (gBurn != null && jBurn != null && gBurn === jBurn) score += 40;
      const jType = extractType(j.itemName);
      if (gType && jType && gType.toLowerCase() === jType.toLowerCase()) score += 40;
      if (gLine && extractLine(j.itemName) === gLine) score += 20;
      return { jacket: j, score };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  const second = scored[1];
  // Confident only with a same-brand pool AND a strong, strictly-best top (≥80 needs >1 signal).
  const confident = !!brand && !!top && top.score >= 80 && (!second || top.score > second.score);
  return { ranked: scored, confident };
}
