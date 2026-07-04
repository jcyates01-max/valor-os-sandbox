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
// TILE (special case #2) — kitchen FINISH tile, priced as a per-SF ALLOWANCE.
// -----------------------------------------------------------------------------
// Tile is sold as a per-SF allowance (cf. the Maisano estimate's "$5/SF allowance
// includes up to 131 SF + waste"), cost × markup like every other line. The
// kitchen FINISH is one tile format OR the other — jobs.finish_normal_tile XOR
// jobs.finish_large_format_tile — so the engine fills exactly one SF bucket, and
// the two formats carry their OWN rates (tile_catalog 'normal' / 'large_format').
// priceTile emits the matching single line, correctly labeled. (large_format_tile_count
// exists in the engine output for ORDERING; the customer allowance line is per-SF,
// so large-format is priced by its SF, not its piece count.)
//
// SCOPE: kitchen finish ONLY. The BACKSPLASH is a separate priced element with its
// own finishes (job_backsplashes A=granite / B=tile / C=tile+grill / D=stone+granite)
// and its own engine SF outputs; it is NOT priced here (calc_reference 'backsplash:N').
// =============================================================================

export interface TileRates {
  normalPricePerSf: number;       // tile_catalog 'normal'.price_per_sf       (per-SF COST)
  largeFormatPricePerSf: number;  // tile_catalog 'large_format'.price_per_sf (per-SF COST)
}

/** Engine finish-tile outputs (waste already applied upstream). Present only when
 *  the kitchen finish is tile — and then only ONE bucket (normal XOR large-format). */
export interface TileTakeoff {
  normalTileSf?: number;
  largeFormatTileSf?: number;
}

/** Price the kitchen FINISH tile. One line per format present (normally 0 or 1). */
export function priceTile(takeoff: TileTakeoff, rates: TileRates, markups: MarkupConfig): PricedLine[] {
  const lines: PricedLine[] = [];

  const normalSf = takeoff.normalTileSf ?? 0;
  if (normalSf > 0) {
    const marginPct = resolveMarkup("Normal tile", "tile", markups);
    lines.push({
      calcReference: "tile_normal",
      materialName: "Normal tile",
      description: "Normal tile (finish)",
      section: "materials",
      sortOrder: 6,
      unit: "sf",
      quantity: normalSf,
      unitCost: rates.normalPricePerSf,    // per-SF COST (allowance); marked up below
      marginPct,
      lineTotal: round2(normalSf * rates.normalPricePerSf * (1 + marginPct)),
    });
  }

  const lfSf = takeoff.largeFormatTileSf ?? 0;
  if (lfSf > 0) {
    const marginPct = resolveMarkup("Large-format tile", "tile", markups);
    lines.push({
      calcReference: "tile_large_format",
      materialName: "Large-format tile",
      description: "Large-format tile (finish)",
      section: "materials",
      sortOrder: 7,
      unit: "sf",
      quantity: lfSf,
      unitCost: rates.largeFormatPricePerSf,   // per-SF COST (allowance); marked up below
      marginPct,
      lineTotal: round2(lfSf * rates.largeFormatPricePerSf * (1 + marginPct)),
    });
  }

  return lines;
}

// =============================================================================
// BACKSPLASH (special case #3) — a SEPARATE priced product, its own category.
// -----------------------------------------------------------------------------
// The engine emits result.backsplash = { type, lines:[{label, sf}] } — 1 line for
// types A/B, 2 for C/D. Each label cleanly names its material:
//   A: "SF of Granite B/S"                                          -> granite
//   B: "SF of Tile Full Wall"                                       -> tile
//   C: "SF of Tile B/S Behind Grill" + "SF of Tile B/S remaining Wall" -> tile, tile
//   D: "SF of Granite B/S Behind Grill" + "SF of Stone B/S remaining Wall" -> granite, stone
// So material is inferred from the label keyword (every label has exactly one of
// Granite / Stone / Tile). Each line is a per-SF allowance (cost x markup), keyed
// calc_reference "backsplash:N" and placed in its OWN section "backsplash".
//
// *** GRANITE DOUBLE-COUNT — READ BEFORE BUILDING COUNTERTOP PRICING ***
// The engine folds backsplash granite (types A & D) into result.totalGraniteSf
// (totalGraniteSf = graniteTopsSf + graniteRiserSf + backsplashGraniteSf).
// priceBacksplash OWNS those granite lines. So when countertop pricing is built it
// MUST price graniteTopsSf + graniteRiserSf — NEVER totalGraniteSf — or the
// backsplash granite is billed twice. (See PROJECT_STATE §9A.)
// =============================================================================

