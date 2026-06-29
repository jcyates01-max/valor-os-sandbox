/**
 * Outdoor Kitchen Material Takeoff Calculator
 * =============================================================================
 * Pure calculation module. Zero dependencies — drops into any TypeScript project.
 *
 * Implements `takeoff_spec.md` (Step 1 spec). Ported from `Takeoff Calculator.xlsx`
 * with the two confirmed Excel bug fixes applied:
 *   1. Each backwall reads its own `uprights` (Excel had Backwall 2 read Backwall 1's).
 *   2. Tile waste % applies uniformly to every element, including columns and Backwall 2.
 *      (Large-format tile is the exception as of the owner-confirmed update below:
 *      it uses a simple linear-divide piece count with manual waste, no waste %.)
 *
 * Entry point: `calculateTakeoff(input: JobInput): TakeoffResult`.
 */

// =============================================================================
// CONSTANTS  (configurable — the spec mandates no magic numbers in formulas)
// =============================================================================

/** One aluminum stick = a 24 ft length. */
export const ALUMINUM_STICK_LENGTH_IN = 288;
/** Fixed grill/sink support framing ("deadwood"), added once per job to the first cabinet. */
export const FIRST_CABINET_DEADWOOD_IN = 2 * 30.5 + 2 * 29.5 + 2 * 16.5 + 2 * 28.25; // = 209.5
/** Square inches per square foot. */
export const SQIN_PER_SQFT = 144;
/** Stone flats are ordered in boxes of this many SF. */
export const STONE_FLAT_BOX_SF = 6;
/** Stone corners are ordered in boxes of this many pieces. */
export const STONE_CORNER_BOX_COUNT = 4;
/** SF covered by a single stone corner piece (1.0 SF per piece, owner-confirmed). */
export const STONE_CORNER_COVERAGE_SF = 1.0;
/** One stone corner piece spans this many inches of height. */
export const STONE_CORNER_HEIGHT_INCREMENT_IN = 6;
/** Coverage of one Durock backer sheet. */
export const DUROCK_SHEET_COVERAGE_SF = 15;
/** If rounding up would waste more than this fraction of a unit, round down instead. */
export const ROUNDING_THRESHOLD = 0.9;
/** Aluminum trimmed off each cabinet framing member. */
export const CABINET_MEMBER_TRIM_IN = 4;
/** Hood-shroud subtraction components (kept separate per spec §8.2). */
export const CABINET_HEIGHT_IN = 36;
export const GRANITE_THICKNESS_IN = 1.5;
export const HOOD_GAP_IN = 36;
/** Width of the shroud above the vent. */
export const HOOD_SHROUD_WIDTH_IN = 24;
/** Backsplash-specific tile waste multiplier (separate from the master tile waste %). */
export const BACKSPLASH_TILE_WASTE_FACTOR = 1.2;
/** Column geometry. */
export const COLUMN_FINISH_WIDTH_IN = 24; // a column's hardcoded "linear to be finished"
export const COLUMN_CORNER_COUNT = 3; // stone corners per column
export const COLUMN_BRACKET_EXTRA_IN = 6; // extra aluminum per support bracket
export const COLUMN_HEIGHT_TRIM_IN = 3; // bracket height backed out of finished height
export const COLUMN_FRAMING_LINES = 6; // vertical 2x3 pieces in a 6x6 column

// =============================================================================
// INPUT TYPES
// =============================================================================

export type CabinetKind = "2x2" | "2x3";
export type FinishMaterial = "stone" | "tile";
export type BacksplashType = "A" | "B" | "C" | "D";

/** A 2x2 or 2x3 cabinet. All dimensional fields are optional; absent => 0. */
export interface CabinetInput {
  kind: CabinetKind;
  height?: number;
  depth?: number;
  width?: number;
  uprights?: number;
  returns?: number;
  /** "#of Width" — count of width-direction framing members. */
  widthCount?: number;
  linearToFinish?: number;
  cornerCount?: number;
}

/** A 2x3 backwall. Has no depth/returns/widthCount. */
export interface BackwallInput {
  height?: number;
  width?: number;
  uprights?: number;
  linearToFinish?: number;
  cornerCount?: number;
}

