// =============================================================================
// pricing.ts — Valor Estimator pricing layer (v1: CLEAN CORE only)
// -----------------------------------------------------------------------------
// Pure, deterministic, dependency-free. Consumes the FROZEN takeoff engine's
// output (quantities) and produces priced line items. It must NEVER import or
// touch takeoff.ts — pricing is a separate layer that sits *after* the engine.
//
// Treat this file the same way as takeoff.ts: it does the math, it is unit-
// tested (pricing.test.ts), and no AI tool edits it after it is vendored.
//
// v1 prices the CLEAN CORE only — aluminum + durock, where price is a flat
// unit cost. The special cases each get their own slice later and are added by
// extending CLEAN_CORE / adding sibling builders, never by changing the math:
//   - stone        (engine gives SF; bought by the box; per-SF price → box/SF reconciliation)
//   - countertop   (per-SF allowance; customer-facing show-price rule)
//   - tile         (waste factors)
//   - trades       (owner-picked allowance TIERS, not derived; AI-locked)
//   - labor
//   - appliances   (catalog cost minus brand dealer-discount)
//
// MARKUP PRECEDENCE (schema-documented; resolved here, data supplied by the app):
//   1. customer override   2. per-material   3. per-category   4. system default
// =============================================================================

/** Current unit cost per material, keyed by material NAME (matches the seeded
 *  `materials.name`). The app builds this from `material_prices WHERE is_current`. */
export type MaterialPrices = Record<string, number>;

/** Everything needed to resolve a line's markup. The app reads these from the DB
 *  (customers.markup_override_pct, materials.default_markup_pct, category_markups)
 *  and supplies a systemDefaultPct fallback. All percentages are decimal
 *  fractions: 0.30 = 30%. */
export interface MarkupConfig {
  customerOverridePct?: number | null;        // 1. per-customer
  materialDefaults?: Record<string, number>;  // 2. per-material, by name
  categoryMarkups?: Record<string, number>;   // 3. per-category
  systemDefaultPct: number;                    // 4. fallback (REQUIRED)
}

export interface PricingInput {
  prices: MaterialPrices;
  markups: MarkupConfig;
}

export interface PricedLine {
  calcReference: string;   // stable key tying this line to what produced it
  materialName: string;    // matches materials.name (app maps to material_id)
  description: string;
  section: string;         // 'materials'
  sortOrder: number;
  unit: string;            // 'stick' | 'sheet' | ...
  quantity: number;
  unitCost: number;        // raw cost (pre-markup)
  marginPct: number;       // resolved markup, decimal fraction
  lineTotal: number;       // round2(quantity * unitCost * (1 + marginPct))
}

export interface PricingResult {
  lines: PricedLine[];
  grandTotal: number;      // sum of lineTotal (clean-core subtotal in v1)
}

/** The slice of the engine's TakeoffResult that v1 reads. The full TakeoffResult
 *  is structurally assignable to this, so the app can pass it directly. */
export interface CleanCoreTakeoff {
  aluminum2x2Sticks: number;
  aluminum2x3Sticks: number;
  durockSheets: number;
}

interface CleanCoreDef {
  field: keyof CleanCoreTakeoff;
  calcReference: string;
  materialName: string;
  category: string;
  unit: string;
  description: string;
  sortOrder: number;
}

// Engine output field -> material/category/calc_reference. The material names
// match the seeded `materials.name`; the calc_reference values match the
// schema's documented convention ('aluminum_2x2_sticks', 'durock_sheets', …).
const CLEAN_CORE: readonly CleanCoreDef[] = [
  { field: "aluminum2x2Sticks", calcReference: "aluminum_2x2_sticks", materialName: "Aluminum 2x2 stick", category: "aluminum", unit: "stick", description: "Aluminum 2x2 sticks", sortOrder: 1 },
  { field: "aluminum2x3Sticks", calcReference: "aluminum_2x3_sticks", materialName: "Aluminum 2x3 stick", category: "aluminum", unit: "stick", description: "Aluminum 2x3 sticks", sortOrder: 2 },
  { field: "durockSheets",      calcReference: "durock_sheets",       materialName: "Durock backer sheet", category: "durock",   unit: "sheet", description: "Durock backer sheet", sortOrder: 3 },
];

/** Round to cents, EPSILON-safe (avoids 41.599999… style drift). */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Resolve a line's markup via the documented precedence:
 *  customer override → per-material → per-category → system default. */
export function resolveMarkup(materialName: string, category: string, m: MarkupConfig): number {
  if (m.customerOverridePct != null) return m.customerOverridePct;
  const perMaterial = m.materialDefaults?.[materialName];
  if (perMaterial != null) return perMaterial;
  const perCategory = m.categoryMarkups?.[category];
  if (perCategory != null) return perCategory;
  return m.systemDefaultPct;
}

/** Price the clean-core engine outputs into line items + a grand total. */
export function priceLineItems(takeoff: CleanCoreTakeoff, input: PricingInput): PricingResult {
  const lines: PricedLine[] = CLEAN_CORE.map((def) => {
    const quantity = takeoff[def.field] ?? 0;
    const unitCost = input.prices[def.materialName];
    if (unitCost == null) {
      throw new Error(`pricing: no current price for material "${def.materialName}"`);
    }
    const marginPct = resolveMarkup(def.materialName, def.category, input.markups);
    return {
      calcReference: def.calcReference,
      materialName: def.materialName,
      description: def.description,
      section: "materials",
      sortOrder: def.sortOrder,
      unit: def.unit,
      quantity,
      unitCost,
      marginPct,
      lineTotal: round2(quantity * unitCost * (1 + marginPct)),
    };
  });
  const grandTotal = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
  return { lines, grandTotal };
}