export interface BacksplashRates {
  tilePerSf: number;     // backsplash_catalog 'tile'.price_per_sf
  granitePerSf: number;  // backsplash_catalog 'granite'.price_per_sf
  stonePerSf: number;    // backsplash_catalog 'stone'.price_per_sf
}

/** Mirror of takeoff.ts BacksplashResult (re-declared so pricing.ts stays standalone). */
export interface BacksplashResultInput {
  type: "A" | "B" | "C" | "D";
  lines: { label: string; sf: number }[];
}

/** Backsplash dimensions (inches) for the owner's descriptive line names. All optional;
 *  the app passes these straight from the backsplash INPUT (what it fed the engine).
 *  totalWidth + backsplashHeight describe the main wall; grillWidth/grillHeight the
 *  section behind the grill. */
export interface BacksplashDims {
  totalWidth?: number | null;
  backsplashHeight?: number | null;   // wall backsplash height (owner's "total height")
  grillWidth?: number | null;
  grillHeight?: number | null;
}

/** Owner-specified descriptive name for a backsplash line, by type + role. For the
 *  two-line types (C/D) the sentence is split: the main line vs the behind-grill line.
 *  The behind-grill clause is omitted when there is no grill section (grill dims 0). */
function backsplashDescription(
  type: "A" | "B" | "C" | "D",
  isBehindGrill: boolean,
  d: BacksplashDims,
): string {
  const fmt = (n: number | null | undefined) => String(+(n ?? 0).toFixed(2));
  const tw = fmt(d.totalWidth);
  const bh = fmt(d.backsplashHeight);
  const gw = fmt(d.grillWidth);
  const gh = fmt(d.grillHeight);
  const hasGrill = (d.grillWidth ?? 0) > 0 && (d.grillHeight ?? 0) > 0;

  switch (type) {
    case "A": // single granite line; behind-grill clause only when a grill section exists
      return `Full granite backsplash ${tw}" wide and ${bh}" tall` +
        (hasGrill ? ` with a ${gw}" Wide x ${gh}" Tall behind grill` : "");
    case "B": // single full-tile line
      return `${tw}" Wide x ${bh}" Tall Full Tile backsplash (not Large Format)`;
    case "C":
      return isBehindGrill
        ? `Accent tile backsplash behind the grill` + (hasGrill ? ` ${gw}" Wide x ${gh}" Tall` : "")
        : `Full tile backsplash ${tw}" Wide x ${bh}" Tall`;
    case "D":
      return isBehindGrill
        ? `Granite backsplash behind the grill` + (hasGrill ? ` ${gw}" Wide by ${gh}" Tall` : "")
        : `Stone backsplash ${tw}" Wide x ${bh}" Tall`;
  }
}

/** Price the backsplash. One line per engine line, material inferred from the label.
 *  When `dims` is provided, each line gets the owner's descriptive name (see
 *  backsplashDescription); without it, the legacy "Backsplash — <label>" name is used
 *  (existing callers unaffected). Names never change the math. */
export function priceBacksplash(
  backsplash: BacksplashResultInput,
  rates: BacksplashRates,
  markups: MarkupConfig,
  dims?: BacksplashDims | null,
): PricedLine[] {
  return backsplash.lines.map((line, i) => {
    const lc = line.label.toLowerCase();
    let materialName: string;
    let rate: number;
    if (lc.includes("granite")) {
      materialName = "Backsplash granite";
      rate = rates.granitePerSf;
    } else if (lc.includes("stone")) {
      materialName = "Backsplash stone";
      rate = rates.stonePerSf;
    } else {
      materialName = "Backsplash tile"; // every remaining label is tile
      rate = rates.tilePerSf;
    }
    const marginPct = resolveMarkup(materialName, "backsplash", markups);
    // Description: owner's dimensional sentence when dims are supplied; else legacy label.
    const description = dims
      ? backsplashDescription(backsplash.type, lc.includes("behind grill"), dims)
      : `Backsplash — ${line.label.replace(/^SF of /, "").replace(/ B\/S/, "")}`;
    return {
      calcReference: `backsplash:${i}`,
      materialName,
      description,
      section: "backsplash",
      sortOrder: 8 + i,
      unit: "sf",
      quantity: line.sf,
      unitCost: rate,
      marginPct,
      lineTotal: round2(line.sf * rate * (1 + marginPct)),
    };
  });
}