/** A 6x6 column. Geometry beyond these fields is hardcoded (see constants). */
export interface ColumnInput {
  height?: number;
  supportBracketLength?: number;
  supportBracketCount?: number;
}

/** Which finishes the job uses. Independent flags, mirroring the Excel. */
export interface FinishSelection {
  stone?: boolean;
  normalTile?: boolean;
  largeFormatTile?: boolean;
}

/** Large-format tile parameters (only needed when largeFormatTile is selected). */
export interface LargeFormatTileInput {
  /** Tile face width (in). Divides the linear run to give the piece count. UI default 23.5. */
  tileWidthIn?: number;
  /** Tile face height (in). Used only for the SF back-calc. UI default 47. */
  tileHeightIn?: number;
  /** Manual extra-pieces waste allowance (owner's judgment), added BEFORE rounding to even. */
  wasteExtraPieces?: number;
}

export interface BacksplashInput {
  type: BacksplashType;
  /** Height of the backsplash on the wall. */
  backsplashHeight?: number;
  /** Total linear width of the backsplash. */
  totalWidth?: number;
  /** Width of the section behind the grill. */
  grillWidth?: number;
  /** Height of the section behind the grill. */
  grillHeight?: number;
  /** Ceiling height — only used for the hood-shroud subtraction (types C & D). */
  ceilingHeight?: number;
  /** Backsplash tile waste %, as a decimal (0.20 = 20%). Applies to the tile
   *  portions of types B & C only. Absent -> defaults to 0.20 (the prior fixed
   *  BACKSPLASH_TILE_WASTE_FACTOR). */
  tileWastePct?: number;
}

/**
 * Secondary finish material: a sub-area of the kitchen finished differently from
 * the primary finish. Entered as a flat SF value (not derived from dimensions).
 */
export interface SecondaryFinishInput {
  areaSf: number;
  finishType: FinishMaterial;
}

/** Fields the spec keeps as manual entry — passed straight through, never calculated. */
export interface ManualInputs {
  schluterSticks?: number;
  shiplapCourseHeight?: number;
  shiplapCourseLength?: number;
  shiplapStickCount?: number;
  /** Manual SF of granite tops. */
  graniteTopsSf?: number;
  /** Granite riser dimensions (riser SF is computed from these). */
  riserWidthIn?: number;
  riserHeightIn?: number;
}

export interface JobInput {
  takeoffName?: string;
  cabinets?: CabinetInput[];
  backwalls?: BackwallInput[];
  columns?: ColumnInput[];
  finishes?: FinishSelection;
  /** Master tile waste %, as a decimal (0.10 = 10%). Applies to ALL elements. */
  tileWastePct?: number;
  largeFormat?: LargeFormatTileInput;
  backsplash?: BacksplashInput;
  secondaryFinish?: SecondaryFinishInput;
  manual?: ManualInputs;
}

// =============================================================================
// OUTPUT TYPES
// =============================================================================

/** One labelled backsplash output line (matches an Output-sheet row). */
export interface BacksplashLine {
  label: string;
  sf: number;
}

export interface BacksplashResult {
  type: BacksplashType;
  /** 1 line for types A/B, 2 lines for types C/D. */
  lines: BacksplashLine[];
}

export interface SecondaryFinishResult {
  finishType: FinishMaterial;
  areaSf: number;
  /** Set when finishType is "tile". */
  tileSf?: number;
  /** Set when finishType is "stone". */
  stoneFlatsSf?: number;
}

export interface ShiplapResult {
  courseHeight?: number;
  courseLength?: number;
  stickCount?: number;
}

/**
 * Result of a takeoff. Fields that do not apply to the job are OMITTED
 * (undefined), never set to 0 — `0` means "applies, computed quantity is zero".
 */
export interface TakeoffResult {
  takeoffName: string;

  // --- Aluminum & backer board (always present) ---
  aluminum2x2Sticks: number;
  aluminum2x3Sticks: number;
  durockSheets: number;

