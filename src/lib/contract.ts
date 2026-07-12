// =============================================================================
// contract.ts — Valor contract fee math (FROZEN module)
// -----------------------------------------------------------------------------
// Pure, deterministic, dependency-free. Computes the fee lines that print on
// the Cost Plus and Cost Plus + Management contracts, and validates the draw
// schedule. Treat this file the same way as takeoff.ts / pricing.ts: it does
// the math, it is unit-tested (contract_test.ts), and no AI tool edits it
// after it is vendored. It imports NOTHING and is imported by the app layer.
//
// ⚠️ UNIT CONVENTION — DIFFERENT FROM pricing.ts ⚠️
// pricing.ts uses decimal fractions (0.30 = 30%). THIS module uses
// WHOLE-NUMBER PERCENTS (9 = 9%), matching the DB columns that feed it
// (business_settings.overhead_pct, contracts.overhead_pct, contracts.profit_pct).
// Never pass a pricing.ts-style fraction into this module.
//
// THE INVARIANT (the legally important property):
//   costAmount + overheadAmount + profitAmount === grandTotal   (exactly)
// Overhead is rounded to cents first; profit is computed as the exact
// remainder — so the three numbers printed on a contract always sum to the
// grand total to the penny. All money math is done in integer cents to avoid
// floating-point drift.
//
// SNAPSHOT RULE (schema): overheadPct is passed IN by the app from the
// contract row's own snapshot (which was copied from business_settings at
// creation). This module never knows about "current" rates — changing the
// business setting can never affect the math of an existing contract.
// =============================================================================

// ----- Types -----------------------------------------------------------------

/** Inputs for the Cost Plus / Cost Plus + Management fee lines.
 *  All amounts in dollars; overheadPct is a whole-number percent (9 = 9%). */
export interface ContractFeeInput {
  costAmount: number;   // estimated true (pre-markup) cost — must be > 0
  grandTotal: number;   // the estimate's grand total (cost + all markup)
  overheadPct: number;  // snapshot from the contract row (NOT business_settings)
}

export interface ContractFees {
  overheadAmount: number;   // round2(costAmount × overheadPct / 100)
  profitAmount: number;     // (grandTotal − costAmount) − overheadAmount  [exact remainder]
  profitPct: number;        // profitAmount / costAmount × 100, rounded to 2dp — display only
  totalMarkupPct: number;   // (grandTotal − costAmount) / costAmount × 100, rounded to 2dp — display only
  profitIsNegative: boolean; // convenience flag: the UI should warn, never block
}

/** One draw row (mirrors contract_draws). amount null = not yet entered. */
export interface DrawRow {
  label: string;
  amount: number | null;
}

export interface DrawValidation {
  drawSum: number;          // sum of entered amounts (null treated as 0)
  difference: number;       // grandTotal − drawSum (positive = under-allocated)
  isBalanced: boolean;      // difference is exactly $0.00
  emptyAmountCount: number; // rows with null/undefined amount — UI should flag
}

// ----- Cents helpers (internal) ----------------------------------------------
// Money in integer cents; Math.round is safe here because inputs are already
// dollar figures with at most 2dp plus tiny float noise (e.g. 0.1 + 0.2).

function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

function fromCents(cents: number): number {
  return cents / 100;
}

/** Round to 2 decimals (display percentages). Half away from zero. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// ----- Fee computation --------------------------------------------------------

/**
 * Compute the Cost Plus fee lines. On a plain Cost Plus contract profitAmount
 * is the "Profit & Management" fee; on Cost Plus + Management it is the
 * "Profit" fee (management is a separate hourly rate, agreed per contract —
 * not computed here because it is not derived from cost).
 *
 * Throws on non-positive or non-finite costAmount: a cost-plus contract
 * without a positive cost is a data error the app must surface, not paper over.
 */
export function computeContractFees(input: ContractFeeInput): ContractFees {
  const { costAmount, grandTotal, overheadPct } = input;

  if (!Number.isFinite(costAmount) || costAmount <= 0) {
    throw new Error(`contract fees: costAmount must be a positive number (got ${costAmount})`);
  }
  if (!Number.isFinite(grandTotal)) {
    throw new Error(`contract fees: grandTotal must be a finite number (got ${grandTotal})`);
  }
  if (!Number.isFinite(overheadPct) || overheadPct < 0) {
    throw new Error(`contract fees: overheadPct must be a non-negative percent (got ${overheadPct})`);
  }

  const costCents = toCents(costAmount);
  const totalCents = toCents(grandTotal);

  // Overhead rounds to cents FIRST; profit is the exact remainder so the
  // invariant cost + overhead + profit === grandTotal holds to the penny.
  const overheadCents = Math.round((costCents * overheadPct) / 100);
  const markupCents = totalCents - costCents;
  const profitCents = markupCents - overheadCents;

  return {
    overheadAmount: fromCents(overheadCents),
    profitAmount: fromCents(profitCents),
    profitPct: round2((profitCents / costCents) * 100),
    totalMarkupPct: round2((markupCents / costCents) * 100),
    profitIsNegative: profitCents < 0,
  };
}

// ----- Draw schedule ------------------------------------------------------------

/**
 * Validate a free-form draw schedule against the contract's grand total.
 * Rows with a null amount count as $0 and are reported in emptyAmountCount.
 * Balanced means the draws sum to the grand total EXACTLY (to the cent) —
 * the UI warns on imbalance; it never blocks (owner may have a reason).
 */