// =============================================================================
// SCHLUTER (special case #4) — a manual passthrough, priced like the clean core.
// -----------------------------------------------------------------------------
// result.schluterSticks is a manual passthrough: the user enters the stick count
// and the engine forwards it. 'Schluter strip' has a real per-stick COST in
// material_prices ($35, owner-confirmed), so it is cost × markup exactly like
// aluminum/durock. The only reason it is not in priceLineItems is that it is
// OPTIONAL (present only when entered), not part of the always-present clean core.
// materialName matches materials.name, so the line carries a real material_id.
// =============================================================================
export function priceSchluter(sticks: number, unitCost: number, markups: MarkupConfig): PricedLine[] {
  const qty = sticks ?? 0;
  if (qty <= 0) return [];
  const marginPct = resolveMarkup("Schluter strip", "schluter", markups);
  return [{
    calcReference: "schluter_sticks",
    materialName: "Schluter strip",
    description: "Schluter strips",
    section: "materials",
    sortOrder: 4,
    unit: "stick",
    quantity: qty,
    unitCost,
    marginPct,
    lineTotal: round2(qty * unitCost * (1 + marginPct)),
  }];
}

// =============================================================================
// CABINETRY (job_type 'hdpe_composite') — linear-foot pricing, NO engine, NO markup.
// -----------------------------------------------------------------------------
// HDPE/composite kitchens don't run takeoff.ts at all. Pricing is purely:
//     line_total = total_linear_feet × price_per_lf            (schema line 1251)
// The $640/LF (HDPE) and $850/LF (composite) are the all-in SELL rate, so — unlike
// every other line — NO markup is applied (marginPct = 0). [REVISIT: if Josh
// confirms these are a COST he marks up, this gains a markups arg and the rate
// becomes cost. Owner data owed.] An hdpe_composite estimate has ONLY this line
// from the engine side; jackets/appliances/countertop ride with the UI phase, and
// special add-ons (back panels, hood surrounds) are manual lines.
// No material_id: cabinetry is in cabinetry_catalog, not `materials` (line = null).
// =============================================================================
export function priceCabinetry(
  totalLinearFeet: number,
  pricePerLf: number,
  productName: string,
): PricedLine[] {
  const lf = totalLinearFeet ?? 0;
  if (lf <= 0) return [];
  return [{
    calcReference: "cabinetry",
    materialName: productName, // label only ('HDPE' | 'Wood-look Composite'); no materials row
    description: `${productName} cabinetry`,
    section: "materials",
    sortOrder: 1, // the primary structural line for HDPE (there is no clean core)
    unit: "lf",
    quantity: lf,
    unitCost: pricePerLf,
    marginPct: 0, // all-in sell rate — no markup (schema line 1251)
    lineTotal: round2(lf * pricePerLf),
  }];
}

// =============================================================================
// COUNTERTOP (special case #5) — per-SF, COST × markup.
// -----------------------------------------------------------------------------
// OWNER CORRECTION (2026-06): countertop carries a markup (granite 10%) — it is NOT
// zero-markup. The countertop_levels $/SF is treated as the COST basis and the markup
// precedence is applied on top (resolveMarkup, category "countertop"), exactly like
// stone/tile. *** This supersedes the earlier "all-in / no markup" note in
// countertop_levels + this file — update schema/PROJECT_STATE at the next checkpoint. ***
// Still TWO lines (countertop:tops / countertop:riser) at the same rate. Granite
// double-count still prevented by construction (CountertopTakeoff exposes only tops +
// riser, never totalGraniteSf). No material_id (countertop is in countertop_levels).
// SECTION: countertop lines carry section "countertop" — their OWN estimate category,
// rendered adjacent to the "backsplash" section — NOT "materials". (Owner view: the
// countertop is a distinct category near the backsplash, not a build material.)
// show_price defaults TRUE for countertop lines (app-layer insert rule, calc_reference
// like 'countertop:%').
// =============================================================================