  // --- Stone (present only when stone is selected) ---
  stoneFlatsSf?: number;
  stoneCorners?: number;

  // --- Tile (each present only when its mode is selected) ---
  normalTileSf?: number;
  largeFormatTileCount?: number;
  largeFormatTileSf?: number;

  // --- Granite (present only when the relevant inputs exist) ---
  graniteTopsSf?: number;
  graniteRiserSf?: number;
  totalGraniteSf?: number;

  // --- Backsplash (present only when a backsplash is configured) ---
  backsplash?: BacksplashResult;

  // --- Secondary finish (present only when configured) ---
  secondaryFinish?: SecondaryFinishResult;

  // --- Manual passthrough (present only when provided) ---
  schluterSticks?: number;
  shiplap?: ShiplapResult;
}

// =============================================================================
// HELPERS
// =============================================================================

/** Normalize any value to a finite number; missing/invalid => 0 (spec §2.3). */
function num(v: number | undefined | null): number {
  return typeof v === "number" && isFinite(v) ? v : 0;
}

/** Plain round up to the next whole unit. */
function roundUp(x: number): number {
  return Math.ceil(x);
}

/** Round UP to the next even integer (matches Excel EVEN(); never rounds to nearest). */
function makeEven(n: number): number {
  return n % 2 === 0 ? n : n + 1;
}

/** Round up to the next multiple of `m` (used for stone box quantities). */
function roundUpToMultiple(x: number, m: number): number {
  if (m <= 0) return 0;
  return Math.ceil(x / m) * m;
}

/**
 * The 0.9-threshold rounding rule for whole expensive units (aluminum, Durock):
 * normally round up, but if rounding up would waste more than ROUNDING_THRESHOLD
 * of a unit, round down instead.
 */
function applyRounding(x: number): number {
  return Math.ceil(x) - x > ROUNDING_THRESHOLD ? Math.floor(x) : Math.ceil(x);
}

/** Surface area to finish, in SF, for a finished face. */
function sfToFinish(linearToFinish: number, height: number): number {
  return (linearToFinish * (height + 1)) / SQIN_PER_SQFT;
}

// =============================================================================
// NORMALIZED INTERNAL SHAPES
// =============================================================================

interface NCabinet {
  kind: CabinetKind;
  height: number;
  depth: number;
  width: number;
  uprights: number;
  returns: number;
  widthCount: number;
  linearToFinish: number;
  cornerCount: number;
}

interface NBackwall {
  height: number;
  width: number;
  uprights: number;
  linearToFinish: number;
  cornerCount: number;
}

interface NColumn {
  height: number;
  supportBracketLength: number;
  supportBracketCount: number;
}

function normCabinet(c: CabinetInput): NCabinet {
  return {
    kind: c.kind === "2x3" ? "2x3" : "2x2",
    height: num(c.height),
    depth: num(c.depth),
    width: num(c.width),
    uprights: num(c.uprights),
    returns: num(c.returns),
    widthCount: num(c.widthCount),
    linearToFinish: num(c.linearToFinish),
    cornerCount: num(c.cornerCount),
  };
}

function normBackwall(b: BackwallInput): NBackwall {
  return {
    height: num(b.height),
    width: num(b.width),
    uprights: num(b.uprights),
    linearToFinish: num(b.linearToFinish),
    cornerCount: num(b.cornerCount),
  };
}

function normColumn(col: ColumnInput): NColumn {
  return {
    height: num(col.height),
    supportBracketLength: num(col.supportBracketLength),
    supportBracketCount: num(col.supportBracketCount),
  };
}

// =============================================================================
// ALUMINUM FRAMING (spec §3)
// =============================================================================

/** Linear inches of aluminum framing for a cabinet (excludes deadwood). */
function cabinetAluminumInches(c: NCabinet): number {
  const t = CABINET_MEMBER_TRIM_IN;
  return (
    (c.height - t) * c.uprights +
    (c.depth - t) * c.returns +
    c.widthCount * c.width
  );
}

/** Linear inches of aluminum framing for a backwall (2 width-direction rails). */
function backwallAluminumInches(b: NBackwall): number {
  return (b.height - CABINET_MEMBER_TRIM_IN) * b.uprights + 2 * b.width;
}