export function validateDraws(draws: DrawRow[], grandTotal: number): DrawValidation {
  if (!Number.isFinite(grandTotal)) {
    throw new Error(`draw validation: grandTotal must be a finite number (got ${grandTotal})`);
  }

  let sumCents = 0;
  let empty = 0;
  for (const d of draws) {
    if (d.amount === null || d.amount === undefined) {
      empty++;
    } else {
      sumCents += toCents(d.amount);
    }
  }

  const diffCents = toCents(grandTotal) - sumCents;
  return {
    drawSum: fromCents(sumCents),
    difference: fromCents(diffCents),
    isBalanced: diffCents === 0,
    emptyAmountCount: empty,
  };
}

// ----- Markup negotiation solver (locked-appliance model) ---------------------
// Business rule: appliance lines keep their brand-derived markup and NEVER move
// with the estimate-wide override. So for negotiation the job splits into two
// buckets: the LOCKED appliance price, and everything else at cost. Then:
//
//     grandTotal = appliancePriceTotal + nonApplianceCost × (1 + override/100)
//
// Cost Plus negotiates the override (solve for total); Lump Sum negotiates the
// total (solve for override). The app writes the solved override back as a NEW
// ESTIMATE VERSION and recomputes lines — the recomputed grand total (which may
// differ from a typed target by a few cents, because each line rounds to cents)
// is what snapshots onto the contract. solveMarkupFromTotal therefore returns
// FULL PRECISION — round only for display, never before recomputing.
//
// ⚠️ Unit reminder: whole-number percents here (25 = 25%). pricing.ts wants a
// decimal fraction — the app converts (25 → 0.25) when writing the override.

export interface NegotiationBucket {
  appliancePriceTotal: number; // marked-up appliance total — the LOCKED bucket
  nonApplianceCost: number;    // pre-markup cost of every non-appliance line
}

function assertBucket(b: NegotiationBucket): void {
  if (!Number.isFinite(b.appliancePriceTotal) || b.appliancePriceTotal < 0) {
    throw new Error(`negotiation: appliancePriceTotal must be >= 0 (got ${b.appliancePriceTotal})`);
  }
  if (!Number.isFinite(b.nonApplianceCost) || b.nonApplianceCost < 0) {
    throw new Error(`negotiation: nonApplianceCost must be >= 0 (got ${b.nonApplianceCost})`);
  }
}

/** Cost Plus direction: given the agreed override %, the resulting grand total
 *  (rounded to cents — this is a display prediction; the recompute is truth). */
export function solveTotalFromMarkup(bucket: NegotiationBucket, overridePct: number): number {
  assertBucket(bucket);
  if (!Number.isFinite(overridePct)) {
    throw new Error(`negotiation: overridePct must be a finite percent (got ${overridePct})`);
  }
  const totalCents =
    toCents(bucket.appliancePriceTotal) +
    Math.round(toCents(bucket.nonApplianceCost) * (1 + overridePct / 100));
  return fromCents(totalCents);
}

/** Lump Sum direction: given the negotiated final price, the override % that
 *  produces it. Near-full precision: snapped to 10 decimal places, which sheds
 *  IEEE float noise (e.g. 30.000000000000004) while staying orders of magnitude
 *  below any cent-level effect. Do NOT round further before feeding the recompute.
 *  Throws when nonApplianceCost is 0 (nothing adjustable to solve against). */
export function solveMarkupFromTotal(bucket: NegotiationBucket, targetTotal: number): number {
  assertBucket(bucket);
  if (!Number.isFinite(targetTotal)) {
    throw new Error(`negotiation: targetTotal must be a finite number (got ${targetTotal})`);
  }
  if (bucket.nonApplianceCost <= 0) {
    throw new Error("negotiation: nonApplianceCost must be > 0 to solve for a markup override");
  }
  const raw = ((targetTotal - bucket.appliancePriceTotal) / bucket.nonApplianceCost - 1) * 100;
  return Math.round(raw * 1e10) / 1e10; // snap: kills float noise, preserves solvability
}

/** Display metric: what the customer's price implies across the WHOLE job
 *  (total/cost − 1), appliances included. Rounded to 2dp for display. */
export function effectiveMarkupPct(totalCost: number, grandTotal: number): number {
  if (!Number.isFinite(totalCost) || totalCost <= 0) {
    throw new Error(`effective markup: totalCost must be > 0 (got ${totalCost})`);
  }
  if (!Number.isFinite(grandTotal)) {
    throw new Error(`effective markup: grandTotal must be finite (got ${grandTotal})`);
  }
  return round2((grandTotal / totalCost - 1) * 100);
}

/**
 * Seed the ODK default draw schedule: 50% deposit / 50% at completion.
 * Penny-safe on odd cents — the DEPOSIT gets the extra cent, so the two rows
 * always sum to grandTotal exactly. Labels match the owner's standing terms
 * ("50% Deposit / 50% Construction Completion").
 */
export function seedFiftyFifty(grandTotal: number): DrawRow[] {
  if (!Number.isFinite(grandTotal) || grandTotal < 0) {
    throw new Error(`draw seed: grandTotal must be a non-negative number (got ${grandTotal})`);
  }
  const totalCents = toCents(grandTotal);
  const finalCents = Math.floor(totalCents / 2);
  const depositCents = totalCents - finalCents; // deposit carries the odd cent

  return [
    { label: "Deposit at contract signing (50%)", amount: fromCents(depositCents) },
    { label: "Final payment at construction completion (50%)", amount: fromCents(finalCents) },
  ];
}