/** Engine countertop SF outputs. ONLY tops + riser — never totalGraniteSf. */
export interface CountertopTakeoff {
  graniteTopsSf?: number;    // engine result.graniteTopsSf (manual SF of tops)
  graniteRiserSf?: number;   // engine result.graniteRiserSf (computed from riser dims)
}

/** Price the countertop. 0–2 lines (tops, riser). COST × markup (category "countertop"). */
export function priceCountertop(
  takeoff: CountertopTakeoff,
  pricePerSf: number,        // job_countertop_selection.price_per_sf (frozen COST basis)
  typeLabel: string,         // 'Granite' | 'Quartzite'
  levelLabel: string,        // e.g. 'Level 3'
  markups: MarkupConfig,     // markup precedence; category "countertop" (owner: granite 10%)
): PricedLine[] {
  const lines: PricedLine[] = [];

  const topsSf = takeoff.graniteTopsSf ?? 0;
  if (topsSf > 0) {
    const marginPct = resolveMarkup(typeLabel, "countertop", markups);
    lines.push({
      calcReference: "countertop:tops",
      materialName: typeLabel,
      description: `${typeLabel} countertop tops — ${levelLabel}`,
      section: "countertop",
      sortOrder: 10,
      unit: "sf",
      quantity: topsSf,
      unitCost: pricePerSf,
      marginPct,
      lineTotal: round2(topsSf * pricePerSf * (1 + marginPct)),
    });
  }

  const riserSf = takeoff.graniteRiserSf ?? 0;
  if (riserSf > 0) {
    const marginPct = resolveMarkup(typeLabel, "countertop", markups);
    lines.push({
      calcReference: "countertop:riser",
      materialName: typeLabel,
      description: `${typeLabel} countertop riser — ${levelLabel}`,
      section: "countertop",
      sortOrder: 11,
      unit: "sf",
      quantity: riserSf,
      unitCost: pricePerSf,
      marginPct,
      lineTotal: round2(riserSf * pricePerSf * (1 + marginPct)),
    });
  }

  return lines;
}

// =============================================================================
// TRADES (special case #6) — owner-picked allowances, COST × markup, AI-LOCKED.
// -----------------------------------------------------------------------------
// OWNER CORRECTION (2026-06): trades carry a markup (30%). The tier/allowance amount is
// the COST basis; the markup precedence is applied on top (resolveMarkup, category
// "trades"). *** Supersedes the earlier "allowance IS the sell / no markup" note —
// update schema/PROJECT_STATE at the next checkpoint. *** Otherwise unchanged: no engine
// dependency (priced from the job trade rows, both job types); *** AI-LOCKED *** (the
// Claude layer must never predict/touch these amounts); a $0/None tier emits nothing;
// electric add-ons are SEPARATE lines keyed by the job_electric_addons row id. No
// material_id. show_price stays FALSE by default (trades hidden on the customer face).
// =============================================================================

export interface TradeAllowanceInputs {
  electricAmount?: number | null;   // job_electric.amount   (present iff electric in scope)
  electricAddons?: { id: string; label: string; amount: number; unit?: string }[]; // job_electric_addons
  gasAmount?: number | null;        // job_gas.amount        (present iff gas in scope)
  plumbingAmount?: number | null;   // job_plumbing.amount   (present iff plumbing in scope)
}