/** Linear inches of aluminum framing for a 6x6 column. */
function columnAluminumInches(col: NColumn): number {
  const bracketTerm =
    col.supportBracketCount > 0
      ? (col.supportBracketLength + COLUMN_BRACKET_EXTRA_IN) * col.supportBracketCount
      : 0;
  const postTerm =
    col.height > 0
      ? (col.height - COLUMN_HEIGHT_TRIM_IN) * COLUMN_FRAMING_LINES
      : 0;
  return bracketTerm + postTerm;
}

/**
 * Decide which cabinet receives the once-per-job deadwood allowance.
 *
 * v1 rule (pending owner confirmation — kept isolated so it is trivial to change):
 * the deadwood attaches to the FIRST cabinet of ANY type, preferring the first 2x2
 * cabinet if one exists, otherwise the first 2x3 cabinet. Returns the index into
 * the cabinets array, or -1 when the job has no cabinets at all.
 */
function selectDeadwoodHostIndex(cabinets: NCabinet[]): number {
  const first2x2 = cabinets.findIndex((c) => c.kind === "2x2");
  if (first2x2 !== -1) return first2x2;
  return cabinets.findIndex((c) => c.kind === "2x3"); // -1 if none
}

// =============================================================================
// MAIN CALCULATION
// =============================================================================