// =============================================================================
// STONE (special case #1) — priced from the engine's box-rounded outputs.
// -----------------------------------------------------------------------------
// The engine already rounds quantities up to whole boxes (stoneFlatsSf → 6-SF
// multiples; stoneCorners → 4-piece multiples), so the box/SF reconciliation is
// already done upstream — pricing here is just rate × quantity.
//
// IMPORTANT — stone is COST + MARKUP, the SAME as the clean core (owner-confirmed):
// `price_per_sf` is the owner's per-SF COST, and the markup precedence is applied on
// top (resolveMarkup, category "stone"). The only thing different about stone is the
// cost SOURCE (stone_catalog, per SF / per corner piece) and that the engine already
// box-rounds the quantity — the markup itself is identical to every other line.
//
// Corners are a PIECE count; each piece covers `cornerCoverageSf` (the engine
// constant STONE_CORNER_COVERAGE_SF = 1.0), so per-piece price = coverage × rate.
// =============================================================================

export interface StoneRates {
  flatsPricePerSf: number;   // stone_catalog (flats).price_per_sf   — all-in quote
  cornerPricePerSf: number;  // stone_catalog (corners).price_per_sf — all-in quote
  cornerCoverageSf: number;  // SF per corner piece (pass engine STONE_CORNER_COVERAGE_SF)
}

/** Engine stone outputs (already box-rounded). Present only when stone is selected. */
export interface StoneTakeoff {
  stoneFlatsSf?: number;     // box-rounded SF
  stoneCorners?: number;     // box-rounded piece count
}

/** Price the engine's stone outputs. Returns 0-2 lines (flats, corners). */
export function priceStone(takeoff: StoneTakeoff, rates: StoneRates, markups: MarkupConfig): PricedLine[] {
  const lines: PricedLine[] = [];

  const flatsSf = takeoff.stoneFlatsSf ?? 0;
  if (flatsSf > 0) {
    const marginPct = resolveMarkup("Stone flats", "stone", markups);
    lines.push({
      calcReference: "stone_flats",
      materialName: "Stone flats",
      description: "Stone flats",
      section: "materials",
      sortOrder: 4,
      unit: "sf",
      quantity: flatsSf,
      unitCost: rates.flatsPricePerSf,   // per-SF COST (marked up below)
      marginPct,
      lineTotal: round2(flatsSf * rates.flatsPricePerSf * (1 + marginPct)),
    });
  }

  const corners = takeoff.stoneCorners ?? 0;
  if (corners > 0) {
    const costPerPiece = round2(rates.cornerCoverageSf * rates.cornerPricePerSf);
    const marginPct = resolveMarkup("Stone corners", "stone", markups);
    lines.push({
      calcReference: "stone_corners",
      materialName: "Stone corners",
      description: "Stone corners",
      section: "materials",
      sortOrder: 5,
      unit: "count",
      quantity: corners,
      unitCost: costPerPiece,            // coverage × per-SF COST (marked up below)
      marginPct,
      lineTotal: round2(corners * costPerPiece * (1 + marginPct)),
    });
  }

  return lines;
}

// =============================================================================
// TILE (special case #2) — an ALLOWANCE, priced cost × markup as ONE combined line.
// -----------------------------------------------------------------------------
// Tile is sold as a per-SF ALLOWANCE (cf. the Maisano estimate's "$5/SF allowance
// includes up to 131 SF + waste"), NOT a counted material. `allowancePerSf` is the
// owner's per-SF COST; the markup precedence applies on top (resolveMarkup, category
// "tile"), exactly like every other line.
//
// Normal and large-format tile carry the SAME per-SF allowance — the format affects
// WASTE, and that waste is already baked into the engine's SF outputs upstream
// (large-format gets the safer corner-waste logic in takeoff.ts). So both SF figures
// sum into ONE allowance line at one rate; nothing format-specific is left to price.
// =============================================================================

export interface TileRates {
  allowancePerSf: number;    // per-SF COST allowance (marked up here)
}

/** Engine tile outputs (waste already applied upstream). Present only when tile is selected. */
export interface TileTakeoff {
  normalTileSf?: number;
  largeFormatTileSf?: number;
}

/** Price tile as a single combined allowance line (normal + large-format SF). 0-1 lines. */
export function priceTile(takeoff: TileTakeoff, rates: TileRates, markups: MarkupConfig): PricedLine[] {
  const totalSf = (takeoff.normalTileSf ?? 0) + (takeoff.largeFormatTileSf ?? 0);
  if (totalSf <= 0) return [];
  const marginPct = resolveMarkup("Normal tile", "tile", markups);
  return [{
    calcReference: "tile_allowance",
    materialName: "Normal tile",       // representative material for the combined line
    description: "Tile allowance",
    section: "materials",
    sortOrder: 6,
    unit: "sf",
    quantity: totalSf,
    unitCost: rates.allowancePerSf,    // per-SF COST (allowance); marked up below
    marginPct,
    lineTotal: round2(totalSf * rates.allowancePerSf * (1 + marginPct)),
  }];
}