/** Price the trade allowances. One line per positive amount; COST × markup (category "trades"). */
export function priceTrades(t: TradeAllowanceInputs, markups: MarkupConfig): PricedLine[] {
  const lines: PricedLine[] = [];
  let sortOrder = 20; // trades sit after materials
  const allowance = (calcReference: string, label: string, amount: number, unit = "allowance"): void => {
    const marginPct = resolveMarkup(label, "trades", markups);
    lines.push({
      calcReference,
      materialName: label,        // label only; no materials row
      description: label,
      section: "trades",
      sortOrder: sortOrder++,
      unit,
      quantity: 1,
      unitCost: amount,           // COST basis
      marginPct,                  // owner: 30% (category "trades")
      lineTotal: round2(amount * (1 + marginPct)),
    });
  };

  const electric = t.electricAmount ?? 0;
  if (electric > 0) allowance("trade:electric", "Electric", electric);

  for (const a of t.electricAddons ?? []) {
    const amt = a.amount ?? 0;
    if (amt > 0) {
      const marginPct = resolveMarkup(a.label, "trades", markups);
      lines.push({
        calcReference: `trade:electric_addon:${a.id}`,
        materialName: a.label,
        description: `Electric — ${a.label}`,
        section: "trades",
        sortOrder: sortOrder++,
        unit: a.unit || "each",
        quantity: 1,
        unitCost: amt,
        marginPct,
        lineTotal: round2(amt * (1 + marginPct)),
      });
    }
  }

  const gas = t.gasAmount ?? 0;
  if (gas > 0) allowance("trade:gas", "Gas", gas);

  const plumbing = t.plumbingAmount ?? 0;
  if (plumbing > 0) allowance("trade:plumbing", "Plumbing", plumbing);

  return lines;
}

// =============================================================================
// APPLIANCES (special case #7) — sold at RETAIL, NOT marked up.
// -----------------------------------------------------------------------------
// OWNER MODEL (confirmed 2026-06): Josh sells appliances at retail (retail_price_map /
// MAP) and makes his money on the manufacturer DEALER DISCOUNT he receives — he keeps
// the difference between retail and his dealer cost. So the customer line is simply:
//   line_total = quantity × retail_price_map      (marginPct = 0; appliances are NOT marked up)
// The dealer discount (brand_markup) does NOT enter the customer price — it's a
// procurement fact for Josh's own cost/profit view (profit ≈ retail × dealer_discount),
// surfaced as an informational hint at selection time, not on the estimate line.
// *** This supersedes the old "dealer_cost × (1 + customer markup)" note in
// appliance_catalog — update schema/PROJECT_STATE at the next checkpoint. ***
// One line per job_appliances row, keyed appliance:<rowId>, section "appliances". No
// material_id. Jackets (category 'Insulating Jacket') price through here too (retail);
// their HDPE AUTO-ADD is a selection-time rule, not a pricing concern.
// =============================================================================

export interface ApplianceLineInput {
  id: string;                  // job_appliances row id → stable calc_reference
  itemName: string;            // snapshot item_name
  brand?: string | null;       // snapshot brand (label only)
  retailPriceMap: number;      // snapshot retail_price_map — the SELL price (retail)
  quantity?: number;           // job_appliances.quantity (default 1)
}

/** Price selected appliances at RETAIL — no markup. One line per row. */
export function priceAppliances(items: ApplianceLineInput[]): PricedLine[] {
  return items.map((a, i) => {
    const qty = a.quantity ?? 1;
    const retail = a.retailPriceMap ?? 0;
    return {
      calcReference: `appliance:${a.id}`,
      materialName: a.itemName,        // label only; appliances not in `materials`
      description: a.brand ? `${a.brand} — ${a.itemName}` : a.itemName,
      section: "appliances",
      sortOrder: 30 + i,
      unit: "each",
      quantity: qty,
      unitCost: retail,                // sold at retail
      marginPct: 0,                    // NOT marked up — profit is the dealer discount Josh keeps
      lineTotal: round2(qty * retail),
    };
  });
}