export function calculateTakeoff(input: JobInput): TakeoffResult {
  const cabinets = (input.cabinets ?? []).map(normCabinet);
  const backwalls = (input.backwalls ?? []).map(normBackwall);
  const columns = (input.columns ?? []).map(normColumn);

  const finishes = input.finishes ?? {};
  const tileWastePct = num(input.tileWastePct);

  // ---------------------------------------------------------------------------
  // Aluminum framing — per-element inches, with deadwood attached to the host.
  // ---------------------------------------------------------------------------
  const cabinetInches = cabinets.map(cabinetAluminumInches);
  const deadwoodHost = selectDeadwoodHostIndex(cabinets);
  if (deadwoodHost !== -1) {
    // Deadwood inches land in the host cabinet's framing, so they are counted
    // as that cabinet's stick type (2x2 or 2x3).
    cabinetInches[deadwoodHost] += FIRST_CABINET_DEADWOOD_IN;
  }

  let inches2x2 = 0;
  let inches2x3 = 0;
  cabinets.forEach((c, i) => {
    if (c.kind === "2x2") inches2x2 += cabinetInches[i];
    else inches2x3 += cabinetInches[i];
  });
  // Backwalls and columns are 2x3 aluminum.
  for (const b of backwalls) inches2x3 += backwallAluminumInches(b);
  for (const col of columns) inches2x3 += columnAluminumInches(col);

  const aluminum2x2Sticks = applyRounding(inches2x2 / ALUMINUM_STICK_LENGTH_IN);
  const aluminum2x3Sticks = applyRounding(inches2x3 / ALUMINUM_STICK_LENGTH_IN);

  // ---------------------------------------------------------------------------
  // Surface area to be finished (spec §4).
  // ---------------------------------------------------------------------------
  let allElementsSf = 0; // cabinets + backwalls + columns — Durock & normal-tile base
  let flatsEligibleSf = 0; // cabinets + backwalls only — stone-flats base (columns excluded)

  for (const c of cabinets) {
    const sf = sfToFinish(c.linearToFinish, c.height);
    allElementsSf += sf;
    flatsEligibleSf += sf;
  }
  for (const b of backwalls) {
    const sf = sfToFinish(b.linearToFinish, b.height);
    allElementsSf += sf;
    flatsEligibleSf += sf;
  }
  for (const col of columns) {
    // A column's "linear to be finished" is hardcoded to 24" when the column exists.
    const colLinear = col.height > 0 ? COLUMN_FINISH_WIDTH_IN : 0;
    allElementsSf += sfToFinish(colLinear, col.height);
  }

  // ---------------------------------------------------------------------------
  // Durock backer board (spec §4) — computed on the FULL surface area.
  // Backer board covers the full wall area regardless of top finish — confirmed
  // correct; the secondary finish does not reduce Durock.
  // ---------------------------------------------------------------------------
  const durockSheets = applyRounding(allElementsSf / DUROCK_SHEET_COVERAGE_SF);

  // ---------------------------------------------------------------------------
  // Secondary finish carve-out (spec §4.1).
  // ---------------------------------------------------------------------------
  const secondarySf = input.secondaryFinish ? num(input.secondaryFinish.areaSf) : 0;

  const result: TakeoffResult = {
    takeoffName:
      input.takeoffName && input.takeoffName.trim() !== "" ? input.takeoffName : "NO NAME",
    aluminum2x2Sticks,
    aluminum2x3Sticks,
    durockSheets,
  };

  // ---------------------------------------------------------------------------
  // Stone (spec §5) — only when stone is selected.
  // ---------------------------------------------------------------------------
  if (finishes.stone) {
    // Stone corners — raw piece count over ALL elements (columns: 3 corners each).
    let stoneCornersRaw = 0;
    // Corner coverage to deduct from flats — cabinets + backwalls only.
    let cornerCoverageSf = 0;

    for (const c of cabinets) {
      const cornerPieces =
        (c.cornerCount * (c.height > 0 ? c.height - 0.5 : 0)) / STONE_CORNER_HEIGHT_INCREMENT_IN;
      stoneCornersRaw += cornerPieces;
      cornerCoverageSf += cornerPieces * STONE_CORNER_COVERAGE_SF;
    }
    for (const b of backwalls) {
      const cornerPieces =
        (b.cornerCount * (b.height > 0 ? b.height - 0.5 : 0)) / STONE_CORNER_HEIGHT_INCREMENT_IN;
      stoneCornersRaw += cornerPieces;
      cornerCoverageSf += cornerPieces * STONE_CORNER_COVERAGE_SF;
    }
    for (const col of columns) {
      stoneCornersRaw +=
        (COLUMN_CORNER_COUNT * (col.height > 0 ? col.height - 0.5 : 0)) /
        STONE_CORNER_HEIGHT_INCREMENT_IN;
    }

    // Flats: primary stone area minus the secondary carve-out minus corner coverage.
    const flatsRaw = Math.max(0, flatsEligibleSf - secondarySf) - cornerCoverageSf;
    result.stoneFlatsSf = roundUpToMultiple(Math.max(0, flatsRaw), STONE_FLAT_BOX_SF);
    result.stoneCorners = roundUpToMultiple(stoneCornersRaw, STONE_CORNER_BOX_COUNT);
  }

  // ---------------------------------------------------------------------------
  // Normal tile (spec §6.2) — only when selected. Waste applies to every element;
  // the secondary carve-out comes off the all-elements total.
  // ---------------------------------------------------------------------------
  if (finishes.normalTile) {
    const primaryTileBase = Math.max(0, allElementsSf - secondarySf);
    result.normalTileSf = roundUp(primaryTileBase * (1 + tileWastePct));
  }

  // ---------------------------------------------------------------------------
  // Large-format tile (spec §6.3) — only when selected. Driven by linear inches,
  // so it is NOT reduced by the SF-based secondary carve-out (v1 limitation).
  // When not selected, the result fields stay absent (never FALSE, never 0).
  //
  // METHOD (owner-confirmed; replaces the earlier waste-padded version): the
  // kitchen finish is a single row of tiles whose face height (e.g. 47") exceeds
  // the kitchen height, so the piece count is simply the linear run divided by
  // the tile face width. The owner adds his own waste pieces by judgment
  // (wasteExtraPieces), and that addition happens BEFORE the round-up-to-even,
  // because tiles are boxed in even counts. No grout width, no master tile
  // waste %, and no per-corner padding are applied here — the old method
  // over-built. Backsplash stays a separate SF-based calc (unchanged).
  //   count = makeEven( ceil( totalLinearToFinish / tileWidthIn + wasteExtraPieces ) )
  // Elements summed: cabinets + backwalls + columns (the kitchen structure the
  // tall tile spans).
  // ---------------------------------------------------------------------------
  if (finishes.largeFormatTile) {
    const lf = input.largeFormat ?? {};
    const tileWidthIn = num(lf.tileWidthIn);
    const tileHeightIn = num(lf.tileHeightIn);
    const wasteExtraPieces = num(lf.wasteExtraPieces);

    let totalLinearToFinish = 0;
    for (const c of cabinets) totalLinearToFinish += c.linearToFinish;
    for (const b of backwalls) totalLinearToFinish += b.linearToFinish;
    for (const col of columns) totalLinearToFinish += col.height > 0 ? COLUMN_FINISH_WIDTH_IN : 0;

    // Exact pieces = linear run / tile width; add the owner's manual waste, then
    // round UP to the next even integer (even-count boxes). makeEven() needs an
    // integer input, so ceil first. Guard divide-by-zero on tile width.
    const lfTileCount =
      tileWidthIn > 0
        ? makeEven(roundUp(totalLinearToFinish / tileWidthIn + wasteExtraPieces))
        : 0;

    result.largeFormatTileCount = lfTileCount;
    result.largeFormatTileSf = roundUp(
      lfTileCount * ((tileWidthIn * tileHeightIn) / SQIN_PER_SQFT),
    );
  }

  // ---------------------------------------------------------------------------
  // Granite (spec §7) — manual inputs; riser SF is computed from riser dimensions.
  // ---------------------------------------------------------------------------
  const manual = input.manual ?? {};
  const graniteTopsSf = num(manual.graniteTopsSf);
  const riserWidthIn = num(manual.riserWidthIn);
  const riserHeightIn = num(manual.riserHeightIn);

  let graniteRiserSf = 0;
  if (riserWidthIn > 0 && riserHeightIn > 0) {
    graniteRiserSf = roundUp((riserWidthIn * riserHeightIn) / SQIN_PER_SQFT);
    result.graniteRiserSf = graniteRiserSf;
  }
  if (graniteTopsSf > 0) {
    result.graniteTopsSf = graniteTopsSf;
  }

  // ---------------------------------------------------------------------------
  // Backsplash (spec §8) — only when a backsplash is configured.
  // ---------------------------------------------------------------------------
  let backsplashGraniteSf = 0; // contribution to the granite total (types A & D)

  if (input.backsplash) {
    const bs = input.backsplash;
    const type = bs.type;
    const h = num(bs.backsplashHeight); // wall backsplash height
    const totalW = num(bs.totalWidth);
    const grillW = num(bs.grillWidth);
    const grillH = num(bs.grillHeight);
    const ceilingH = num(bs.ceilingHeight);
    // Backsplash tile waste % (types B & C). Owner-editable; absent -> the prior
    // fixed 0.20 (BACKSPLASH_TILE_WASTE_FACTOR - 1), so existing estimates are unchanged.
    const bsTileWastePct =
      bs.tileWastePct !== undefined && bs.tileWastePct !== null
        ? num(bs.tileWastePct)
        : BACKSPLASH_TILE_WASTE_FACTOR - 1;

    // Hood-shroud subtraction (types C & D). Only applied when a ceiling height
    // is given; kept as three separate named constants per spec §8.2.
    const hoodSubtractionSf =
      ceilingH > 0
        ? (HOOD_SHROUD_WIDTH_IN *
            (ceilingH - (CABINET_HEIGHT_IN + GRANITE_THICKNESS_IN + HOOD_GAP_IN))) /
          SQIN_PER_SQFT
        : 0;

    // Building-block formulas (spec §8.4).
    const graniteBackToWallSf = roundUp(
      ((totalW - grillW) * h + grillW * grillH) / SQIN_PER_SQFT,
    );
    const graniteBehindGrillSf = roundUp((grillW * grillH) / SQIN_PER_SQFT);
    const tileBehindGrillSf = roundUp(
      ((1 + bsTileWastePct) * (grillW * grillH)) / SQIN_PER_SQFT,
    );

    // Tile backwall — the "tall grill" branch carves out the grill WIDTH and
    // finishes the rest at wall height; otherwise it is whole-wall minus grill
    // minus hood (spec §8.4).
    let tileBackwallSf = 0;
    if (type === "C") {
      tileBackwallSf =
        grillH > h
          ? roundUp(((1 + bsTileWastePct) * ((totalW - grillW) * h)) / SQIN_PER_SQFT)
          : roundUp(
              (1 + bsTileWastePct) *
                ((totalW * h) / SQIN_PER_SQFT -
                  (grillW * grillH) / SQIN_PER_SQFT -
                  hoodSubtractionSf),
            );
    } else if (type === "B") {
      tileBackwallSf = roundUp(
        (1 + bsTileWastePct) * ((totalW * h) / SQIN_PER_SQFT - hoodSubtractionSf),
      );
    }

    // Stone backwall (type D) — same tall-grill branch, rounded to a 6 SF box.
    const stoneBackwallRaw =
      grillH > h
        ? ((totalW - grillW) * h) / SQIN_PER_SQFT
        : (totalW * h) / SQIN_PER_SQFT - (grillW * grillH) / SQIN_PER_SQFT - hoodSubtractionSf;
    const stoneBackwallSf = roundUpToMultiple(roundUp(stoneBackwallRaw), STONE_FLAT_BOX_SF);

    const lines: BacksplashLine[] = [];
    switch (type) {
      case "A": // backsplash entirely in granite
        lines.push({ label: "SF of Granite B/S", sf: graniteBackToWallSf });
        backsplashGraniteSf = graniteBackToWallSf;
        break;
      case "B": // full tile backsplash
        lines.push({ label: "SF of Tile Full Wall", sf: tileBackwallSf });
        break;
      case "C": // full tile, different tile behind grill
        lines.push({ label: "SF of Tile B/S Behind Grill", sf: tileBehindGrillSf });
        lines.push({ label: "SF of Tile B/S remaining Wall", sf: tileBackwallSf });
        break;
      case "D": // full stone on wall, granite behind grill
        lines.push({ label: "SF of Granite B/S Behind Grill", sf: graniteBehindGrillSf });
        lines.push({ label: "SF of Stone B/S remaining Wall", sf: stoneBackwallSf });
        backsplashGraniteSf = graniteBehindGrillSf;
        break;
    }
    result.backsplash = { type, lines };
  }

  // Total granite SF (Output E34): tops + riser + backsplash granite (types A/D).
  const totalGraniteSf = graniteTopsSf + graniteRiserSf + backsplashGraniteSf;
  if (totalGraniteSf > 0) {
    result.totalGraniteSf = totalGraniteSf;
  }

  // ---------------------------------------------------------------------------
  // Secondary finish own calc (spec §4.1) — runs on the carved-out SF as a plain
  // area with no element geometry (no corners). Box-rounded independently.
  // ---------------------------------------------------------------------------
  if (input.secondaryFinish) {
    const sf: SecondaryFinishResult = {
      finishType: input.secondaryFinish.finishType,
      areaSf: secondarySf,
    };
    if (input.secondaryFinish.finishType === "tile") {
      sf.tileSf = roundUp(secondarySf * (1 + tileWastePct));
    } else {
      sf.stoneFlatsSf = roundUpToMultiple(secondarySf, STONE_FLAT_BOX_SF);
    }
    result.secondaryFinish = sf;
  }

  // ---------------------------------------------------------------------------
  // Manual passthrough (spec §6.4, §7) — flows straight to the result.
  // ---------------------------------------------------------------------------
  if (manual.schluterSticks !== undefined && manual.schluterSticks !== null) {
    result.schluterSticks = num(manual.schluterSticks);
  }
  const hasShiplap =
    manual.shiplapCourseHeight !== undefined ||
    manual.shiplapCourseLength !== undefined ||
    manual.shiplapStickCount !== undefined;
  if (hasShiplap) {
    result.shiplap = {
      courseHeight: manual.shiplapCourseHeight,
      courseLength: manual.shiplapCourseLength,
      stickCount: manual.shiplapStickCount,
    };
  }

  return result;
}