// =============================================================================
// LABOR (special case #8) — MULTI-ROW day-rate, COST × markup.
// -----------------------------------------------------------------------------
// SHAPE CHANGE (2026-06, project_type + multi-row labor migration): job_labor went
// from ONE row per version to MANY. Each row is one labor line {label, labor_days,
// day_rate}; the app seeds defaults per derived path/type (framed / HDPE / composite /
// FP Electric -> Build / Install / Finish; T&G Ceiling -> a single "Install"; Remodel /
// Other -> one row per category) and EVERY type may add/remove rows. The difficulty /
// travel adjustment is now ONE value per version (jobs.labor_difficulty_travel_adjustment),
// NOT summed across rows, so it is passed as its own argument.
//
// OWNER CORRECTION (2026-06, unchanged): labor IS marked up. day_rate is Josh's crew
// COST ($1,500 default = 2 lead guys); resolveMarkup(category "labor") converts it to
// the billed amount. job_labor.labor_total caches the un-marked-up COST (days × rate);
// the BILLED per-row line total computed here adds the markup, preserving the prior
// single-row behavior exactly (a lone {days:5, rate:1500} row still bills 5×1500×1.2).
//
// The adjustment stays FLAT (no markup; may be < 0) because it is a deliberate +/- dollar
// lever — the owner sets the exact dollar impact, so marking it up would distort it.
//
// Emits, IN ORDER:
//   one line PER labor row with days > 0 && rate != 0:
//     calc_reference 'labor:<rowId>', qty = days, unit 'day', section 'labor',
//     line_total = days × rate × (1 + markup)
//   then, if the adjustment != 0:
//     calc_reference 'labor:adjustment', FLAT, section 'labor', immediately after the rows.
// Rows with no labor (days <= 0 or rate 0) emit nothing. Universal (every job type). No
// material_id. Rows are taken in the order given — the app passes them sorted by
// job_labor.sort_order — matching how priceAppliances trusts its input order.
// =============================================================================

/** One labor row as stored in job_labor (post-migration multi-row shape). */
export interface LaborLineInput {
  id: string;                    // job_labor row id → stable calc_reference
  label?: string | null;         // row label ("Build" / "Install" / category name)
  laborDays?: number | null;     // job_labor.labor_days
  dayRate?: number | null;       // job_labor.day_rate (crew COST per day)
}

/** Price labor. One billed line per labor row (cost × markup) + an optional flat
 *  difficulty/travel adjustment (one value per version, no markup). */
export function priceLabor(
  rows: LaborLineInput[] | null | undefined,
  difficultyTravelAdjustment: number | null | undefined,
  markups: MarkupConfig,
): PricedLine[] {
  const lines: PricedLine[] = [];
  const marginPct = resolveMarkup("Labor", "labor", markups); // category "labor"

  let emitted = 0; // contiguous index/sortOrder across ONLY the rows that emit a line
  for (const row of rows ?? []) {
    const days = row.laborDays ?? 0;
    const rate = row.dayRate ?? 0;
    if (days > 0 && rate !== 0) {
      const label = (row.label ?? "").trim() || "Labor";
      lines.push({
        calcReference: `labor:${row.id}`,
        materialName: label,
        description: label,
        section: "labor",
        sortOrder: 40 + emitted,
        unit: "day",
        quantity: days,
        unitCost: rate,                // crew COST per day
        marginPct,                     // owner: category "labor" markup
        lineTotal: round2(days * rate * (1 + marginPct)),
      });
      emitted++;
    }
  }

  const adj = difficultyTravelAdjustment ?? 0;
  if (adj !== 0) {                     // may be negative (a reduction); FLAT, no markup
    lines.push({
      calcReference: "labor:adjustment",
      materialName: "Difficulty / travel adjustment",
      description: "Difficulty / travel adjustment",
      section: "labor",
      sortOrder: 40 + emitted,         // immediately after the last emitted labor row
      unit: "allowance",
      quantity: 1,
      unitCost: adj,
      marginPct: 0,
      lineTotal: round2(adj),
    });
  }

  return lines;
}

// =============================================================================
// STANDARD ITEMS (special case #9) — misc catch-all + HDPE inclusions + sink/faucet.
// -----------------------------------------------------------------------------
// spec_misc_items_and_plumbing.md. A sibling builder like priceTrades/priceAppliances:
//   Feature 1 — the universal nails/screws catch-all + the HDPE/composite inclusions
//               (drawer slides, trash-pullout slides, cabinet hardware allowance, PVC ledger).
//   Feature 2 — plumbing sink + faucet (TWO material lines ON TOP of the unchanged
//               $400 plumbing LABOR allowance — that stays in priceTrades).
//
// PRICING MODEL — identical to every other line: COST × quantity × (1 + markup).
//   * marginPct = resolveMarkup(name, category, markups). Categories here
//     ('misc' / 'hdpe_cabinetry' / 'plumbing_fixture') carry no per-category or
//     per-material override, so this resolves to systemDefaultPct — Josh's 30%. A
//     job-level markup_override_pct (customerOverridePct) still wins, as intended.
//   * Fixed items pull COST from `prices` by material name (the seeded materials.name);
//     a missing price THROWS — same contract as priceLineItems.
//   * Allowances (cabinet hardware, faucet) take the markup on the ENTERED amount-as-cost,
//     the same convention trades adopted in the 2026-06 owner correction.
//   * Every line carries a real material_id (all nine are rows in `materials`); the app
//     maps materialName → material_id like the clean core. show_price stays FALSE
//     (app inserts name-only) unless Josh toggles a line on.
//
// EMISSION RULES
//   * Nails catch-all: EVERY job (framed + HDPE). Always exactly one line.
//   * HDPE inclusions: hdpe_composite jobs ONLY (ignored on framed).
//       - drawer/trash slides: emitted when the manual count > 0 (qty = count).
//       - PVC ledger: emitted when the toggle is on.
//       - cabinet hardware allowance: a STANDARD inclusion — emitted on EVERY HDPE job.
//         Unlike a trade tier it is NOT skipped at $0; its cost is the editable amount,
//         which is 0 until Josh sets a default (spec open gap #1), so it shows name-only
//         at $0 until then.
//   * Sink / faucet: EITHER job type; emitted only when chosen. The faucet allowance's
//     cost is the editable amount (0 until entered).
//
// AMOUNT SOURCES (app supplies; migration v1.11a):
//   * cabinetHardwareAllowanceAmount ← hdpe_job_inputs.cabinet_hardware_allowance_amount
//   * faucetAllowanceAmount          ← job_plumbing.faucet_allowance_amount
//   (Quantities ← hdpe_job_inputs.drawer_count / trash_pullout_count / pvc_ledger_included;
//    sink/faucet choice ← the job_plumbing FK the app resolves to 'standard'|'full'|'allowance'.)
// =============================================================================

export type SinkChoice = "standard" | "full";
export type FaucetChoice = "standard" | "allowance";

export interface StandardItemsInput {
  jobType: "framed_finished" | "hdpe_composite";
  prices: MaterialPrices;   // current unit cost by material name (fixed items)
  markups: MarkupConfig;

  // HDPE/composite inclusions — ignored unless jobType === 'hdpe_composite'.
  hdpe?: {
    drawerCount?: number | null;                     // → qty on the drawer-slides line
    trashPulloutCount?: number | null;               // → qty on the trash-pullout-slides line
    pvcLedgerIncluded?: boolean | null;              // → adds the PVC ledger line
    cabinetHardwareAllowanceAmount?: number | null;  // editable COST; OWED → null/0
  };

  // Plumbing fixtures — either job type; a null choice means "not on the job".
  plumbing?: {
    sinkChoice?: SinkChoice | null;
    faucetChoice?: FaucetChoice | null;
    faucetAllowanceAmount?: number | null;           // used iff faucetChoice === 'allowance'
  };
}

// Material names — MUST match the seeded materials.name (migration v1.11). Same
// name-coupling the clean core already accepts (CLEAN_CORE hardcodes 'Aluminum 2x2
// stick', etc.); renaming a catalog material means updating it here too.
const STD_NAME = {
  nails:          "Nails, screws, hardware & misc material",
  drawerSlide:    "Drawer slides (stainless)",
  trashSlide:     "Trash-pullout slides (stainless)",
  hardwareAllow:  "Cabinet hardware allowance",
  pvcLedger:      "PVC ledger for cabinet mounting",
  sinkStandard:   "Standard sink (bar/prep)",
  sinkFull:       "Full-size kitchen sink",
  faucetStandard: "Standard faucet",
  faucetAllow:    "Faucet allowance",
} as const;

/** A fixed-catalog line: COST pulled from `prices` by name (throws if absent), × markup. */
function stdFixedLine(
  name: string,
  category: string,
  calcReference: string,
  section: string,
  sortOrder: number,
  unit: string,
  description: string,
  quantity: number,
  prices: MaterialPrices,
  markups: MarkupConfig,
): PricedLine {
  const unitCost = prices[name];
  if (unitCost == null) {
    throw new Error(`pricing: no current price for material "${name}"`);
  }
  const marginPct = resolveMarkup(name, category, markups);
  return {
    calcReference,
    materialName: name,
    description,
    section,
    sortOrder,
    unit,
    quantity,
    unitCost,
    marginPct,
    lineTotal: round2(quantity * unitCost * (1 + marginPct)),
  };
}

/** An allowance line: COST is the entered amount (no catalog price), × markup. */
function stdAllowanceLine(
  name: string,
  category: string,
  calcReference: string,
  section: string,
  sortOrder: number,
  description: string,
  amount: number,
  markups: MarkupConfig,
): PricedLine {
  const marginPct = resolveMarkup(name, category, markups);
  return {
    calcReference,
    materialName: name,
    description,
    section,
    sortOrder,
    unit: "allowance",
    quantity: 1,
    unitCost: amount,
    marginPct,
    lineTotal: round2(amount * (1 + marginPct)),
  };
}

/**
 * Price the standard line items + plumbing fixtures. Returns PricedLine[] to
 * concatenate with the other builders' output (like priceStone / priceTrades).
 */
export function priceStandardItems(input: StandardItemsInput): PricedLine[] {
  const { jobType, prices, markups } = input;
  const lines: PricedLine[] = [];

  // --- Universal catch-all — every job ---------------------------------------
  lines.push(stdFixedLine(
    STD_NAME.nails, "misc", "misc:hardware", "misc", 1, "each",
    "Nails, screws, hardware & misc material", 1, prices, markups,
  ));

  // --- HDPE/composite inclusions — hdpe_composite only -----------------------
  if (jobType === "hdpe_composite") {
    const h = input.hdpe ?? {};

    const drawers = h.drawerCount ?? 0;
    if (drawers > 0) {
      lines.push(stdFixedLine(
        STD_NAME.drawerSlide, "hdpe_cabinetry", "hdpe:drawer_slides", "materials",
        50, "each", "Drawer slides (stainless)", drawers, prices, markups,
      ));
    }

    const trash = h.trashPulloutCount ?? 0;
    if (trash > 0) {
      lines.push(stdFixedLine(
        STD_NAME.trashSlide, "hdpe_cabinetry", "hdpe:trash_pullout_slides", "materials",
        51, "each", "Trash-pullout slides (stainless)", trash, prices, markups,
      ));
    }

    // Standard inclusion: always emitted on HDPE (NOT skipped at $0). Cost is the
    // editable amount — 0 until Josh sets a default (spec open gap #1).
    lines.push(stdAllowanceLine(
      STD_NAME.hardwareAllow, "hdpe_cabinetry", "hdpe:cabinet_hardware_allowance",
      "materials", 52, "Cabinet hardware allowance",
      h.cabinetHardwareAllowanceAmount ?? 0, markups,
    ));

    if (h.pvcLedgerIncluded) {
      lines.push(stdFixedLine(
        STD_NAME.pvcLedger, "hdpe_cabinetry", "hdpe:pvc_ledger", "materials",
        53, "each", "PVC ledger for cabinet mounting", 1, prices, markups,
      ));
    }
  }

  // --- Plumbing fixtures — either job type, only when chosen -----------------
  const p = input.plumbing ?? {};

  if (p.sinkChoice === "standard" || p.sinkChoice === "full") {
    const isFull = p.sinkChoice === "full";
    lines.push(stdFixedLine(
      isFull ? STD_NAME.sinkFull : STD_NAME.sinkStandard,
      "plumbing_fixture", "plumbing:sink", "materials", 54, "each",
      isFull ? "Full-size kitchen sink" : "Standard sink (bar/prep)",
      1, prices, markups,
    ));
  }

  if (p.faucetChoice === "standard") {
    lines.push(stdFixedLine(
      STD_NAME.faucetStandard, "plumbing_fixture", "plumbing:faucet", "materials",
      55, "each", "Standard faucet", 1, prices, markups,
    ));
  } else if (p.faucetChoice === "allowance") {
    lines.push(stdAllowanceLine(
      STD_NAME.faucetAllow, "plumbing_fixture", "plumbing:faucet", "materials",
      55, "Faucet allowance", p.faucetAllowanceAmount ?? 0, markups,
    ));
  }

  return lines;
}
